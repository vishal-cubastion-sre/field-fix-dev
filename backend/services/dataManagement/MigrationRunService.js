/*
 * MigrationRunService — execute a mapping against a CSV staging
 * payload, produce a `migration_runs` row, populate
 * `migration_staging_records` with transformed rows, and (when the
 * run is committed) UPSERT into the target table.
 *
 * Dry-run mode runs the entire transform + validate pipeline but
 * stops before the destination INSERT. All run errors land in
 * `migration_run_errors` for later inspection.
 */

import pool from '../../config/database.js';
import { parseCsv } from '../../scripts/import_dashboard_demo_csv_pack.js';
import TablePolicyService from './TablePolicyService.js';
import MigrationMappingService from './MigrationMappingService.js';
import AuditService from './AuditService.js';

function applyTransform(field, sourceRow) {
  const direct = sourceRow[field.source_field];
  switch (field.transform_type) {
    case 'constant':
      return field.transform_config?.value ?? null;
    case 'rename':
    case 'direct':
      return direct ?? field.default_value ?? null;
    case 'concat': {
      const parts = (field.transform_config?.fields || []).map((f) => sourceRow[f] ?? '');
      const sep = field.transform_config?.separator ?? '';
      const joined = parts.join(sep);
      return joined === '' ? field.default_value ?? null : joined;
    }
    case 'split': {
      const sep = field.transform_config?.separator ?? ',';
      const idx = field.transform_config?.index ?? 0;
      const arr = String(direct ?? '').split(sep);
      return arr[idx] ?? field.default_value ?? null;
    }
    case 'default':
      return direct === undefined || direct === '' || direct === null ? field.default_value : direct;
    case 'lookup':
      // Lookups are resolved later (need DB access); placeholder here.
      return { __lookup: true, value: direct, field };
    default:
      return direct;
  }
}

async function resolveLookups(client, transformedRows, fields) {
  const lookupFields = fields.filter((f) => f.transform_type === 'lookup');
  if (!lookupFields.length) return;
  // Cache: tableName -> Map(key -> value)
  const caches = new Map();
  for (const f of lookupFields) {
    if (!f.lookup_table || !f.lookup_key || !f.lookup_value) continue;
    if (!TablePolicyService.isAllowedTable(f.lookup_table)) {
      throw Object.assign(new Error(`Lookup table "${f.lookup_table}" not in allowlist`), {
        statusCode: 400,
      });
    }
    if (!caches.has(f.target_field)) {
      const res = await client.query(
        `SELECT "${f.lookup_key}" AS k, "${f.lookup_value}" AS v FROM "${f.lookup_table}"`
      );
      const m = new Map();
      for (const row of res.rows) m.set(String(row.k), row.v);
      caches.set(f.target_field, m);
    }
  }
  for (const row of transformedRows) {
    for (const f of lookupFields) {
      const cell = row[f.target_field];
      if (cell && typeof cell === 'object' && cell.__lookup) {
        const cache = caches.get(f.target_field);
        const resolved = cache?.get(String(cell.value));
        row[f.target_field] = resolved ?? f.default_value ?? null;
      }
    }
  }
}

function validateRow(row, fields) {
  const errors = [];
  for (const f of fields) {
    if (f.is_required && (row[f.target_field] === null || row[f.target_field] === undefined || row[f.target_field] === '')) {
      errors.push({ field: f.target_field, message: 'required field missing' });
    }
  }
  return errors;
}

async function runMigration({ mappingId, sourceCsv, dryRun = true, user }) {
  const mapping = await MigrationMappingService.getMapping(mappingId);
  if (!mapping) {
    throw Object.assign(new Error('Mapping not found'), { statusCode: 404 });
  }
  if (!TablePolicyService.isAllowedTable(mapping.target_table)) {
    throw Object.assign(new Error('Mapping target table not in allowlist'), { statusCode: 400 });
  }

  const sourceRows = parseCsv(sourceCsv || '');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const runRes = await client.query(
      `INSERT INTO migration_runs (mapping_id, started_by, status, dry_run, total_source_rows)
       VALUES ($1, $2, 'running', $3, $4) RETURNING *`,
      [mappingId, user?.id ?? null, !!dryRun, sourceRows.length]
    );
    const run = runRes.rows[0];

    const transformed = [];
    for (const src of sourceRows) {
      const row = {};
      for (const f of mapping.fields) {
        row[f.target_field] = applyTransform(f, src);
      }
      transformed.push(row);
    }
    await resolveLookups(client, transformed, mapping.fields);

    const errors = [];
    const valid = [];
    transformed.forEach((row, idx) => {
      const rowErrors = validateRow(row, mapping.fields);
      if (rowErrors.length) {
        errors.push({ rowIndex: idx, errors: rowErrors });
      } else {
        valid.push({ row, idx });
      }
    });

    for (const e of errors) {
      await client.query(
        `INSERT INTO migration_run_errors (run_id, row_index, error_data) VALUES ($1, $2, $3::jsonb)`,
        [run.id, e.rowIndex, JSON.stringify(e.errors)]
      );
    }

    let inserted = 0;
    if (!dryRun && valid.length) {
      const targetCols = mapping.fields.map((f) => f.target_field);
      const BATCH = 200;
      for (let i = 0; i < valid.length; i += BATCH) {
        const chunk = valid.slice(i, i + BATCH);
        const valuesSql = [];
        const params = [];
        chunk.forEach((v, idx) => {
          const placeholders = targetCols.map((_, ci) => `$${idx * targetCols.length + ci + 1}`);
          valuesSql.push(`(${placeholders.join(', ')})`);
          for (const c of targetCols) params.push(v.row[c] ?? null);
        });
        const sql = `INSERT INTO "${mapping.target_table}" (${targetCols.map((c) => `"${c}"`).join(', ')})
                     VALUES ${valuesSql.join(',\n')}
                     ON CONFLICT DO NOTHING`;
        const res = await client.query(sql, params);
        inserted += res.rowCount || 0;
      }
    }

    // Persist transformed rows for forensic inspection (only sample to keep
    // the table manageable).
    const sampleLimit = 100;
    for (let i = 0; i < Math.min(transformed.length, sampleLimit); i++) {
      await client.query(
        `INSERT INTO migration_staging_records (run_id, row_index, source_data, transformed_data)
         VALUES ($1, $2, $3::jsonb, $4::jsonb)`,
        [run.id, i, JSON.stringify(sourceRows[i]), JSON.stringify(transformed[i])]
      );
    }

    const finalStatus = errors.length && !dryRun ? 'partial_failure' : 'success';
    await client.query(
      `UPDATE migration_runs
         SET finished_at = NOW(),
             status = $2,
             rows_valid = $3,
             rows_error = $4,
             rows_inserted = $5
       WHERE id = $1`,
      [run.id, finalStatus, valid.length, errors.length, inserted]
    );

    await AuditService.record({
      client,
      userId: user?.id,
      action: dryRun ? 'MIGRATION_RUN_DRY_RUN' : 'MIGRATION_RUN_EXECUTE',
      targetTable: 'migration_runs',
      targetPk: run.id,
      before: null,
      after: {
        run_id: run.id,
        rows_valid: valid.length,
        rows_error: errors.length,
        rows_inserted: inserted,
      },
    });
    await client.query('COMMIT');
    return {
      runId: run.id,
      status: finalStatus,
      sourceRows: sourceRows.length,
      validRows: valid.length,
      errorRows: errors.length,
      insertedRows: inserted,
      dryRun,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function listRuns({ mappingId } = {}) {
  if (mappingId) {
    const r = await pool.query(
      `SELECT * FROM migration_runs WHERE mapping_id = $1 ORDER BY started_at DESC LIMIT 100`,
      [mappingId]
    );
    return r.rows;
  }
  const r = await pool.query(`SELECT * FROM migration_runs ORDER BY started_at DESC LIMIT 100`);
  return r.rows;
}

async function getRun(id) {
  const r = await pool.query(`SELECT * FROM migration_runs WHERE id = $1`, [id]);
  if (r.rowCount === 0) return null;
  const errs = await pool.query(
    `SELECT * FROM migration_run_errors WHERE run_id = $1 ORDER BY row_index LIMIT 200`,
    [id]
  );
  const stage = await pool.query(
    `SELECT * FROM migration_staging_records WHERE run_id = $1 ORDER BY row_index LIMIT 100`,
    [id]
  );
  return { ...r.rows[0], errors: errs.rows, staging: stage.rows };
}

export const MigrationRunService = {
  runMigration,
  listRuns,
  getRun,
};

export default MigrationRunService;
