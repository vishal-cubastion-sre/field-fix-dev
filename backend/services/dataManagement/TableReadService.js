/*
 * TableReadService — allowlisted, paginated SELECT against a curated
 * set of tables.
 *
 * Identifiers (`tableName`, `sortColumn`) are validated against the
 * actual live schema before they are interpolated, and filter values
 * are always bound as parameters. This keeps the surface SQL-injection
 * safe even if callers misbehave.
 */

import pool from '../../config/database.js';
import TablePolicyService from './TablePolicyService.js';

const FILTER_OPERATORS = {
  eq: '=',
  ne: '<>',
  gt: '>',
  gte: '>=',
  lt: '<',
  lte: '<=',
  like: 'ILIKE',
  is_null: 'IS NULL',
  is_not_null: 'IS NOT NULL',
};

async function getColumnsForTable(tableName) {
  const r = await pool.query(
    `SELECT column_name, data_type
     FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = $1
     ORDER BY ordinal_position`,
    [tableName]
  );
  return r.rows.map((row) => ({ name: row.column_name, dataType: row.data_type }));
}

function buildWhereClause(filters, columnSet, startIndex) {
  if (!filters || filters.length === 0) return { sql: '', params: [] };
  const parts = [];
  const params = [];
  let p = startIndex;
  for (const f of filters) {
    if (!f || !columnSet.has(f.column)) continue;
    const op = FILTER_OPERATORS[f.op];
    if (!op) continue;
    if (op === 'IS NULL' || op === 'IS NOT NULL') {
      parts.push(`${f.column} ${op}`);
      continue;
    }
    let value = f.value;
    if (op === 'ILIKE' && typeof value === 'string' && !value.includes('%')) {
      value = `%${value}%`;
    }
    parts.push(`${f.column}::text ${op} $${p}::text`);
    params.push(value);
    p++;
  }
  return {
    sql: parts.length ? `WHERE ${parts.join(' AND ')}` : '',
    params,
  };
}

function buildSearchClause(search, columns, params) {
  if (!search) return '';
  const term = `%${String(search)}%`;
  const textCols = columns
    .filter((c) =>
      [
        'character varying',
        'text',
        'uuid',
        'character',
        'name',
      ].includes(c.dataType)
    )
    .map((c) => c.name);
  if (textCols.length === 0) return '';
  const placeholder = `$${params.length + 1}`;
  params.push(term);
  return `(${textCols.map((c) => `${c}::text ILIKE ${placeholder}`).join(' OR ')})`;
}

async function readRows(tableName, options = {}) {
  if (!TablePolicyService.isAllowedTable(tableName)) {
    const err = new Error(`Table "${tableName}" is not allowed`);
    err.statusCode = 403;
    throw err;
  }

  const columns = await getColumnsForTable(tableName);
  if (!columns.length) {
    const err = new Error(`Table "${tableName}" not found`);
    err.statusCode = 404;
    throw err;
  }

  const colNames = columns.map((c) => c.name);
  const readable = TablePolicyService.getReadableColumns(tableName, colNames);
  const readableSet = new Set(readable);
  const selectList = readable.length ? readable.map((c) => `"${c}"`).join(', ') : '*';

  const page = Math.max(1, parseInt(options.page, 10) || 1);
  const pageSize = TablePolicyService.clampPageSize(options.pageSize);
  const offset = (page - 1) * pageSize;

  const sortColumn = readableSet.has(options.sortColumn) ? options.sortColumn : null;
  const sortDir = String(options.sortDir || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';

  const params = [];
  const filterClause = buildWhereClause(options.filters, readableSet, 1);
  params.push(...filterClause.params);

  const searchClause = buildSearchClause(options.search, columns.filter((c) => readableSet.has(c.name)), params);

  const whereParts = [];
  if (filterClause.sql) whereParts.push(filterClause.sql.replace(/^WHERE\s+/i, ''));
  if (searchClause) whereParts.push(searchClause);
  const whereSql = whereParts.length ? `WHERE ${whereParts.join(' AND ')}` : '';

  const orderSql = sortColumn ? `ORDER BY "${sortColumn}" ${sortDir}` : '';

  const dataSql = `SELECT ${selectList} FROM "${tableName}" ${whereSql} ${orderSql} LIMIT ${pageSize} OFFSET ${offset}`;
  const countSql = `SELECT COUNT(*)::bigint AS c FROM "${tableName}" ${whereSql}`;

  const [dataRes, countRes] = await Promise.all([
    pool.query(dataSql, params),
    pool.query(countSql, params),
  ]);

  return {
    table: tableName,
    columns: columns.filter((c) => readableSet.has(c.name)),
    rows: dataRes.rows,
    page,
    pageSize,
    total: Number(countRes.rows[0].c),
  };
}

async function streamRowsForExport(tableName, options = {}, onChunk) {
  if (!TablePolicyService.isAllowedTable(tableName)) {
    const err = new Error(`Table "${tableName}" is not allowed`);
    err.statusCode = 403;
    throw err;
  }
  const columns = await getColumnsForTable(tableName);
  const colNames = columns.map((c) => c.name);
  const readable = TablePolicyService.getReadableColumns(tableName, colNames);
  const readableSet = new Set(readable);
  const selectList = readable.map((c) => `"${c}"`).join(', ');

  const sortColumn = readableSet.has(options.sortColumn) ? options.sortColumn : null;
  const sortDir = String(options.sortDir || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';

  const params = [];
  const filterClause = buildWhereClause(options.filters, readableSet, 1);
  params.push(...filterClause.params);

  const searchClause = buildSearchClause(
    options.search,
    columns.filter((c) => readableSet.has(c.name)),
    params
  );
  const whereParts = [];
  if (filterClause.sql) whereParts.push(filterClause.sql.replace(/^WHERE\s+/i, ''));
  if (searchClause) whereParts.push(searchClause);
  const whereSql = whereParts.length ? `WHERE ${whereParts.join(' AND ')}` : '';
  const orderSql = sortColumn ? `ORDER BY "${sortColumn}" ${sortDir}` : '';

  const PAGE = 1000;
  let offset = 0;
  // Header
  await onChunk({ header: readable });
  for (;;) {
    const sql = `SELECT ${selectList} FROM "${tableName}" ${whereSql} ${orderSql} LIMIT ${PAGE} OFFSET ${offset}`;
    const r = await pool.query(sql, params);
    if (r.rows.length === 0) break;
    await onChunk({ rows: r.rows });
    if (r.rows.length < PAGE) break;
    offset += PAGE;
  }
}

export const TableReadService = {
  readRows,
  streamRowsForExport,
};

export default TableReadService;
