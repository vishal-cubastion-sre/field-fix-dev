/*
 * LegacySourceService — optional read-only connection to a legacy
 * FFP 1.0 PostgreSQL instance for the mapper "live legacy" source
 * mode.
 *
 * Connection details come from environment variables:
 *   LEGACY_PG_HOST, LEGACY_PG_PORT, LEGACY_PG_DATABASE,
 *   LEGACY_PG_USER, LEGACY_PG_PASSWORD, LEGACY_PG_SSL
 *
 * If any required variable is missing, the service reports
 * `isEnabled()` as false and every other method throws a 412 so
 * the UI can disable the "Live legacy DB" tab gracefully.
 *
 * The pool is created lazily on first use and reused for the
 * lifetime of the process.
 */

import pg from 'pg';

const { Pool } = pg;

let pool = null;

function readConfig() {
  const required = ['LEGACY_PG_HOST', 'LEGACY_PG_DATABASE', 'LEGACY_PG_USER', 'LEGACY_PG_PASSWORD'];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length) return { enabled: false, missing };
  return {
    enabled: true,
    config: {
      host: process.env.LEGACY_PG_HOST,
      port: parseInt(process.env.LEGACY_PG_PORT || '5432', 10),
      database: process.env.LEGACY_PG_DATABASE,
      user: process.env.LEGACY_PG_USER,
      password: process.env.LEGACY_PG_PASSWORD,
      ssl:
        process.env.LEGACY_PG_SSL === 'false'
          ? false
          : { rejectUnauthorized: false },
      max: 4,
      idleTimeoutMillis: 60_000,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 30_000,
    },
  };
}

function getPool() {
  const cfg = readConfig();
  if (!cfg.enabled) {
    const err = new Error('Legacy database is not configured (LEGACY_PG_* env vars missing)');
    err.statusCode = 412;
    err.details = cfg.missing;
    throw err;
  }
  if (!pool) {
    pool = new Pool(cfg.config);
    pool.on('error', (err) => {
      console.error('[LegacySource] idle client error:', err.message);
    });
  }
  return pool;
}

function isEnabled() {
  return readConfig().enabled;
}

async function listTables() {
  const p = getPool();
  const r = await p.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = current_schema()
     ORDER BY table_name`
  );
  return r.rows.map((row) => row.table_name);
}

async function getColumns(tableName) {
  const p = getPool();
  const r = await p.query(
    `SELECT column_name, data_type, is_nullable
     FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = $1
     ORDER BY ordinal_position`,
    [tableName]
  );
  return r.rows.map((row) => ({
    name: row.column_name,
    dataType: row.data_type,
    nullable: row.is_nullable === 'YES',
  }));
}

async function readRows(tableName, { page = 1, pageSize = 50 } = {}) {
  const p = getPool();
  const cols = await getColumns(tableName);
  if (!cols.length) {
    const err = new Error(`Table "${tableName}" not found in legacy DB`);
    err.statusCode = 404;
    throw err;
  }
  const limit = Math.min(Math.max(1, Number(pageSize) || 50), 500);
  const offset = (Math.max(1, Number(page) || 1) - 1) * limit;
  const dataRes = await p.query(
    `SELECT * FROM "${tableName}" ORDER BY 1 LIMIT $1 OFFSET $2`,
    [limit, offset]
  );
  const countRes = await p.query(
    `SELECT c.reltuples::bigint AS estimate
     FROM pg_class c
     JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = current_schema() AND c.relname = $1`,
    [tableName]
  );
  return {
    table: tableName,
    columns: cols,
    rows: dataRes.rows,
    page,
    pageSize: limit,
    total: Number(countRes.rows[0]?.estimate ?? 0),
    estimated: true,
  };
}

export const LegacySourceService = {
  isEnabled,
  listTables,
  getColumns,
  readRows,
};

export default LegacySourceService;
