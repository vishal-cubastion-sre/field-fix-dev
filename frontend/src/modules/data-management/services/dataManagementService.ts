import { API_URL, fetchBlobWithFilenameGet, request, requestFormData, triggerBlobDownload } from '../../../lib/api';

export type SchemaTable = {
  name: string;
  exists: boolean;
  writable?: boolean;
  importable?: boolean;
};
export type SchemaDomain = {
  key: string;
  label: string;
  tables: SchemaTable[];
  missing: string[];
};

export type ColumnMeta = {
  name: string;
  dataType: string;
  nullable: boolean;
  default: string | null;
  maxLength: number | null;
};

export type TableSummary = {
  name: string;
  domain: string | null;
  columns: ColumnMeta[];
  primaryKey: string[];
  foreignKeys: Array<{
    column: string;
    referencesTable: string;
    referencesColumn: string;
    constraintName: string;
  }>;
  uniqueConstraints: Array<{ name: string; columns: string[] }>;
  indexes: Array<{ name: string; definition: string }>;
  writable: boolean;
  importable: boolean;
};

export type RowCounts = Record<
  string,
  { rowCount: number | null; estimated: boolean; missing?: boolean }
>;

export type SchemaGraphNode = {
  id: string;
  table: string;
  domain: string;
  domainLabel: string;
  columnCount: number;
  primaryKey: string[];
  writable: boolean;
};

export type SchemaGraphEdge = {
  id: string;
  source: string;
  target: string;
  sourceColumn: string;
  targetColumn: string;
  constraintName: string;
};

export type SchemaGraph = {
  nodes: SchemaGraphNode[];
  edges: SchemaGraphEdge[];
  domains: Array<{ key: string; label: string }>;
};

export type RowsResponse = {
  table: string;
  columns: { name: string; dataType: string }[];
  rows: Array<Record<string, unknown>>;
  page: number;
  pageSize: number;
  total: number;
};

export type TableFilter = {
  column: string;
  op: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'like' | 'is_null' | 'is_not_null';
  value?: string | number | null;
};

export type ImportPreview = {
  table: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  usableColumns: string[];
  skippedColumns: string[];
  sampleRows: Array<Record<string, unknown>>;
  errors: Array<{ rowIndex: number; errors: Array<{ column: string; value: unknown; reason: string }> }>;
  primaryKey: string[];
  uniqueConstraints: Array<{ name: string; columns: string[] }>;
};

export type DemoValidationResult = {
  zipPath: string;
  strict: boolean;
  pass: boolean;
  summary: { total: number; ok: number; mismatch: number; missing: number; extra: number };
  results: Array<{
    cft: string;
    status: 'ok' | 'mismatch' | 'missing' | 'extra';
    diffs: Array<{ key: string; expected: unknown; actual: unknown }>;
  }>;
};

export type LegacyImportPhase = {
  key: string;
  label: string;
  status: 'pending' | 'running' | 'success' | 'failed';
  processed: number | null;
  total: number | null;
  errors: number;
  summary: Record<string, unknown> | null;
  started_at: string | null;
  finished_at: string | null;
};

export type LegacyImportRunSummary = {
  id: number;
  started_by: number | null;
  started_at: string;
  finished_at: string | null;
  status: 'pending' | 'running' | 'success' | 'partial_failure' | 'failed' | 'cancelled';
  current_phase: string | null;
  ffp_dump_filename: string | null;
  dump12_filename: string | null;
};

export type LegacyImportRunDetail = LegacyImportRunSummary & {
  ffp_dump_size: number | null;
  dump12_size: number | null;
  cancel_requested: boolean;
  phases: LegacyImportPhase[];
  validation_report: Record<string, unknown> | null;
  error_message: string | null;
  errors: Array<{
    id: number;
    phase: string;
    source_table: string | null;
    source_pk: string | null;
    row_index: number | null;
    error_code: string | null;
    error_data: Record<string, unknown>;
    created_at: string;
  }>;
};

const BASE = '/api/data-management';

export const dataManagementService = {
  // ---------- Schema ----------
  getDomains: () => request<SchemaDomain[]>(`${BASE}/schema/domains`),
  getTable: (tableName: string) => request<TableSummary>(`${BASE}/schema/tables/${encodeURIComponent(tableName)}`),
  getRowCounts: () => request<RowCounts>(`${BASE}/schema/row-counts`),
  getRecentActivity: () =>
    request<Array<{ table: string; lastActivity: string }>>(`${BASE}/schema/recent-activity`),
  getSchemaGraph: () => request<SchemaGraph>(`${BASE}/schema/graph`),

  // ---------- Rows ----------
  listRows: (
    tableName: string,
    params: {
      page?: number;
      pageSize?: number;
      sortColumn?: string;
      sortDir?: 'asc' | 'desc';
      search?: string;
      filters?: TableFilter[];
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.page) qs.append('page', String(params.page));
    if (params.pageSize) qs.append('pageSize', String(params.pageSize));
    if (params.sortColumn) qs.append('sortColumn', params.sortColumn);
    if (params.sortDir) qs.append('sortDir', params.sortDir);
    if (params.search) qs.append('search', params.search);
    if (params.filters && params.filters.length) qs.append('filters', JSON.stringify(params.filters));
    const url = qs.toString()
      ? `${BASE}/tables/${encodeURIComponent(tableName)}/rows?${qs.toString()}`
      : `${BASE}/tables/${encodeURIComponent(tableName)}/rows`;
    return request<RowsResponse>(url);
  },

  /** @deprecated Prefer exportRowsCsvToFile — Bearer auth, no token in URL. */
  exportRowsCsvUrl: (
    tableName: string,
    params: { sortColumn?: string; sortDir?: 'asc' | 'desc'; search?: string; filters?: TableFilter[] } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.sortColumn) qs.append('sortColumn', params.sortColumn);
    if (params.sortDir) qs.append('sortDir', params.sortDir);
    if (params.search) qs.append('search', params.search);
    if (params.filters && params.filters.length) qs.append('filters', JSON.stringify(params.filters));
    return `${API_URL}${BASE}/tables/${encodeURIComponent(tableName)}/export${
      qs.toString() ? `?${qs.toString()}` : ''
    }`;
  },

  exportRowsCsvToFile: async (
    tableName: string,
    params: { sortColumn?: string; sortDir?: 'asc' | 'desc'; search?: string; filters?: TableFilter[] } = {},
  ): Promise<void> => {
    const qs = new URLSearchParams();
    if (params.sortColumn) qs.append('sortColumn', params.sortColumn);
    if (params.sortDir) qs.append('sortDir', params.sortDir);
    if (params.search) qs.append('search', params.search);
    if (params.filters && params.filters.length) qs.append('filters', JSON.stringify(params.filters));
    const q = qs.toString();
    const path = `${BASE}/tables/${encodeURIComponent(tableName)}/export${q ? `?${q}` : ''}`;
    const fallback = `${String(tableName).replace(/[^\w.-]+/g, '_') || 'export'}.csv`;
    const { blob, filename } = await fetchBlobWithFilenameGet(path, fallback);
    triggerBlobDownload(blob, filename);
  },

  createRow: (tableName: string, payload: Record<string, unknown>) =>
    request<Record<string, unknown>>(`${BASE}/tables/${encodeURIComponent(tableName)}/rows`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateRow: (tableName: string, id: string | number, payload: Record<string, unknown>) =>
    request<Record<string, unknown>>(
      `${BASE}/tables/${encodeURIComponent(tableName)}/rows/${encodeURIComponent(String(id))}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  deleteRow: (tableName: string, id: string | number) =>
    request<{ deleted: boolean }>(
      `${BASE}/tables/${encodeURIComponent(tableName)}/rows/${encodeURIComponent(String(id))}`,
      { method: 'DELETE' }
    ),

  listAudit: (tableName: string, limit = 100) =>
    request<
      Array<{
        id: number;
        user_id: number | null;
        action: string;
        target_table: string;
        target_pk: string | null;
        before_data: unknown;
        after_data: unknown;
        metadata: unknown;
        created_at: string;
      }>
    >(
      `${BASE}/tables/${encodeURIComponent(tableName)}/audit?limit=${limit}`
    ),

  // ---------- CSV import ----------
  previewImport: (tableName: string, csvText: string) =>
    request<ImportPreview>(`${BASE}/import/${encodeURIComponent(tableName)}/preview`, {
      method: 'POST',
      body: JSON.stringify({ csvText }),
    }),

  commitImport: (tableName: string, csvText: string, conflict?: string[]) =>
    request<{
      rowsAffected: number;
      validRows: number;
      skippedColumns: string[];
      conflictColumns: string[];
    }>(`${BASE}/import/${encodeURIComponent(tableName)}/commit`, {
      method: 'POST',
      body: JSON.stringify({ csvText, conflict }),
    }),

  // ---------- Demo loader ----------
  runDemoImport: (payload: { zipPath?: string; dryRun?: boolean } = {}) =>
    request<{ ok: boolean; dryRun: boolean; zipPath: string; startedAt: string; finishedAt: string }>(
      `${BASE}/demo/import`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  runDemoValidation: (params: { strict?: boolean; zipPath?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.strict) qs.append('strict', '1');
    if (params.zipPath) qs.append('zipPath', params.zipPath);
    return request<DemoValidationResult>(
      `${BASE}/demo/validate${qs.toString() ? `?${qs.toString()}` : ''}`
    );
  },

  resetDemo: () =>
    request<{ ok: boolean; deletedRows: number }>(`${BASE}/demo/reset`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  // ---------- Migration mapper ----------
  listMappings: () =>
    request<
      Array<{
        id: number;
        name: string;
        description: string | null;
        source_type: string;
        source_ref: string | null;
        target_table: string;
        is_active: boolean;
        created_at: string;
        updated_at: string;
        field_count: number;
      }>
    >(`${BASE}/migrations/mappings`),

  getMapping: (id: number | string) =>
    request<{
      id: number;
      name: string;
      description: string | null;
      source_type: string;
      source_ref: string | null;
      target_table: string;
      is_active: boolean;
      created_at: string;
      updated_at: string;
      fields: Array<{
        id: number;
        mapping_id: number;
        source_field: string | null;
        target_field: string;
        transform_type: string;
        transform_config: unknown;
        is_required: boolean;
        default_value: string | null;
        lookup_table: string | null;
        lookup_key: string | null;
        lookup_value: string | null;
      }>;
    }>(`${BASE}/migrations/mappings/${encodeURIComponent(String(id))}`),

  createMapping: (payload: Record<string, unknown>) =>
    request<unknown>(`${BASE}/migrations/mappings`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateMapping: (id: number | string, payload: Record<string, unknown>) =>
    request<unknown>(`${BASE}/migrations/mappings/${encodeURIComponent(String(id))}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteMapping: (id: number | string) =>
    request<unknown>(`${BASE}/migrations/mappings/${encodeURIComponent(String(id))}`, {
      method: 'DELETE',
    }),

  listRuns: (mappingId?: number | string) => {
    const qs = mappingId ? `?mappingId=${encodeURIComponent(String(mappingId))}` : '';
    return request<
      Array<{
        id: number;
        mapping_id: number;
        started_by: number | null;
        started_at: string;
        finished_at: string | null;
        status: string;
        dry_run: boolean;
        total_source_rows: number | null;
        rows_valid: number | null;
        rows_error: number | null;
        rows_inserted: number | null;
      }>
    >(`${BASE}/migrations/runs${qs}`);
  },

  getRun: (id: number | string) =>
    request<unknown>(`${BASE}/migrations/runs/${encodeURIComponent(String(id))}`),

  executeRun: (payload: { mappingId: number | string; csvText: string; dryRun: boolean }) =>
    request<{
      runId: number;
      status: string;
      sourceRows: number;
      validRows: number;
      errorRows: number;
      insertedRows: number;
      dryRun: boolean;
    }>(`${BASE}/migrations/runs`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // ---------- Legacy DB ----------
  legacyStatus: () => request<{ enabled: boolean }>(`${BASE}/legacy/status`),
  legacyListTables: () => request<string[]>(`${BASE}/legacy/tables`),
  legacyTableRows: (tableName: string, page = 1, pageSize = 50) =>
    request<RowsResponse>(
      `${BASE}/legacy/tables/${encodeURIComponent(tableName)}/rows?page=${page}&pageSize=${pageSize}`
    ),

  // ---------- FFP 1.0 Importer ----------
  legacyImportUpload: (files: { ffpDump?: File | null; dump12?: File | null }) => {
    const form = new FormData();
    if (files.ffpDump) form.append('ffp_dump', files.ffpDump);
    if (files.dump12) form.append('dump12', files.dump12);
    return requestFormData<{ runId: number; status: string }>(`${BASE}/legacy-import/upload`, form);
  },
  legacyImportListRuns: (limit = 50) =>
    request<LegacyImportRunSummary[]>(`${BASE}/legacy-import/runs?limit=${limit}`),
  legacyImportGetRun: (id: number | string) =>
    request<LegacyImportRunDetail>(`${BASE}/legacy-import/runs/${encodeURIComponent(String(id))}`),
  legacyImportCancel: (id: number | string) =>
    request<{ runId: number; cancel_requested: boolean }>(
      `${BASE}/legacy-import/runs/${encodeURIComponent(String(id))}/cancel`,
      { method: 'POST' }
    ),

  // ---------- D2S KPI blob ingest ----------
  getD2sKpiIngestStatus: () =>
    request<{
      enabled: boolean;
      configured: boolean;
      latestBlob: { path: string; lastModified: string; size: number } | null;
      lastSuccess: {
        id: number;
        blob_path: string;
        blob_last_modified: string;
        rows_inserted: number;
        finished_at: string;
      } | null;
    }>(`${BASE}/d2s-kpi/status`),

  ingestD2sKpiBlob: (options?: { force?: boolean }) =>
    request<{
      skipped: boolean;
      blobPath: string;
      blobLastModified: string;
      rowsInserted: number;
      durationMs: number;
      sheetName?: string;
    }>(`${BASE}/d2s-kpi/ingest`, {
      method: 'POST',
      body: JSON.stringify(options ?? {}),
    }),
};

export default dataManagementService;
