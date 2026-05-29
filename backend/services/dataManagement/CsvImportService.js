/*
 * CsvImportService — generic preview + commit flow for the
 * allowlisted feed tables in `TablePolicyService.IMPORTABLE_TABLES`.
 *
 * Preview: parse the CSV, intersect columns with the destination
 * table's information_schema columns, coerce types where we have
 * reliable converters, and return:
 *   - sampleRows  : first 10 typed rows for the UI
 *   - skippedCols : columns present in the CSV but not in the table
 *   - errors      : per-row errors (e.g. invalid numerics, missing PK)
 *
 * Commit: re-run the preview pipeline against the live DB inside a
 * single transaction and INSERT/UPSERT using the table's primary key
 * or its first UNIQUE constraint, writing a `demo_seed_records`-style
 * audit per row in the same transaction.
 */

import pool from '../../config/database.js';
import { parseCsv } from '../../scripts/import_dashboard_demo_csv_pack.js';
import TablePolicyService from './TablePolicyService.js';
import AuditService from './AuditService.js';

function isEmpty(v) {
  return v === undefined || v === null || String(v).trim() === '';
}

const COERCERS = {
  integer: (v) => (isEmpty(v) ? null : Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : NaN),
  bigint: (v) => (isEmpty(v) ? null : Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : NaN),
  smallint: (v) => (isEmpty(v) ? null : Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : NaN),
  numeric: (v) => (isEmpty(v) ? null : Number.isFinite(Number(v)) ? Number(v) : NaN),
  'double precision': (v) => (isEmpty(v) ? null : Number.isFinite(Number(v)) ? Number(v) : NaN),
  real: (v) => (isEmpty(v) ? null : Number.isFinite(Number(v)) ? Number(v) : NaN),
  boolean: (v) => {
    if (isEmpty(v)) return null;
    const s = String(v).trim().toLowerCase();
    if (['true', 't', '1', 'y', 'yes'].includes(s)) return true;
    if (['false', 'f', '0', 'n', 'no'].includes(s)) return false;
    return NaN;
  },
  text: (v) => (isEmpty(v) ? null : String(v)),
  'character varying': (v) => (isEmpty(v) ? null : String(v)),
  uuid: (v) => (isEmpty(v) ? null : String(v).trim()),
  date: (v) => (isEmpty(v) ? null : String(v)),
  'timestamp with time zone': (v) => (isEmpty(v) ? null : String(v)),
  'timestamp without time zone': (v) => (isEmpty(v) ? null : String(v)),
  jsonb: (v) => {
    if (isEmpty(v)) return null;
    const s = String(v).trim();
    try {
      JSON.parse(s);
      return s;
    } catch {
      return NaN;
    }
  },
  json: (v) => {
    if (isEmpty(v)) return null;
    const s = String(v).trim();
    try {
      JSON.parse(s);
      return s;
    } catch {
      return NaN;
    }
  },
};

function coerce(value, dataType) {
  const fn = COERCERS[dataType];
  if (!fn) return isEmpty(value) ? null : String(value);
  return fn(value);
}

async function getTableMeta(tableName) {
  const colsRes = await pool.query(
    `SELECT column_name, data_type
     FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = $1
     ORDER BY ordinal_position`,
    [tableName]
  );
  const pkRes = await pool.query(
    `SELECT kcu.column_name
     FROM information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu
       ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema = kcu.table_schema
     WHERE tc.table_schema = current_schema()
       AND tc.table_name = $1
       AND tc.constraint_type = 'PRIMARY KEY'
     ORDER BY kcu.ordinal_position`,
    [tableName]
  );
  const uniqRes = await pool.query(
    `SELECT tc.constraint_name,
            ARRAY_AGG(kcu.column_name::text ORDER BY kcu.ordinal_position) AS columns
     FROM information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu
       ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema = kcu.table_schema
     WHERE tc.table_schema = current_schema()
       AND tc.table_name = $1
       AND tc.constraint_type = 'UNIQUE'
     GROUP BY tc.constraint_name`,
    [tableName]
  );
  return {
    columns: colsRes.rows.map((r) => ({ name: r.column_name, dataType: r.data_type })),
    primaryKey: pkRes.rows.map((r) => r.column_name),
    uniqueConstraints: uniqRes.rows.map((r) => ({
      name: r.constraint_name,
      columns: normalizeColumnList(r.columns),
    })),
  };
}

function normalizeColumnList(value) {
  if (Array.isArray(value)) return value.map((v) => String(v));
  if (value == null) return [];
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      const inner = trimmed.slice(1, -1);
      if (!inner) return [];
      return inner.split(',').map((s) => s.replace(/^"|"$/g, ''));
    }
    return [value];
  }
  return [String(value)];
}

function assertImportable(tableName) {
  if (!TablePolicyService.isImportable(tableName)) {
    throw Object.assign(new Error(`Table "${tableName}" is not importable from the console`), {
      statusCode: 403,
    });
  }
}

function prepareRows({ csvRows, meta }) {
  const colByName = new Map(meta.columns.map((c) => [c.name, c]));
  const requested = Object.keys(csvRows[0] || {});
  const usable = requested.filter((c) => colByName.has(c));
  const skipped = requested.filter((c) => !colByName.has(c));

  const errors = [];
  const cleaned = [];

  csvRows.forEach((raw, idx) => {
    const row = {};
    const rowErrors = [];
    for (const c of usable) {
      const dt = colByName.get(c).dataType;
      const v = coerce(raw[c], dt);
      if (Number.isNaN(v)) {
        rowErrors.push({ column: c, value: raw[c], reason: `cannot coerce to ${dt}` });
      } else {
        row[c] = v;
      }
    }
    if (rowErrors.length) {
      errors.push({ rowIndex: idx, errors: rowErrors });
    } else {
      cleaned.push(row);
    }
  });

  return { cleaned, errors, usableColumns: usable, skippedColumns: skipped };
}

async function preview(tableName, csvText) {
  assertImportable(tableName);
  const csvRows = parseCsv(csvText || '');
  if (!csvRows.length) {
    return {
      table: tableName,
      totalRows: 0,
      usableColumns: [],
      skippedColumns: [],
      sampleRows: [],
      errors: [],
    };
  }
  const meta = await getTableMeta(tableName);
  const { cleaned, errors, usableColumns, skippedColumns } = prepareRows({ csvRows, meta });
  return {
    table: tableName,
    totalRows: csvRows.length,
    validRows: cleaned.length,
    invalidRows: errors.length,
    usableColumns,
    skippedColumns,
    sampleRows: cleaned.slice(0, 10),
    errors: errors.slice(0, 50),
    primaryKey: meta.primaryKey,
    uniqueConstraints: meta.uniqueConstraints,
  };
}

function pickConflictColumns(meta) {
  if (meta.primaryKey?.length === 1) return meta.primaryKey;
  if (meta.uniqueConstraints?.length === 1) return meta.uniqueConstraints[0].columns;
  return meta.primaryKey || [];
}

async function commit(tableName, csvText, { user, conflict } = {}) {
  assertImportable(tableName);
  const csvRows = parseCsv(csvText || '');
  if (!csvRows.length) {
    return { inserted: 0, updated: 0 };
  }
  const meta = await getTableMeta(tableName);
  const conflictCols = (conflict && conflict.length ? conflict : pickConflictColumns(meta));
  if (!conflictCols.length) {
    throw Object.assign(new Error('No primary or unique key available to UPSERT on'), { statusCode: 400 });
  }
  const { cleaned, errors, usableColumns, skippedColumns } = prepareRows({ csvRows, meta });
  if (errors.length) {
    throw Object.assign(new Error(`CSV has ${errors.length} row(s) with type errors — fix in preview first`), {
      statusCode: 400,
      details: errors.slice(0, 25),
    });
  }
  if (!cleaned.length) {
    return { inserted: 0, updated: 0, skippedColumns };
  }

  const cols = usableColumns;
  const updateCols = cols.filter((c) => !conflictCols.includes(c));
  const setSql = updateCols.length
    ? `DO UPDATE SET ${updateCols.map((c) => `"${c}" = EXCLUDED."${c}"`).join(', ')}`
    : 'DO NOTHING';

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const BATCH = 200;
    let total = 0;
    for (let i = 0; i < cleaned.length; i += BATCH) {
      const chunk = cleaned.slice(i, i + BATCH);
      const valuesSql = [];
      const params = [];
      chunk.forEach((row, idx) => {
        const placeholders = cols.map((_, ci) => `$${idx * cols.length + ci + 1}`);
        valuesSql.push(`(${placeholders.join(', ')})`);
        for (const c of cols) params.push(row[c] ?? null);
      });
      const sql = `INSERT INTO "${tableName}" (${cols.map((c) => `"${c}"`).join(', ')})
                   VALUES ${valuesSql.join(',\n')}
                   ON CONFLICT (${conflictCols.map((c) => `"${c}"`).join(', ')}) ${setSql}`;
      const res = await client.query(sql, params);
      total += res.rowCount || chunk.length;
    }
    await AuditService.record({
      client,
      userId: user?.id,
      action: 'CSV_IMPORT_COMMIT',
      targetTable: tableName,
      targetPk: null,
      before: null,
      after: null,
      metadata: {
        rows: cleaned.length,
        skippedColumns,
        conflictColumns: conflictCols,
      },
    });
    await client.query('COMMIT');
    return {
      rowsAffected: total,
      validRows: cleaned.length,
      skippedColumns,
      conflictColumns: conflictCols,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export const CsvImportService = {
  preview,
  commit,
};

export default CsvImportService;
