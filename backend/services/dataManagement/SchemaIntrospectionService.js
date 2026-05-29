/*
 * SchemaIntrospectionService — read-only metadata queries against
 * `information_schema` and `pg_catalog`.
 *
 * Every call here is parameterised; no caller-supplied identifier
 * is ever interpolated into SQL. The policy layer is responsible for
 * rejecting unknown tables before reaching this service, but each
 * method re-validates against `TablePolicyService.isAllowedTable` as
 * a belt-and-braces check.
 */

import pool from '../../config/database.js';
import TablePolicyService from './TablePolicyService.js';

/**
 * Normalise a value that should be a list of column names into a plain
 * string[]. PostgreSQL's `ARRAY_AGG` over `information_schema.sql_identifier`
 * can occasionally surface as a literal `"{a,b}"` string in the pg driver
 * when the domain OID is unknown, so we coerce defensively.
 */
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

async function listDomains() {
  const domains = TablePolicyService.getDomains();
  const tableNames = domains.flatMap((d) => d.tables);
  const live = await pool.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = current_schema() AND table_name = ANY($1::text[])`,
    [tableNames]
  );
  const liveSet = new Set(live.rows.map((r) => r.table_name));
  return domains.map((d) => ({
    key: d.key,
    label: d.label,
    tables: d.tables
      .filter((t) => liveSet.has(t))
      .map((t) => ({
        name: t,
        exists: true,
        writable: TablePolicyService.isWritable(t),
        importable: TablePolicyService.isImportable(t),
      })),
    missing: d.tables.filter((t) => !liveSet.has(t)),
  }));
}

async function getTableSummary(tableName) {
  if (!TablePolicyService.isAllowedTable(tableName)) {
    return null;
  }

  const tableRes = await pool.query(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = current_schema() AND table_name = $1`,
    [tableName]
  );
  if (tableRes.rowCount === 0) return null;

  const colsRes = await pool.query(
    `SELECT column_name, data_type, is_nullable, column_default, character_maximum_length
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

  const fkRes = await pool.query(
    `SELECT kcu.column_name AS column_name,
            ccu.table_name AS references_table,
            ccu.column_name AS references_column,
            tc.constraint_name
     FROM information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu
       ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema = kcu.table_schema
     JOIN information_schema.constraint_column_usage ccu
       ON ccu.constraint_name = tc.constraint_name
      AND ccu.table_schema = tc.table_schema
     WHERE tc.table_schema = current_schema()
       AND tc.table_name = $1
       AND tc.constraint_type = 'FOREIGN KEY'`,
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

  const idxRes = await pool.query(
    `SELECT indexname, indexdef
     FROM pg_indexes
     WHERE schemaname = current_schema() AND tablename = $1
     ORDER BY indexname`,
    [tableName]
  );

  return {
    name: tableName,
    domain: TablePolicyService.getDomainForTable(tableName),
    columns: colsRes.rows.map((r) => ({
      name: r.column_name,
      dataType: r.data_type,
      nullable: r.is_nullable === 'YES',
      default: r.column_default,
      maxLength: r.character_maximum_length,
    })),
    primaryKey: pkRes.rows.map((r) => r.column_name),
    foreignKeys: fkRes.rows.map((r) => ({
      column: r.column_name,
      referencesTable: r.references_table,
      referencesColumn: r.references_column,
      constraintName: r.constraint_name,
    })),
    uniqueConstraints: uniqRes.rows.map((r) => ({
      name: r.constraint_name,
      columns: normalizeColumnList(r.columns),
    })),
    indexes: idxRes.rows.map((r) => ({
      name: r.indexname,
      definition: r.indexdef,
    })),
    writable: TablePolicyService.isWritable(tableName),
    importable: TablePolicyService.isImportable(tableName),
  };
}

async function getRowCounts() {
  const domains = TablePolicyService.getDomains();
  const allTables = domains.flatMap((d) => d.tables);

  const existsRes = await pool.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = current_schema() AND table_name = ANY($1::text[])`,
    [allTables]
  );
  const existing = new Set(existsRes.rows.map((r) => r.table_name));

  const fastTables = allTables.filter(
    (t) => existing.has(t) && TablePolicyService.shouldFastCount(t)
  );
  const estimateTables = allTables.filter(
    (t) => existing.has(t) && !TablePolicyService.shouldFastCount(t)
  );

  const exact = new Map();
  for (const t of fastTables) {
    const r = await pool.query(`SELECT COUNT(*)::bigint AS c FROM ${t}`);
    exact.set(t, { rowCount: Number(r.rows[0].c), estimated: false });
  }

  if (estimateTables.length) {
    const r = await pool.query(
      `SELECT c.relname AS table_name, c.reltuples::bigint AS estimate
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = current_schema()
         AND c.relkind = 'r'
         AND c.relname = ANY($1::text[])`,
      [estimateTables]
    );
    for (const row of r.rows) {
      exact.set(row.table_name, {
        rowCount: Number(row.estimate),
        estimated: true,
      });
    }
  }

  const out = {};
  for (const t of allTables) {
    if (!existing.has(t)) {
      out[t] = { rowCount: null, estimated: false, missing: true };
    } else {
      out[t] = exact.get(t) || { rowCount: 0, estimated: false };
    }
  }
  return out;
}

async function getRecentlyUpdated() {
  // Best-effort "last activity" indicator using statio stats. Falls back
  // silently if pg_stat_user_tables is unavailable in the deployment.
  try {
    const r = await pool.query(
      `SELECT relname AS table_name,
              GREATEST(
                COALESCE(last_autovacuum, '-infinity'::timestamptz),
                COALESCE(last_autoanalyze, '-infinity'::timestamptz),
                COALESCE(last_vacuum, '-infinity'::timestamptz),
                COALESCE(last_analyze, '-infinity'::timestamptz)
              ) AS last_activity
       FROM pg_stat_user_tables
       WHERE schemaname = current_schema()
       ORDER BY last_activity DESC NULLS LAST
       LIMIT 50`
    );
    return r.rows.map((row) => ({
      table: row.table_name,
      lastActivity: row.last_activity,
    }));
  } catch (err) {
    return [];
  }
}

/**
 * Build a relational graph of every allowed table:
 *   - nodes: one per allowed table that physically exists, with domain + column count
 *   - edges: one per foreign-key constraint between two allowed tables
 *
 * Designed to be cheap enough to drive a live diagram (single round-trip,
 * one query per result set) — the heavy lifting happens in PostgreSQL.
 */
async function getSchemaGraph() {
  const domains = TablePolicyService.getDomains();
  const domainByTable = new Map();
  for (const d of domains) {
    for (const t of d.tables) {
      domainByTable.set(t, { key: d.key, label: d.label });
    }
  }
  const allowed = Array.from(domainByTable.keys());

  const existsRes = await pool.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = current_schema() AND table_name = ANY($1::text[])`,
    [allowed]
  );
  const liveTables = existsRes.rows.map((r) => r.table_name);

  if (liveTables.length === 0) {
    return { nodes: [], edges: [], domains: domains.map((d) => ({ key: d.key, label: d.label })) };
  }

  const colsRes = await pool.query(
    `SELECT table_name, COUNT(*)::int AS column_count
     FROM information_schema.columns
     WHERE table_schema = current_schema()
       AND table_name = ANY($1::text[])
     GROUP BY table_name`,
    [liveTables]
  );
  const columnCountByTable = new Map(
    colsRes.rows.map((r) => [r.table_name, r.column_count])
  );

  const pkRes = await pool.query(
    `SELECT tc.table_name, kcu.column_name::text AS column_name
     FROM information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu
       ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema = kcu.table_schema
     WHERE tc.table_schema = current_schema()
       AND tc.table_name = ANY($1::text[])
       AND tc.constraint_type = 'PRIMARY KEY'`,
    [liveTables]
  );
  const pkByTable = new Map();
  for (const r of pkRes.rows) {
    if (!pkByTable.has(r.table_name)) pkByTable.set(r.table_name, []);
    pkByTable.get(r.table_name).push(r.column_name);
  }

  const fkRes = await pool.query(
    `SELECT tc.constraint_name,
            tc.table_name        AS source_table,
            kcu.column_name::text AS source_column,
            ccu.table_name       AS target_table,
            ccu.column_name::text AS target_column
     FROM information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu
       ON tc.constraint_name = kcu.constraint_name
      AND tc.table_schema = kcu.table_schema
     JOIN information_schema.constraint_column_usage ccu
       ON ccu.constraint_name = tc.constraint_name
      AND ccu.table_schema = tc.table_schema
     WHERE tc.table_schema = current_schema()
       AND tc.constraint_type = 'FOREIGN KEY'
       AND tc.table_name = ANY($1::text[])
       AND ccu.table_name = ANY($1::text[])`,
    [liveTables]
  );

  const nodes = liveTables.map((name) => {
    const d = domainByTable.get(name) || { key: 'OTHER', label: 'Other' };
    return {
      id: name,
      table: name,
      domain: d.key,
      domainLabel: d.label,
      columnCount: columnCountByTable.get(name) ?? 0,
      primaryKey: pkByTable.get(name) ?? [],
      writable: TablePolicyService.isWritable(name),
    };
  });

  const edges = fkRes.rows.map((r) => ({
    id: `${r.source_table}.${r.source_column}->${r.target_table}.${r.target_column}#${r.constraint_name}`,
    source: r.source_table,
    target: r.target_table,
    sourceColumn: r.source_column,
    targetColumn: r.target_column,
    constraintName: r.constraint_name,
  }));

  return {
    nodes,
    edges,
    domains: domains.map((d) => ({ key: d.key, label: d.label })),
  };
}

export const SchemaIntrospectionService = {
  listDomains,
  getTableSummary,
  getRowCounts,
  getRecentlyUpdated,
  getSchemaGraph,
};

export default SchemaIntrospectionService;
