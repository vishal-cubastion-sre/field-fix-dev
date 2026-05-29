/*
 * MigrationMappingService — CRUD over the `migration_mappings` and
 * `migration_mapping_fields` tables (created in migration 076).
 *
 * A "mapping" describes how to translate rows from a source (CSV
 * staging today; an optional FFP 1.0 source pool later) into a
 * destination table in the live FFP 2.0 schema, including field-level
 * transformations, lookups, default values and validation rules.
 */

import pool from '../../config/database.js';
import TablePolicyService from './TablePolicyService.js';
import AuditService from './AuditService.js';

const ALLOWED_SOURCE_TYPES = new Set(['csv_staging', 'legacy_db']);
const ALLOWED_TRANSFORM_TYPES = new Set([
  'direct',
  'rename',
  'concat',
  'split',
  'lookup',
  'default',
  'constant',
]);

function assertDestination(target) {
  if (!TablePolicyService.isAllowedTable(target)) {
    throw Object.assign(new Error(`Destination table "${target}" is not in the allowlist`), {
      statusCode: 400,
    });
  }
}

async function listMappings() {
  const r = await pool.query(
    `SELECT m.id, m.name, m.description, m.source_type, m.source_ref,
            m.target_table, m.is_active, m.created_at, m.updated_at,
            COUNT(f.id)::int AS field_count
     FROM migration_mappings m
     LEFT JOIN migration_mapping_fields f ON f.mapping_id = m.id
     GROUP BY m.id
     ORDER BY m.created_at DESC`
  );
  return r.rows;
}

async function getMapping(id) {
  const m = await pool.query(`SELECT * FROM migration_mappings WHERE id = $1`, [id]);
  if (m.rowCount === 0) return null;
  const f = await pool.query(
    `SELECT * FROM migration_mapping_fields WHERE mapping_id = $1 ORDER BY id`,
    [id]
  );
  return { ...m.rows[0], fields: f.rows };
}

async function createMapping({ name, description, sourceType, sourceRef, targetTable, fields = [], user }) {
  if (!ALLOWED_SOURCE_TYPES.has(sourceType)) {
    throw Object.assign(new Error(`Unknown source type "${sourceType}"`), { statusCode: 400 });
  }
  assertDestination(targetTable);
  for (const f of fields) {
    if (f.transform_type && !ALLOWED_TRANSFORM_TYPES.has(f.transform_type)) {
      throw Object.assign(new Error(`Unknown transform_type "${f.transform_type}"`), { statusCode: 400 });
    }
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const m = await client.query(
      `INSERT INTO migration_mappings (name, description, source_type, source_ref, target_table, created_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [name, description ?? null, sourceType, sourceRef ?? null, targetTable, user?.id ?? null]
    );
    const mapping = m.rows[0];
    for (const f of fields) {
      await client.query(
        `INSERT INTO migration_mapping_fields
          (mapping_id, source_field, target_field, transform_type, transform_config,
           is_required, default_value, lookup_table, lookup_key, lookup_value)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10)`,
        [
          mapping.id,
          f.source_field,
          f.target_field,
          f.transform_type ?? 'direct',
          f.transform_config ? JSON.stringify(f.transform_config) : null,
          !!f.is_required,
          f.default_value ?? null,
          f.lookup_table ?? null,
          f.lookup_key ?? null,
          f.lookup_value ?? null,
        ]
      );
    }
    await AuditService.record({
      client,
      userId: user?.id,
      action: 'MIGRATION_MAPPING_CREATE',
      targetTable: 'migration_mappings',
      targetPk: mapping.id,
      before: null,
      after: mapping,
    });
    await client.query('COMMIT');
    return getMapping(mapping.id);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function updateMapping(id, payload, user) {
  const before = await getMapping(id);
  if (!before) {
    throw Object.assign(new Error('Mapping not found'), { statusCode: 404 });
  }
  if (payload.targetTable) assertDestination(payload.targetTable);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const sets = [];
    const params = [];
    let p = 1;
    for (const [col, mapped] of [
      ['name', 'name'],
      ['description', 'description'],
      ['source_type', 'sourceType'],
      ['source_ref', 'sourceRef'],
      ['target_table', 'targetTable'],
      ['is_active', 'isActive'],
    ]) {
      if (payload[mapped] !== undefined) {
        sets.push(`${col} = $${p++}`);
        params.push(payload[mapped]);
      }
    }
    if (sets.length) {
      sets.push(`updated_at = NOW()`);
      params.push(id);
      await client.query(
        `UPDATE migration_mappings SET ${sets.join(', ')} WHERE id = $${p}`,
        params
      );
    }
    if (Array.isArray(payload.fields)) {
      await client.query(`DELETE FROM migration_mapping_fields WHERE mapping_id = $1`, [id]);
      for (const f of payload.fields) {
        if (f.transform_type && !ALLOWED_TRANSFORM_TYPES.has(f.transform_type)) {
          throw Object.assign(new Error(`Unknown transform_type "${f.transform_type}"`), { statusCode: 400 });
        }
        await client.query(
          `INSERT INTO migration_mapping_fields
            (mapping_id, source_field, target_field, transform_type, transform_config,
             is_required, default_value, lookup_table, lookup_key, lookup_value)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10)`,
          [
            id,
            f.source_field,
            f.target_field,
            f.transform_type ?? 'direct',
            f.transform_config ? JSON.stringify(f.transform_config) : null,
            !!f.is_required,
            f.default_value ?? null,
            f.lookup_table ?? null,
            f.lookup_key ?? null,
            f.lookup_value ?? null,
          ]
        );
      }
    }
    const after = await getMapping(id);
    await AuditService.record({
      client,
      userId: user?.id,
      action: 'MIGRATION_MAPPING_UPDATE',
      targetTable: 'migration_mappings',
      targetPk: id,
      before,
      after,
    });
    await client.query('COMMIT');
    return after;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function deleteMapping(id, user) {
  const before = await getMapping(id);
  if (!before) {
    throw Object.assign(new Error('Mapping not found'), { statusCode: 404 });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`DELETE FROM migration_mappings WHERE id = $1`, [id]);
    await AuditService.record({
      client,
      userId: user?.id,
      action: 'MIGRATION_MAPPING_DELETE',
      targetTable: 'migration_mappings',
      targetPk: id,
      before,
      after: null,
    });
    await client.query('COMMIT');
    return { deleted: true };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export const MigrationMappingService = {
  listMappings,
  getMapping,
  createMapping,
  updateMapping,
  deleteMapping,
  ALLOWED_SOURCE_TYPES: [...ALLOWED_SOURCE_TYPES],
  ALLOWED_TRANSFORM_TYPES: [...ALLOWED_TRANSFORM_TYPES],
};

export default MigrationMappingService;
