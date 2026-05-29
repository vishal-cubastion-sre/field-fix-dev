/*
 * TableWriteService — narrow, allowlisted INSERT / UPDATE / DELETE.
 *
 * Hard rules:
 *  - Table must be in `TablePolicyService.WRITABLE_TABLES`.
 *  - Columns provided by the client must exist on the table; unknown
 *    columns are rejected (not silently dropped) so callers see clear
 *    errors instead of partial writes.
 *  - Every operation runs inside a transaction with an `AuditService`
 *    entry written in the same client.
 */

import { getClient } from '../../config/database.js';
import TablePolicyService from './TablePolicyService.js';
import AuditService from './AuditService.js';

async function getColumns(client, tableName) {
  const r = await client.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = $1
     ORDER BY ordinal_position`,
    [tableName]
  );
  return r.rows.map((row) => row.column_name);
}

async function getPrimaryKeyColumns(client, tableName) {
  const r = await client.query(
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
  return r.rows.map((row) => row.column_name);
}

function assertWritable(tableName) {
  if (!TablePolicyService.isWritable(tableName)) {
    const err = new Error(`Table "${tableName}" is not writable from the Data Management Console`);
    err.statusCode = 403;
    throw err;
  }
}

function pickAllowedColumns(payload, allowed) {
  const cleaned = {};
  const unknown = [];
  for (const [k, v] of Object.entries(payload || {})) {
    if (allowed.includes(k)) {
      cleaned[k] = v;
    } else {
      unknown.push(k);
    }
  }
  return { cleaned, unknown };
}

async function insertRow(tableName, payload, user) {
  assertWritable(tableName);
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const cols = await getColumns(client, tableName);
    const { cleaned, unknown } = pickAllowedColumns(payload, cols);
    if (unknown.length) {
      throw Object.assign(new Error(`Unknown columns: ${unknown.join(', ')}`), { statusCode: 400 });
    }
    const colNames = Object.keys(cleaned);
    if (!colNames.length) {
      throw Object.assign(new Error('No columns provided'), { statusCode: 400 });
    }
    const placeholders = colNames.map((_, i) => `$${i + 1}`).join(', ');
    const values = colNames.map((c) => cleaned[c]);
    const sql = `INSERT INTO "${tableName}" (${colNames.map((c) => `"${c}"`).join(', ')})
                 VALUES (${placeholders})
                 RETURNING *`;
    const res = await client.query(sql, values);
    const inserted = res.rows[0];
    const pkCols = await getPrimaryKeyColumns(client, tableName);
    const pk = pkCols.length === 1 ? inserted[pkCols[0]] : pkCols.map((c) => inserted[c]).join('|');
    await AuditService.record({
      client,
      userId: user?.id,
      action: 'INSERT',
      targetTable: tableName,
      targetPk: pk,
      before: null,
      after: inserted,
    });
    await client.query('COMMIT');
    return inserted;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

function buildPkWhere(pkCols, idsParam) {
  if (pkCols.length === 1) {
    return { sql: `"${pkCols[0]}" = $1`, params: [idsParam] };
  }
  const parts = idsParam.split('|');
  if (parts.length !== pkCols.length) {
    throw Object.assign(new Error('Composite PK expects "a|b|c" id'), { statusCode: 400 });
  }
  return {
    sql: pkCols.map((c, i) => `"${c}" = $${i + 1}`).join(' AND '),
    params: parts,
  };
}

async function updateRow(tableName, pkValue, payload, user) {
  assertWritable(tableName);
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const cols = await getColumns(client, tableName);
    const pkCols = await getPrimaryKeyColumns(client, tableName);
    if (!pkCols.length) {
      throw Object.assign(new Error('Table has no primary key; cannot update by id'), { statusCode: 400 });
    }
    const { cleaned, unknown } = pickAllowedColumns(payload, cols);
    if (unknown.length) {
      throw Object.assign(new Error(`Unknown columns: ${unknown.join(', ')}`), { statusCode: 400 });
    }
    const updates = Object.keys(cleaned).filter((c) => !pkCols.includes(c));
    if (!updates.length) {
      throw Object.assign(new Error('No mutable columns provided'), { statusCode: 400 });
    }

    const where = buildPkWhere(pkCols, String(pkValue));
    const beforeRes = await client.query(
      `SELECT * FROM "${tableName}" WHERE ${where.sql} LIMIT 1`,
      where.params
    );
    if (beforeRes.rowCount === 0) {
      throw Object.assign(new Error('Row not found'), { statusCode: 404 });
    }

    const setSql = updates.map((c, i) => `"${c}" = $${i + 1 + where.params.length}`).join(', ');
    const sql = `UPDATE "${tableName}" SET ${setSql} WHERE ${where.sql} RETURNING *`;
    const params = [...where.params, ...updates.map((c) => cleaned[c])];
    // Reorder: WHERE params must come first to match indexes in buildPkWhere.
    const reordered = [...updates.map((c) => cleaned[c]), ...where.params];
    const reorderedSetSql = updates.map((c, i) => `"${c}" = $${i + 1}`).join(', ');
    const reorderedWhere = where.sql.replace(/\$(\d+)/g, (_, n) => `$${Number(n) + updates.length}`);
    const finalSql = `UPDATE "${tableName}" SET ${reorderedSetSql} WHERE ${reorderedWhere} RETURNING *`;
    const res = await client.query(finalSql, reordered);

    await AuditService.record({
      client,
      userId: user?.id,
      action: 'UPDATE',
      targetTable: tableName,
      targetPk: String(pkValue),
      before: beforeRes.rows[0],
      after: res.rows[0],
    });
    await client.query('COMMIT');
    return res.rows[0];
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function deleteRow(tableName, pkValue, user) {
  assertWritable(tableName);
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const pkCols = await getPrimaryKeyColumns(client, tableName);
    if (!pkCols.length) {
      throw Object.assign(new Error('Table has no primary key; cannot delete by id'), { statusCode: 400 });
    }
    const where = buildPkWhere(pkCols, String(pkValue));
    const beforeRes = await client.query(
      `SELECT * FROM "${tableName}" WHERE ${where.sql} LIMIT 1`,
      where.params
    );
    if (beforeRes.rowCount === 0) {
      throw Object.assign(new Error('Row not found'), { statusCode: 404 });
    }
    await client.query(`DELETE FROM "${tableName}" WHERE ${where.sql}`, where.params);
    await AuditService.record({
      client,
      userId: user?.id,
      action: 'DELETE',
      targetTable: tableName,
      targetPk: String(pkValue),
      before: beforeRes.rows[0],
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

export const TableWriteService = {
  insertRow,
  updateRow,
  deleteRow,
};

export default TableWriteService;
