/*
 * TablePolicyService — single source of truth for which tables the
 * Data Management Console may inspect, browse, import or mutate, and
 * with which columns / page sizes.
 *
 * Design notes
 * ------------
 * - The console never executes ad-hoc SQL or trusts a `:tableName`
 *   path parameter directly. Every action is gated through this
 *   service, which exposes plain JS objects (no DB calls), so RBAC
 *   in `rbac.js` plus this allowlist together form a defense in depth.
 * - Tables are grouped by functional domain so the Schema Explorer
 *   tree mirrors the rest of FFP (field fix → masters → mappings → etc.).
 * - `readable`/`sortable` columns default to "all columns from
 *   information_schema" when the table is read-only and harmless;
 *   for tables that may contain PII we list columns explicitly.
 */

const DOMAINS = [
  {
    key: 'FIELD_FIX',
    label: 'Field Fix',
    tables: [
      'field_fixes',
      'field_fix_vins',
      'field_fix_parts',
      'field_fix_documents',
      'field_fix_region_releases',
      'field_fix_approval_history',
      'field_fix_gd_release_countries',
    ],
  },
  {
    key: 'MASTER_DATA',
    label: 'Master Data',
    tables: [
      'regions',
      'countries',
      'vehicle_models',
      'aggregates',
      'sub_aggregates',
      'categories',
      'master_cft_data',
      'wsc_market_buckets',
      'sold_to_country_map',
    ],
  },
  {
    key: 'MAPPING',
    label: 'Mapping',
    tables: [
      'country_rc_mapping',
      'gd_regioncenter',
      'gd_countries',
      'gd_model',
      'gd_smtype',
      'gd_aggregate',
      'gd_subaggregate',
      'gd_categories',
    ],
  },
  {
    key: 'USER_MGMT',
    label: 'User Management',
    tables: [
      'users',
      'roles',
      'user_roles',
      'user_regions',
      'user_countries',
      'user_gd_codes',
      'modules',
      'role_permissions',
      'api_registry',
    ],
  },
  {
    key: 'FEEDS',
    label: 'Falcon / Feed Data',
    tables: [
      'falcon_work_orders',
      'falcon_work_order_costs',
      'falcon_fieldfixportal_claim_sync_stage',
      'd2s_parts_allocations',
    ],
  },
  {
    key: 'NOTIFICATION',
    label: 'Notifications',
    tables: [
      'campaign_notifications',
      'notifications',
      'notification_documents',
      'notification_recipients',
      'campaign_notification_documents',
    ],
  },
  {
    key: 'SYSTEM',
    label: 'System',
    tables: [
      'schema_migrations',
      'data_change_audit',
      'demo_seed_records',
      'migration_mappings',
      'migration_mapping_fields',
      'migration_runs',
      'migration_run_errors',
      'migration_staging_records',
    ],
  },
  {
    key: 'LEGACY',
    label: 'Legacy (FFP 1.0)',
    tables: [
      'legacy_migration_runs',
      'legacy_migration_run_errors',
      'legacy_migration_xref',
      'legacy_field_fix_metadata',
      'legacy_vin_metadata',
      'falcon_claim_sync_legacy',
      'legacy_country_alias',
      'legacy_parts_progress',
    ],
  },
];

// Tables whose rows may carry PII / secrets — restrict readable columns
// to a safe subset, never expose credentials columns.
const RESTRICTED_READ_COLUMNS = {
  users: [
    'id',
    'name',
    'email',
    'language',
    'sso_id',
    'region',
    'is_active',
    'created_at',
    'updated_at',
  ],
  api_registry: ['id', 'method', 'path', 'module_key', 'required_access', 'is_active', 'created_at', 'updated_at'],
};

// Tables that may be the target of POST/PATCH/DELETE in Phase 5.
// Keep this list intentionally narrow; FK-heavy or workflow tables
// (field_fixes, approval history, etc.) must stay read-only here.
const WRITABLE_TABLES = new Set([
  'regions',
  'countries',
  'vehicle_models',
  'aggregates',
  'sub_aggregates',
  'categories',
  'gd_regioncenter',
  'gd_countries',
  'country_rc_mapping',
  'sold_to_country_map',
  'wsc_market_buckets',
  // Legacy alias table — admins may need to refine country mappings
  // post-import without code changes.
  'legacy_country_alias',
]);

// Tables eligible for the CSV import preview/commit flow.
const IMPORTABLE_TABLES = new Set([
  'd2s_parts_allocations',
  'sold_to_country_map',
  'falcon_work_orders',
  'falcon_work_order_costs',
  'falcon_fieldfixportal_claim_sync_stage',
  'gd_regioncenter',
  'gd_countries',
  'country_rc_mapping',
  'legacy_country_alias',
]);

// Tables we are confident can be fully counted on demand. Larger tables
// fall back to pg_class.reltuples estimates to keep the explorer snappy.
const FAST_COUNT_TABLES = new Set([
  'regions',
  'countries',
  'roles',
  'modules',
  'api_registry',
  'wsc_market_buckets',
  'gd_regioncenter',
  'gd_countries',
  'country_rc_mapping',
  'sold_to_country_map',
  'demo_seed_records',
  'migration_mappings',
  'migration_runs',
  'legacy_migration_runs',
  'legacy_country_alias',
  'legacy_field_fix_metadata',
  'legacy_vin_metadata',
  'legacy_parts_progress',
]);

const ALL_TABLES = new Set(DOMAINS.flatMap((d) => d.tables));

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 500;

function isAllowedTable(tableName) {
  return typeof tableName === 'string' && ALL_TABLES.has(tableName);
}

function getDomains() {
  return DOMAINS.map((d) => ({ ...d, tables: [...d.tables] }));
}

function getDomainForTable(tableName) {
  for (const d of DOMAINS) {
    if (d.tables.includes(tableName)) return d.key;
  }
  return null;
}

function getReadableColumns(tableName, dbColumns) {
  const restricted = RESTRICTED_READ_COLUMNS[tableName];
  if (restricted) {
    return restricted.filter((c) => dbColumns.includes(c));
  }
  return [...dbColumns];
}

function isWritable(tableName) {
  return WRITABLE_TABLES.has(tableName);
}

function isImportable(tableName) {
  return IMPORTABLE_TABLES.has(tableName);
}

function shouldFastCount(tableName) {
  return FAST_COUNT_TABLES.has(tableName);
}

function clampPageSize(requested) {
  const n = Number(requested);
  if (!Number.isFinite(n)) return DEFAULT_PAGE_SIZE;
  if (n <= 0) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.trunc(n), MAX_PAGE_SIZE);
}

export const TablePolicyService = {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  isAllowedTable,
  getDomains,
  getDomainForTable,
  getReadableColumns,
  isWritable,
  isImportable,
  shouldFastCount,
  clampPageSize,
};

export default TablePolicyService;
