import { beginApiRequest, endApiRequest } from './apiLoading';
import { authEntryBrowserPath, isAuthEntryPage } from './authEntry';
import { buildFalconSyncResult } from './falconSyncHttp.js';
import { sanitizeDownloadFileName, toSafeBlobPreviewUrl } from '../utils/safePreviewUrl';

/** Docker/nginx serves config.js with `${VITE_API_URL}` until envsubst runs; treat as unset in local dev. */
const UNSET_API_PLACEHOLDER = '${VITE_API_URL}';

function pickApiUrl(raw: unknown): string {
  if (raw == null || raw === '') return '';
  const s = String(raw).trim();
  if (s === UNSET_API_PLACEHOLDER) return '';
  return s;
}

// In development, use empty string to leverage Vite proxy (same-origin /api → Vite → backend).
// In production, set VITE_API_URL at build time or via config.js + envsubst.
export const API_URL =
  pickApiUrl((window as any)._env_?.VITE_API_URL) ||
  pickApiUrl(import.meta.env.VITE_API_URL) ||
  '';

/** Query scope for RO/GD field-fix APIs (list, detail, notifications). */
export type FieldFixScopeQuery = {
  rc_region_id?: string | null;
  gd_country?: string | null;
  portal_role?: string | null;
};

export function fieldFixScopeForPortal(
  userRole?: string | null,
  roRegionId?: string | null,
  gdCountry?: string | null,
): FieldFixScopeQuery {
  const scope: FieldFixScopeQuery = {};
  if (userRole === 'ro' || userRole === 'gd') scope.portal_role = userRole;
  if (userRole === 'ro' && roRegionId) scope.rc_region_id = String(roRegionId);
  if (userRole === 'gd' && gdCountry) scope.gd_country = String(gdCountry);
  return scope;
}

function buildFieldFixScopeQueryString(opts?: FieldFixScopeQuery): string {
  const params = new URLSearchParams();
  if (opts?.rc_region_id) params.set('rc_region_id', String(opts.rc_region_id));
  if (opts?.gd_country) params.set('gd_country', String(opts.gd_country));
  if (opts?.portal_role) params.set('portal_role', String(opts.portal_role));
  return params.toString();
}

export interface RequestConfig {
  showGlobalLoader?: boolean;
  redirectOn401?: boolean;
}

export async function request<T>(endpoint: string, options?: RequestInit, config: RequestConfig = {}): Promise<T> {
  const url = `${API_URL}${endpoint}`;
  const { showGlobalLoader = true, redirectOn401 = true } = config;

  const token = localStorage.getItem('token');
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...options?.headers,
  };

  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }

  if (showGlobalLoader) {
    beginApiRequest();
  }
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      ...options,
      headers,
    });

    if (response.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      localStorage.removeItem('permissions');
      localStorage.removeItem('selectedRole');
      if (redirectOn401 && typeof window !== 'undefined' && !isAuthEntryPage()) {
        window.location.assign(authEntryBrowserPath());
      }
      if (!redirectOn401) {
        const error = await response.json().catch(() => ({ error: 'Request failed' }));
        const errorMessage = error.errors?.[0]?.msg || error.error || error.message || 'Request failed';
        throw new Error(errorMessage);
      }
      throw new Error('Session expired. Please log in again.');
    }

    if (!response.ok) {
      if (response.status === 413) {
        throw new Error(
          'Request payload is too large for the server. Try reducing VIN or procedure data, or contact support if this should be allowed.'
        );
      }
      const raw = await response.text();
      let errorMessage: string;
      try {
        const error = raw ? JSON.parse(raw) : {};
        const falconErrors = (error as { falcon_errors?: string[] }).falcon_errors;
        const falconDetail =
          Array.isArray(falconErrors) && falconErrors.length > 0
            ? falconErrors.slice(0, 3).join('; ')
            : '';
        errorMessage =
          falconDetail ||
          (error as { errors?: { msg?: string }[] }).errors?.[0]?.msg ||
          (error as { error?: string }).error ||
          (error as { message?: string }).message ||
          '';
      } catch {
        errorMessage = '';
      }
      if (!errorMessage) {
        const snippet = raw.replace(/\s+/g, ' ').trim().slice(0, 160);
        errorMessage =
          response.status === 404 && (snippet.includes('Cannot GET') || snippet.startsWith('<!DOCTYPE'))
            ? `API route not found (${response.status}). Restart the backend so routes are loaded, or call the backend directly on port 3001.`
            : snippet || `Request failed: ${response.status} ${response.statusText}`;
      }
      console.error(`[API] ✗ ${response.status} ${response.statusText}:`, errorMessage);
      throw new Error(errorMessage);
    }

    const data = await response.json();
    return data;
  } catch (error) {
    if (error instanceof TypeError && error.message.includes('fetch')) {
      console.error(`[API] ✗ Network error: Cannot connect to backend at ${API_URL}`);
      throw new Error(`Cannot connect to backend server at ${API_URL}. Is the server running?`);
    }
    throw error;
  } finally {
    if (showGlobalLoader) {
      endApiRequest();
    }
  }
}

export type FalconSyncResult = {
  ok: boolean;
  status: number;
  data: any;
};

/** POST /falcon/sync — returns 422 JSON body instead of throwing (partial local save). */
export async function syncFalconWithResult(
  payload: any,
  config: RequestConfig = {}
): Promise<FalconSyncResult> {
  const url = `${API_URL}/api/field-fixes/falcon/sync`;
  const { showGlobalLoader = true } = config;

  const token = localStorage.getItem('token');
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
  };
  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }

  if (showGlobalLoader) {
    beginApiRequest();
  }
  try {
    const response = await fetch(url, {
      method: 'POST',
      cache: 'no-store',
      headers,
      body: JSON.stringify(payload),
    });

    const raw = await response.text();
    let data: any = null;
    if (raw) {
      try {
        data = JSON.parse(raw);
      } catch {
        data = { error: raw };
      }
    }

    const result = buildFalconSyncResult(response.status, data);
    if (result.throwError) {
      const falconErrors = (data as { falcon_errors?: string[] })?.falcon_errors;
      const falconDetail =
        Array.isArray(falconErrors) && falconErrors.length > 0
          ? falconErrors.slice(0, 3).join('; ')
          : '';
      const errorMessage =
        falconDetail ||
        (data as { errors?: { msg?: string }[] })?.errors?.[0]?.msg ||
        (data as { error?: string })?.error ||
        (data as { message?: string })?.message ||
        `Request failed: ${response.status} ${response.statusText}`;
      throw new Error(errorMessage);
    }

    return { ok: result.ok, status: result.status, data: result.data };
  } catch (error) {
    if (error instanceof TypeError && error.message.includes('fetch')) {
      throw new Error(`Cannot connect to backend server at ${API_URL}. Is the server running?`);
    }
    throw error;
  } finally {
    if (showGlobalLoader) {
      endApiRequest();
    }
  }
}

/**
 * Parses RFC 5987-style `filename*=UTF-8''…` and the simpler `filename="…"`
 * forms of a Content-Disposition header. Falls back to `fallback` if the
 * header is missing or unparseable (so callers always get a usable name).
 */
export function parseFilenameFromContentDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const star = header.match(/filename\*\s*=\s*(?:UTF-8'')?"?([^";]+)"?/i);
  if (star && star[1]) {
    try { return decodeURIComponent(star[1]); } catch { /* fall through */ }
  }
  const plain = header.match(/filename\s*=\s*"?([^";]+)"?/i);
  if (plain && plain[1]) return plain[1].trim();
  return fallback;
}

/**
 * Triggers a browser download for a Blob via a synthesized `<a download>` link.
 * Uses blob: URLs only, sanitized filenames, and no appendChild (DOM XSS safe).
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  if (!(blob instanceof Blob)) return;
  const safeName = sanitizeDownloadFileName(filename);
  const objectUrl = URL.createObjectURL(blob);
  const safeUrl = toSafeBlobPreviewUrl(objectUrl);
  if (!safeUrl) {
    URL.revokeObjectURL(objectUrl);
    return;
  }
  try {
    const a = document.createElement('a');
    a.href = safeUrl;
    a.download = safeName;
    a.rel = 'noopener';
    a.click();
  } finally {
    URL.revokeObjectURL(safeUrl);
  }
}

/** Authenticated GET that returns the Blob plus the server-suggested filename. */
export async function fetchBlobWithFilenameGet(
  endpoint: string,
  fallbackFilename: string,
  config: RequestConfig = {},
): Promise<{ blob: Blob; filename: string }> {
  const url = `${API_URL}${endpoint}`;
  const { showGlobalLoader = true, redirectOn401 = true } = config;
  const token = localStorage.getItem('token');
  const headers: HeadersInit = {};
  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }
  if (showGlobalLoader) beginApiRequest();
  try {
    const response = await fetch(url, { cache: 'no-store', headers });
    if (response.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      localStorage.removeItem('permissions');
      localStorage.removeItem('selectedRole');
      if (redirectOn401 && typeof window !== 'undefined' && !isAuthEntryPage()) {
        window.location.assign(authEntryBrowserPath());
      }
      throw new Error('Session expired. Please log in again.');
    }
    if (!response.ok) {
      const raw = await response.text();
      let msg = '';
      try {
        const j = raw ? JSON.parse(raw) : {};
        msg = (j as { error?: string }).error || (j as { message?: string }).message || '';
      } catch {
        msg = raw.replace(/\s+/g, ' ').trim().slice(0, 200);
      }
      throw new Error(msg || `Request failed: ${response.status}`);
    }
    const blob = await response.blob();
    const filename = parseFilenameFromContentDisposition(
      response.headers.get('Content-Disposition'),
      fallbackFilename,
    );
    return { blob, filename };
  } finally {
    if (showGlobalLoader) endApiRequest();
  }
}

/** Authenticated GET returning a Blob (CSV/binary); does not parse JSON body on success. */
export async function fetchBlobGet(endpoint: string, config: RequestConfig = {}): Promise<Blob> {
  const url = `${API_URL}${endpoint}`;
  const { showGlobalLoader = true, redirectOn401 = true } = config;
  const token = localStorage.getItem('token');
  const headers: HeadersInit = {};
  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }
  if (showGlobalLoader) beginApiRequest();
  try {
    const response = await fetch(url, { cache: 'no-store', headers });
    if (response.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      localStorage.removeItem('permissions');
      localStorage.removeItem('selectedRole');
      if (redirectOn401 && typeof window !== 'undefined' && !isAuthEntryPage()) {
        window.location.assign(authEntryBrowserPath());
      }
      throw new Error('Session expired. Please log in again.');
    }
    if (!response.ok) {
      const raw = await response.text();
      let msg = '';
      try {
        const j = raw ? JSON.parse(raw) : {};
        msg = (j as { error?: string }).error || (j as { message?: string }).message || '';
      } catch {
        msg = raw.replace(/\s+/g, ' ').trim().slice(0, 200);
      }
      throw new Error(msg || `Request failed: ${response.status}`);
    }
    return response.blob();
  } finally {
    if (showGlobalLoader) endApiRequest();
  }
}

/** POST multipart (do not set Content-Type; browser sets boundary). */
export async function requestFormData<T>(endpoint: string, formData: FormData, config: RequestConfig = {}): Promise<T> {
  const url = `${API_URL}${endpoint}`;
  const { showGlobalLoader = true } = config;
  const token = localStorage.getItem('token');
  const headers: HeadersInit = {};
  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }

  if (showGlobalLoader) {
    beginApiRequest();
  }
  try {
    const response = await fetch(url, {
      method: 'POST',
      body: formData,
      headers,
    });

    if (response.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      localStorage.removeItem('permissions');
      localStorage.removeItem('selectedRole');
      if (typeof window !== 'undefined' && !isAuthEntryPage()) {
        window.location.assign(authEntryBrowserPath());
      }
      throw new Error('Session expired. Please log in again.');
    }

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Request failed' }));
      const errorMessage = error.errors?.[0]?.msg || error.error || error.message || `Request failed: ${response.status}`;
      throw new Error(errorMessage);
    }

    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof TypeError && error.message.includes('fetch')) {
      throw new Error(`Cannot connect to backend server at ${API_URL}. Is the server running?`);
    }
    throw error;
  } finally {
    if (showGlobalLoader) {
      endApiRequest();
    }
  }
}

export interface Region {
  id: string;
  code: string;
  name: string;
  description: string | null;
}

export interface Country {
  id: string;
  region_id: string;
  code: string;
  name: string;
  /** BRD WSC market bucket (C10–C14, C00); set when backend exposes column */
  wsc_market_bucket_id?: string;
}

/** BRD §1.6 — six WSC market buckets (C10–C14, C00) */
export interface WscMarketBucket {
  id: string;
  code: string;
  name: string;
  sort_order: number;
}

export interface VehicleModel {
  id: string;
  category: 'Truck' | 'Bus';
  model_code: string;
  name: string;
  description: string | null;
}

export interface Aggregate {
  id: string;
  name: string;
  description: string | null;
  code?: string | null;
  master_aggregate_id?: string | null;
}

export interface SubAggregate {
  id: string;
  aggregate_id: string | null;
  name: string;
  description: string | null;
  code?: string | null;
  master_subaggregate_id?: string | null;
}

/** Legacy `notifications` table rows (in-app inbox, including Manage Users broadcast). */
export interface Notification {
  id: number;
  user_id: number;
  field_fix_id: string | null;
  type: string;
  title: string;
  message: string;
  link: string | null;
  is_read: boolean;
  read_at: string | null;
  priority: string | null;
  metadata: unknown;
  created_at: string;
  expires_at: string | null;
}

export interface DBFieldFix {
  id: string;
  name: string;
  wsc_code: string | null;
  kit_part_number: string | null;
  mftbc_accounting_order: string | null;
  campaign_type: 'Service' | 'Recall' | 'Fix Before Registration';
  severity: 'High' | 'Medium' | 'Low';
  status: string;
  /** Set after CS Approver approves; required before Release to RO */
  cs_approver_signed_off?: boolean;
  /** RO release to GD: subset of markets; when set, GD list/detail respects this scope. */
  gd_release_countries?: string[] | null;
  /** Legacy RO release email recipients. New field-fix GD release is country-based only. */
  gd_release_external_emails?: string[] | null;
  /** RO list: true when `field_fix_region_releases` has `released_to_rc_at` for a WSC region in the current scope. */
  rc_region_released_to_scope?: boolean;
  /** RO detail: workflow status derived for the selected RC region scope. */
  rc_region_scoped_status?: string | null;
  /** RO detail/list: true when the scoped region has `released_to_gd_at`. */
  rc_region_released_to_gd?: boolean;
  rc_region_released_to_gd_at?: string | null;
  rc_region_released_to_gd_by?: string | null;
  /** FF-wide list rollup: true when any region has been released to RO. */
  any_region_released_to_ro?: boolean;
  /** FF-wide list rollup: true when RO selected at least one GD country. */
  any_gd_country_released?: boolean;
  /** FF-wide list rollup: distinct count of regions with `released_to_rc_at` set. */
  released_region_count?: number;
  /** FF-wide list rollup: distinct count of regions impacted by this field fix's VINs. */
  affected_region_count?: number;
  /** FF-wide list rollup: true when every impacted region has been released to RO. */
  all_regions_released_to_ro?: boolean;
  region_id: string | null;
  region_name: string | null;
  region_code: string | null;
  country_id: string | null;
  vehicle_model_id: string | null;
  vehicle_model_name: string | null;
  vehicle_model_category?: string | null;
  model_code: string | null;
  aggregate_id: string | null;
  aggregate_name: string | null;
  sub_aggregate_id: string | null;
  sub_aggregate_name: string | null;
  pqr_trp_number: string | null;
  ff_qm_code_number: string | null;
  /** QM Creator's Identification → Manufacturer Key (free-text, optional). */
  manufacturer_key?: string | null;
  qm_release_date: string | null;
  target_end_date: string | null;
  target_date_overridden: boolean;
  budget_allocated: number;
  cft_number: string | null;
  cft_type: string | null;
  work_description: string | null;
  work_summary: string | null;
  reason_for_return: string | null;
  reason_for_re_release: string | null;
  revised_by: string | null;
  revised_date: string | null;
  revision_remarks: string | null;
  labor_hours: number;
  total_vins: number;
  completed_vins: number;
  parts_not_applicable: boolean;
  version: string;
  remarks: string | null;
  created_at: string;
  updated_at: string;
  /** Optional list fields — present when API returns them */
  falcon_synced?: boolean | null;
  falcon_sync_status?: string | null;
  falcon_synced_at?: string | null;
  falcon_external_id?: string | null;
  falcon_field_fix_code?: string | null;
  falcon_sync_error_message?: string | null;
  cs_release_date?: string | null;
  country_name?: string | null;
  /** RO/GD portal list: VIN counts and labels scoped to the active region/country filter. */
  scoped_total_vins?: number | null;
  scoped_completed_vins?: number | null;
  scoped_country_name?: string | null;
  scoped_region_name?: string | null;
  scoped_wsc_codes?: string | null;
  planned_oem_parts_cost?: number | null;
  planned_labour_cost?: number | null;
  planned_services_cost?: number | null;
  planned_non_oem_cost?: number | null;
  planned_jimuhi_cost?: number | null;
  vin_list?: any[];
  procedures?: any[];
  vins?: any[];
  vin_affected_region_ids?: string[];
  /** Creator UI scope (Truck/Bus); independent of vehicle_models.category when set */
  vehicle_scope_category?: string | null;
  treatment_of_parts?: string | null;
  vin_validation_state?: unknown;
}

export interface FieldFixProgressSummary {
  total: number;
  on_track: number;
  attention: number;
  urgent: number;
}

export interface FieldFixPagedResponse {
  items: DBFieldFix[];
  total: number;
  page: number;
  pageSize: number;
  progressSummary?: FieldFixProgressSummary;
}

export interface FieldFixTabCountsResponse {
  all: number;
  drafts: number;
  returned: number;
  approvals: number;
  released: number;
  ro_released: number;
  gd_released: number;
  hold: number;
  archived: number;
  cshq_awaiting_cs: number;
  cshq_in_progress: number;
  cshq_new_from_qm: number;
  gd_pending: number;
}

export interface VINStatus {
  fieldFixId: string;
  fieldFixName: string;
  status: string;
  regionCenter: string;
  country: string;
  laborHrs: number;
  targetDate: string;
  agingDays: number;
  filingRequired: boolean;
  filingDate: string | null;
}

export interface VINSearchResponse {
  vin: string;
  page: number;
  pageSize: number;
  total: number;
  results: VINStatus[];
}

export interface VinValidationRow {
  vin: string;
  country_id: string | null;
  country_name: string | null;
  region_id: string | null;
  model_name?: string | null;
  production_date?: string | null;
}

export interface VinValidationResponse {
  valid: VinValidationRow[];
  invalid: string[];
}

export interface FieldFixPart {
  id: string;
  field_fix_id: string;
  part_number: string;
  description: string | null;
  description_jap?: string | null;
  quantity_per_vin: number;
  order_type: 'FOC' | 'Billable';
  is_alternative: boolean;
  source_of_supply: string | null;
  /** Present from API; used to preserve kit → children order */
  created_at?: string;
}

export interface DocumentSharePickItem {
  id: string;
  document_type: string;
  file_name: string;
  label: string;
  source: 'QM' | 'CS' | 'RC';
  selected?: boolean;
  region_id?: string | null;
  share_region_id?: string | null;
  region_name?: string | null;
  wsc_bucket_id?: string | null;
  version?: number;
  mime_type?: string | null;
  file_size?: number | null;
  created_at?: string;
}

export interface CsRcSharePicklistResponse {
  region_id: string;
  items: DocumentSharePickItem[];
  default_selected_ids: string[];
}

export interface RcGdSharePicklistResponse {
  items: DocumentSharePickItem[];
  default_selected_ids: string[];
}

export interface FieldFixDocument {
  id: string;
  document_type: string;
  region_id?: string | null;
  region_name?: string | null;
  region_code?: string | null;
  wsc_bucket_id?: string | null;
  template_master_id?: string | null;
  version?: number | null;
  status?: 'active' | 'superseded' | 'deleted' | null;
  superseded_by?: string | null;
  file_name: string;
  file_size: number | null;
  mime_type: string | null;
  is_auto_generated: boolean;
  created_by?: number | null;
  created_at: string;
}

export type FalconHistoryAction = 'falcon_synced' | 'falcon_resynced' | 'falcon_vin_validated';

export interface FieldFixVersionChangeField {
  field: string;
  label: string;
  before: string;
  after: string;
}

export interface FieldFixVersionDocumentChange {
  documentId: string;
  name: string;
  action: 'Added' | 'Removed' | 'Modified';
}

export interface FieldFixVersionListEntry {
  version: string;
  revisedBy: string;
  revisedDate: string;
  revisionRemarks: string;
  status: string;
  isOriginal?: boolean;
  id?: string;
  hasSnapshot?: boolean;
  derived?: boolean;
  changedFields?: FieldFixVersionChangeField[];
  documentChanges?: FieldFixVersionDocumentChange[];
}

export interface FieldFixVersionSnapshotDocument {
  id?: string;
  document_type?: string;
  file_name?: string | null;
  region_id?: string | null;
  region_name?: string | null;
  version?: number | null;
  status?: string | null;
}

export interface FieldFixVersionSnapshotResponse {
  version: string;
  derived: boolean;
  createdAt: string;
  createdBy: string | null;
  snapshot: {
    capturedAt?: string;
    fieldFix: Record<string, unknown>;
    procedures: Array<Record<string, unknown>>;
    parts: Array<Record<string, unknown>>;
    vins: Array<Record<string, unknown>>;
    documents: FieldFixVersionSnapshotDocument[];
  };
}

export interface FieldFixVersionDiffResponse {
  version: string;
  previousVersion: string | null;
  derived: boolean;
  changedFields: FieldFixVersionChangeField[];
  documentChanges: FieldFixVersionDocumentChange[];
}

export interface DocumentScope {
  wsc_bucket_id?: string;
  bucket_code?: string;
  bucket_name?: string;
  region_id?: string;
  region_code?: string;
  region_name?: string;
  country_names: string[];
  vin_count: number;
}

export interface QmFieldDocumentScope {
  country_names: string[];
  vin_count: number;
}

export interface DocumentScopesResponse {
  /** @deprecated Per WSC bucket — QM work order / VIN list use `qm_field`. */
  qm: DocumentScope[];
  /** QM work order & VIN list — one combined scope per field fix. */
  qm_field?: QmFieldDocumentScope;
  /** CS documents — grouped by macro region (AME, EU, APAC, …). */
  cs: DocumentScope[];
}

export interface GenerateDocumentsRequest {
  types: Array<'cover_letter' | 'work_order' | 'vin_list'>;
  scope: 'QM' | 'CS';
  region_id?: string | null;
  wsc_bucket_id?: string | null;
  regenerate?: boolean;
  remarks?: string | null;
}

export interface GenerateDocumentsResponse {
  documents: FieldFixDocument[];
  isRegeneration: boolean;
  details: Array<{
    document_id: string;
    document_type: string;
    scope: 'QM' | 'CS';
    region_id: string | null;
    region_code: string | null;
    wsc_bucket_id: string | null;
    wsc_bucket_code: string | null;
    version: number;
    file_name: string;
    is_regeneration: boolean;
  }>;
}

export interface DocumentHistoryEntry {
  id: string;
  action: string;
  actor_user_id: number | null;
  actor_name: string | null;
  actor_email: string | null;
  actor_role: string | null;
  version: number | null;
  scope_region_id: string | null;
  scope_wsc_bucket_id: string | null;
  template_master_id: string | null;
  remarks: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface UserSignaturePayload {
  source: 'drawn' | 'uploaded';
  payload: string;
}

export interface UserSignatureProfile {
  id: string;
  source: 'drawn' | 'uploaded';
  file_name: string;
  mime_type: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface FieldFixSignatureEntry {
  slot: 'QMM_L3' | 'QMM_L4' | 'PST_L4' | 'FA_STAFF';
  signed_by_user_id: number;
  signed_by_name: string | null;
  signed_by_email: string | null;
  source: 'profile' | 'drawn' | 'uploaded';
  file_name: string;
  mime_type: string;
  signed_at: string;
  signature_hash: string | null;
}

export interface TemplateMasterRow {
  id: string;
  template_key: string;
  flow: 'QM' | 'CS';
  document_type: 'cover_letter' | 'work_order' | 'vin_list';
  region_id: string | null;
  region_code: string | null;
  region_name: string | null;
  campaign_type: string | null;
  file_path: string;
  file_name: string;
  mime_type: string;
  engine: 'docx' | 'xlsx';
  version: number;
  active: boolean;
  placeholders: string[];
  description: string | null;
  created_by: number | null;
  updated_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationRecipientRow {
  id: string;
  region_id: string | null;
  region_code: string | null;
  region_name: string | null;
  country_id: string | null;
  country_code: string | null;
  country_name: string | null;
  role_code: string | null;
  recipient_type: 'to' | 'cc' | 'bcc';
  category:
    | 'cs_cover_letter'
    | 'rc_market_manager'
    | 'rc_managers'
    | 'cfd_signoff'
    | 'release_to_rc'
    | 'release_to_gd'
    | 'reminder';
  email: string;
  name: string | null;
  display_order: number;
  is_primary: boolean;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface WscBucketRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  sort_order: number;
  active: boolean;
  country_count: number;
}

export interface ApprovalHistoryEntry {
  id: string;
  field_fix_id: string;
  step: number;
  role: string;
  action: 'approved' | 'returned' | 'released' | FalconHistoryAction;
  remarks: string | null;
  acted_at: string;
  acted_by: string | null;
  created_at: string;
}

export interface RegionReleaseEntry {
  id: string;
  field_fix_id: string;
  region_id: string;
  documents_generated_at: string | null;
  released_to_cs_approver_at: string | null;
  released_to_rc_at: string | null;
  released_to_gd_at?: string | null;
  released_to_gd_by?: string | null;
  cs_approver_approved_at?: string | null;
  created_at: string;
  updated_at: string;
  /** Joined from `regions` when listing region releases. */
  region_name?: string;
  region_code?: string;
}

export interface FieldFixGdRecipientUser {
  id: number;
  name: string;
  email: string;
  countries?: string[];
}

export interface FieldFixGdRecipientsResponse {
  countriesInScope: string[];
  alreadyReleasedCountries?: string[];
  remainingCountries?: string[];
  gdUsers: FieldFixGdRecipientUser[];
  hint?: string;
}

export interface DashboardStats {
  newReleased: number;
  completed: number;
  inProgress: number;
  onHold: number;
  total: number;
  byStatus?: Record<string, number>;
  /** Count with status `released` */
  releasedToMarket?: number;
  /** Same as newReleased — items in QM/CS approval pipeline */
  inApprovalPipeline?: number;
  /** Draft + returned */
  yetToStart?: number;
  /** Field fixes where total VINs are fully completed */
  vinTargetsMet?: number;
}

export interface DashboardActivityEntry {
  id: string;
  fieldFixId: string;
  fieldFixName: string;
  wscCode: string | null;
  qmCode: string | null;
  step: number;
  role: string;
  action: 'approved' | 'returned' | 'released';
  remarks: string | null;
  actedAt: string | null;
  actedBy: string | null;
  createdAt: string;
}

export interface DashboardRemarkEntry {
  id: string;
  fieldFixId: string;
  fieldFixName: string;
  role: string;
  action: string;
  remarks: string;
  actedAt: string | null;
  actedBy: string | null;
}

export interface DashboardVinTrendEntry {
  month: string;
  totalVins: number;
  completedVins: number;
  value: number;
}

export interface DashboardCampaignEntry {
  name: string;
  count: number;
}

/**
 * Budget Monitoring dashboard types -- mirror Sheet 1 of the Excel spec
 * ("Budget and completion %"). Allocated/Expense/Balance use the same
 * five-column shape (Part / Labor / Non-OE / Services / Total).
 */
export interface BudgetCellSet {
  part: number;
  labor: number;
  nonOe: number;
  services: number;
  total: number;
}

export interface BudgetOverviewCountryChild {
  countryId: string | null;
  countryCode: string | null;
  countryName: string;
  releaseDate: string;
  elapsedMonths: string;
  allocated: BudgetCellSet;
  expense: BudgetCellSet;
  balance: BudgetCellSet;
}

export interface BudgetOverviewRow {
  fieldFixId: string;
  cftNumber: string;
  name: string;
  releaseDate: string;
  elapsedMonths: string;
  allocated: BudgetCellSet;
  expense: BudgetCellSet;
  balance: BudgetCellSet;
  affectedVins: number;
  completedVins: number;
  pctCompletion: number;
  pctLast90: number;
  pctLast60: number;
  pctLast30: number;
  countries: BudgetOverviewCountryChild[];
}

export interface BudgetOverviewPagedResponse {
  items: BudgetOverviewRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** Azure D2S KPI blob sync status (dashboard parts allocation source). */
export interface D2sKpiIngestStatus {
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
}

export interface D2sKpiIngestResult {
  skipped: boolean;
  blobPath: string;
  blobLastModified: string;
  rowsInserted: number;
  durationMs: number;
  sheetName?: string;
  error?: string;
}

/**
 * Parts Details dashboard types -- mirror Sheet 2 ("Parts Consumption").
 * Hierarchy: CFT -> Kit Part -> Country.
 */
export interface PartsAllocation {
  totalPossibleQty: number;
  ordersCreatedQty: number;
  allocatedQty: number;
  totalShipment: number;
}

export interface PartsOverviewCountryRow {
  countryId: string | null;
  countryCode: string | null;
  countryName: string;
  allocation: PartsAllocation;
  partConsumed: number;
  balance: number;
}

export interface PartsOverviewKitRow {
  kitPartNumber: string;
  allocation: PartsAllocation;
  partConsumed: number;
  balance: number;
  countries: PartsOverviewCountryRow[];
}

export interface PartsOverviewRow {
  fieldFixId: string;
  cftNumber: string;
  name: string;
  releaseDate: string;
  elapsedMonths: string;
  hasFieldFixParts?: boolean;
  allocation: PartsAllocation;
  partConsumed: number;
  balance: number;
  affectedVins: number;
  completedVins: number;
  pctCompletion: number;
  pctLast90: number;
  pctLast60: number;
  pctLast30: number;
  kits: PartsOverviewKitRow[];
}

export interface PartsOverviewTotals {
  totalPossibleQty: number;
  ordersCreatedQty: number;
  allocatedQty: number;
  totalShipment: number;
  partsConsumed: number;
}

export interface PartsOverviewPagedResponse {
  items: PartsOverviewRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  totals?: PartsOverviewTotals;
}

export interface PreparationStatusMonth {
  monthKey: string;
  monthLabel: string;
  completed: number;
  pending: number;
  newTopics: number;
  leadTimeDays: number;
}

export interface PreparationStatusSummary {
  totalFieldFix: number;
  completed: number;
  pending: number;
  newTopics: number;
  avgLeadTimeDays: number;
  belowTargetCount: number;
  aboveTargetCount: number;
  targetLeadTimeDays: number;
}

export interface PreparationStatusResponse {
  months: PreparationStatusMonth[];
  summary: PreparationStatusSummary;
}

export const api = {
  fieldFixes: {
    getAll: (roRegionId?: string, gdCountry?: string | null, portalRole?: string | null) => {
      const params = new URLSearchParams();
      if (roRegionId) params.set('rc_region_id', roRegionId);
      if (gdCountry) params.set('gd_country', gdCountry);
      if (portalRole) params.set('portal_role', portalRole);
      const q = params.toString();
      return request<DBFieldFix[]>(`/api/field-fixes${q ? `?${q}` : ''}`);
    },

    getWidgetSummary: (params: {
      portal_role?: string;
      rc_region_id?: string | null;
      gd_country?: string | null;
    }) => {
      const usp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v != null && String(v).trim() !== '') usp.set(k, String(v));
      });
      const q = usp.toString();
      return request<DBFieldFix[]>(
        `/api/field-fixes/widget-summary${q ? `?${q}` : ''}`,
        undefined,
        { showGlobalLoader: false },
      );
    },

    getPaged: (params: {
      page?: number;
      pageSize?: number;
      q?: string;
      view?: string;
      portal_role?: string;
      rc_region_id?: string | null;
      gd_country?: string | null;
      campaign_type?: string | null;
      completion_min?: number | null;
      completion_max?: number | null;
      progress_bucket?: string | null;
      status?: string | null;
      cft_number?: string | null;
      wsc_code?: string | null;
      region_id?: string | null;
      region_ids?: string | null;
      vehicle_model_id?: string | null;
      country_names?: string | null;
      year?: string | null;
      release_date_from?: string | null;
      release_date_to?: string | null;
      include_progress_summary?: boolean;
    }) => {
      const usp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v == null) return;
        if (typeof v === 'boolean') {
          if (v) usp.set(k, 'true');
          return;
        }
        if (String(v).trim() !== '') usp.set(k, String(v));
      });
      return request<FieldFixPagedResponse>(`/api/field-fixes/paged?${usp.toString()}`);
    },

    getTabCounts: (params: {
      portal_role?: string;
      rc_region_id?: string | null;
      gd_country?: string | null;
    }) => {
      const usp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v != null && String(v).trim() !== '') usp.set(k, String(v));
      });
      return request<FieldFixTabCountsResponse>(
        `/api/field-fixes/tab-counts?${usp.toString()}`,
        undefined,
        { showGlobalLoader: false },
      );
    },

    exportListCsv: async (params: {
      q?: string;
      view?: string;
      portal_role?: string;
      rc_region_id?: string | null;
      gd_country?: string | null;
      campaign_type?: string | null;
      completion_min?: number | null;
      completion_max?: number | null;
      progress_bucket?: string | null;
      status?: string | null;
      cft_number?: string | null;
      wsc_code?: string | null;
      region_id?: string | null;
      region_ids?: string | null;
      vehicle_model_id?: string | null;
      country_names?: string | null;
      year?: string | null;
      release_date_from?: string | null;
      release_date_to?: string | null;
    }) => {
      const usp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v != null && String(v).trim() !== '') usp.set(k, String(v));
      });
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_URL}/api/field-fixes/export?${usp.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Export failed');
      return res.blob();
    },

    getById: (id: string, opts?: {
      rc_region_id?: string | null;
      gd_country?: string | null;
      portal_role?: string | null;
    }) => {
      const params = new URLSearchParams();
      if (opts?.rc_region_id) params.set('rc_region_id', String(opts.rc_region_id));
      if (opts?.gd_country) params.set('gd_country', String(opts.gd_country));
      if (opts?.portal_role) params.set('portal_role', String(opts.portal_role));
      const q = params.toString();
      return request<DBFieldFix>(`/api/field-fixes/${id}${q ? `?${q}` : ''}`);
    },

    getRegionReleases: (id: string, opts?: { rc_region_id?: string | null; portal_role?: string | null }) => {
      const params = new URLSearchParams();
      if (opts?.rc_region_id) params.set('rc_region_id', String(opts.rc_region_id));
      if (opts?.portal_role) params.set('portal_role', String(opts.portal_role));
      const q = params.toString();
      return request<RegionReleaseEntry[]>(`/api/field-fixes/${id}/region-releases${q ? `?${q}` : ''}`);
    },

    getGdRecipients: (id: string, roRegionId?: string | null) => {
      const q =
        roRegionId != null && roRegionId !== ''
          ? `?rc_region_id=${encodeURIComponent(roRegionId)}`
          : '';
      return request<FieldFixGdRecipientsResponse>(`/api/field-fixes/${id}/gd-recipients${q}`, undefined, {
        showGlobalLoader: false,
      });
    },

    upsertRegionRelease: (
      id: string,
      payload: {
        region_id: string;
        documents_generated_at?: boolean;
        released_to_cs_approver_at?: boolean;
        released_to_rc_at?: boolean;
        cs_approver_approved_at?: boolean;
      },
    ) =>
      request<any>(`/api/field-fixes/${id}/region-releases`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    getCsRcSharePicklist: (fieldFixId: string, regionId: string) =>
      request<CsRcSharePicklistResponse>(
        `/api/field-fixes/${fieldFixId}/regions/${regionId}/documents/rc-share-picklist`,
      ),

    shareDocumentsToRc: (fieldFixId: string, regionId: string, documentIds: string[]) =>
      request<{ region_id: string; document_ids: string[]; region_release: RegionReleaseEntry }>(
        `/api/field-fixes/${fieldFixId}/regions/${regionId}/share-to-rc`,
        {
          method: 'POST',
          body: JSON.stringify({ document_ids: documentIds }),
        },
      ),

    getRcGdCascadePicklist: (fieldFixId: string, rcRegionId?: string | null) => {
      const params = new URLSearchParams();
      if (rcRegionId) params.set('rc_region_id', String(rcRegionId));
      const q = params.toString();
      return request<RcGdSharePicklistResponse>(
        `/api/field-fixes/${fieldFixId}/documents/gd-cascade-picklist${q ? `?${q}` : ''}`,
      );
    },

    create: (data: Partial<DBFieldFix>) =>
      request<any>('/api/field-fixes', {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    createBulk: (data: any) =>
      request<any>('/api/field-fixes', {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    update: (id: string, data: Partial<DBFieldFix>) =>
      request<DBFieldFix>(`/api/field-fixes/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),

    delete: (id: string) =>
      request<{ message: string }>(`/api/field-fixes/${id}`, {
        method: 'DELETE',
      }),

    checkNameExists: (name: string) =>
      request<{ exists: boolean }>(`/api/field-fixes/exists?name=${encodeURIComponent(name)}`, undefined, { showGlobalLoader: false }),

    getFalconConfig: () =>
      request<{ falcon_api_configured: boolean }>('/api/field-fixes/falcon/config'),

    previewFalcon: (payload: any) =>
      request<any>('/api/field-fixes/falcon/preview', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    validateFalconVins: (payload: {
      chassisNumbers: string[];
      fieldFixCode?: string;
      fieldFixId?: string;
    }) =>
      request<{
        fieldFixCode: string;
        fieldFixCodes?: string[];
        successVins: string[];
        failedVins: Array<string | { chassisNumber?: string; errors?: unknown[] }>;
        totalSuccess: number;
        totalFailed: number;
        totalSubmitted: number;
        vinAssociationResult?: Record<string, unknown>;
        perCode?: Array<Record<string, unknown>>;
        warnings?: Array<{ fieldFixCode: string; error: string }>;
        message?: string;
      }>('/api/field-fixes/falcon/validate-vins', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    syncFalcon: (payload: any) =>
      request<any>('/api/field-fixes/falcon/sync', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    syncFalconWithResult: (payload: any) => syncFalconWithResult(payload),

    syncFalconById: (id: string, payload: Record<string, unknown> = {}) =>
      request<{
        fieldFix: DBFieldFix;
        falcon_sync: unknown;
        falcon_api_configured: boolean;
        message: string;
      }>(`/api/field-fixes/${id}/falcon/sync`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    getApprovalHistory: (id: string) =>
      request<ApprovalHistoryEntry[]>(`/api/field-fixes/${id}/approval-history`),

    getVersions: (id: string, opts?: FieldFixScopeQuery) => {
      const q = buildFieldFixScopeQueryString(opts);
      return request<FieldFixVersionListEntry[]>(
        `/api/field-fixes/${id}/versions${q ? `?${q}` : ''}`,
      );
    },

    getVersionSnapshot: (id: string, versionLabel: string, opts?: FieldFixScopeQuery) => {
      const q = buildFieldFixScopeQueryString(opts);
      const encoded = encodeURIComponent(versionLabel);
      return request<FieldFixVersionSnapshotResponse>(
        `/api/field-fixes/${id}/versions/${encoded}${q ? `?${q}` : ''}`,
      );
    },

    getVersionDiff: (id: string, versionLabel: string, opts?: FieldFixScopeQuery) => {
      const q = buildFieldFixScopeQueryString(opts);
      const encoded = encodeURIComponent(versionLabel);
      return request<FieldFixVersionDiffResponse>(
        `/api/field-fixes/${id}/versions/${encoded}/diff${q ? `?${q}` : ''}`,
      );
    },

    approve: (
      id: string,
      payload: {
        role: string;
        remarks?: string;
        actedBy?: string;
        /** Optional signature capture — see SignatureCaptureDialog. */
        signature?: {
          source: 'profile' | 'drawn' | 'uploaded';
          payload?: string;
        };
      },
    ) =>
      request<DBFieldFix>(`/api/field-fixes/${id}/approve`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    return: (id: string, payload: { role: string; remarks?: string; actedBy?: string }) =>
      request<DBFieldFix>(`/api/field-fixes/${id}/return`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    remind: (id: string) =>
      request<{ notified: number }>(`/api/field-fixes/${id}/remind`, {
        method: 'POST',
        body: JSON.stringify({}),
      }),

    /** QM Creator only: returned → full QM chain or direct to the role that returned. Optional targetStep 1–6 pins the queue when multiple returns exist. */
    reRelease: (id: string, payload: { mode: 'full' | 'direct'; targetStep?: number }) =>
      request<DBFieldFix>(`/api/field-fixes/${id}/re-release`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    /**
     * RO -> GD release. Wraps the generic update and guarantees the step-7
     * `released` row is recorded in field_fix_approval_history.
     */
    roRelease: (
      id: string,
      payload: { countries: string[]; rcRegionId?: string | null; document_ids?: string[] },
    ) =>
      request<DBFieldFix>(`/api/field-fixes/${id}/rc-release`, {
        method: 'POST',
        body: JSON.stringify({
          countries: payload.countries,
          rcRegionId: payload.rcRegionId,
          document_ids: payload.document_ids,
        }),
      }),

    submitCsApproval: (id: string) =>
      request<DBFieldFix>(`/api/field-fixes/${id}/submit-cs-approval`, { method: 'POST' }),

    csApprove: (
      id: string,
      payload: {
        remarks?: string;
        signature?: {
          source: 'profile' | 'drawn' | 'uploaded';
          payload?: string;
        };
      },
    ) =>
      request<DBFieldFix>(`/api/field-fixes/${id}/cs-approve`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    csReturn: (id: string, payload: { remarks: string }) =>
      request<DBFieldFix>(`/api/field-fixes/${id}/cs-return`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    cshqReturnToQmCreator: (id: string, payload: { remarks: string }) =>
      request<DBFieldFix>(`/api/field-fixes/${id}/cshq-return-to-qm-creator`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    listDocuments: (id: string, opts?: {
      regionId?: string | null;
      rc_region_id?: string | null;
      portal_role?: string | null;
    }) => {
      const params = new URLSearchParams();
      if (opts?.regionId) params.set('region_id', String(opts.regionId));
      if (opts?.rc_region_id) params.set('rc_region_id', String(opts.rc_region_id));
      if (opts?.portal_role) params.set('portal_role', String(opts.portal_role));
      const q = params.toString();
      return request<FieldFixDocument[]>(
        `/api/field-fixes/${id}/documents${q ? `?${q}` : ''}`,
      );
    },

    /** Resolve the list of generatable scopes (QM WSC buckets + CS regions) for a field fix. */
    getDocumentScopes: (id: string) =>
      request<DocumentScopesResponse>(`/api/field-fixes/${id}/documents/scopes`),

    /** Trigger generation/regeneration of one or more document types for a scope. */
    generateDocuments: (id: string, payload: GenerateDocumentsRequest) =>
      request<GenerateDocumentsResponse>(`/api/field-fixes/${id}/documents/generate`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    /** Return the audit history for a single document row. */
    getDocumentHistory: (id: string, docId: string) =>
      request<DocumentHistoryEntry[]>(`/api/field-fixes/${id}/documents/by-id/${docId}/history`),

    /** Inline preview URL (token in localStorage). Returns a usable href for iframe / object tags. */
    getDocumentPreviewUrl: (id: string, docId: string): string => {
      const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
      const base = `${API_URL}/api/field-fixes/${id}/documents/by-id/${docId}/preview`;
      // Token cannot be put in the Authorization header for an iframe — pass via query.
      // Backend should accept the bearer token via header for fetch but iframes load directly,
      // so we expose a short-lived presigned URL pattern in a future iteration. For now we
      // rely on a same-origin reverse proxy that already has cookies set, or open in a tab.
      return token ? `${base}` : base;
    },

    /** Per-FF signature listing (which slots are signed, by whom). */
    listFieldFixSignatures: (id: string) =>
      request<FieldFixSignatureEntry[]>(`/api/field-fixes/${id}/signatures`),

    uploadTechnicalDocuments: (
      fieldFixId: string,
      files: { qm?: File | null; region?: File | null }
    ) => {
      const form = new FormData();
      if (files.qm) form.append('qm_document', files.qm);
      if (files.region) form.append('region_document', files.region);
      if (!files.qm && !files.region) {
        return Promise.resolve({ documents: [] as unknown[] });
      }
      return requestFormData<{ documents: unknown[] }>(`/api/field-fixes/${fieldFixId}/documents/upload`, form);
    },

    /**
     * Append-only multi-file upload for "additional" documents.
     * - kind === 'qm_additional'      → no regionId; QM stage cascade
     * - kind === 'region_additional'  → regionId required; per-region CS uploads
     */
    uploadAdditionalDocuments: (
      fieldFixId: string,
      files: File[],
      opts: { kind: 'qm_additional' | 'region_additional'; regionId?: string | null },
    ) => {
      const list = (Array.isArray(files) ? files : []).filter(Boolean);
      if (list.length === 0) {
        return Promise.resolve({ documents: [] as FieldFixDocument[] });
      }
      const form = new FormData();
      for (const f of list) form.append('documents', f);
      form.append('kind', opts.kind);
      if (opts.kind === 'region_additional' && opts.regionId) {
        form.append('region_id', String(opts.regionId));
      }
      return requestFormData<{ documents: FieldFixDocument[] }>(
        `/api/field-fixes/${fieldFixId}/documents/additional`,
        form,
      );
    },

    /** RO dealer documents cascaded to GD after release (`other` rows). */
    uploadGdDealerDocuments: (fieldFixId: string, files: File[]) => {
      const list = (Array.isArray(files) ? files : []).filter(Boolean);
      if (list.length === 0) {
        return Promise.resolve({ documents: [] as FieldFixDocument[] });
      }
      const form = new FormData();
      for (const f of list) form.append('documents', f);
      return requestFormData<{ documents: FieldFixDocument[] }>(
        `/api/field-fixes/${fieldFixId}/documents/gd-dealer`,
        form,
      );
    },

    deleteDocument: (fieldFixId: string, docId: string) =>
      request<{ ok: true; id: string }>(`/api/field-fixes/${fieldFixId}/documents/${docId}`, {
        method: 'DELETE',
      }),

    /**
     * Authenticated download of an "additional" document by its row ID.
     * Used for QM additional + per-region additional uploads (the type-based
     * downloadDocumentToFile only handles cover_letter / work_order / vin_list).
     */
    downloadAdditionalDocumentToFile: async (
      fieldFixId: string,
      docId: string,
      fallbackName?: string,
      opts?: { rc_region_id?: string | null; portal_role?: string | null },
    ): Promise<{ filename: string }> => {
      const params = new URLSearchParams();
      if (opts?.rc_region_id) params.set('rc_region_id', String(opts.rc_region_id));
      if (opts?.portal_role) params.set('portal_role', String(opts.portal_role));
      const q = params.toString();
      const fallback = fallbackName && fallbackName.trim() !== ''
        ? fallbackName
        : `document_${docId.slice(0, 8)}`;
      const { blob, filename } = await fetchBlobWithFilenameGet(
        `/api/field-fixes/${fieldFixId}/documents/by-id/${docId}/download${q ? `?${q}` : ''}`,
        fallback,
      );
      triggerBlobDownload(blob, filename);
      return { filename };
    },

    patchVinValidation: (
      id: string,
      payload: { vin_validation_state?: unknown; vinValidationState?: unknown },
    ) =>
      request<DBFieldFix>(`/api/field-fixes/${id}/vin-validation`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),

    uploadVinFileForStep: (fieldFixId: string, stepNumber: number, file: File) => {
      const form = new FormData();
      form.append('file', file);
      form.append('step_number', String(stepNumber));
      return requestFormData<{ document: { id: string; document_type: string; file_name: string; file_size: number; mime_type: string | null } }>(
        `/api/field-fixes/${fieldFixId}/vins/upload`,
        form,
      );
    },

    downloadVinUploadBlob: (fieldFixId: string, stepNumber: number) =>
      fetchBlobGet(`/api/field-fixes/${fieldFixId}/vin-uploads/${stepNumber}/download`, { showGlobalLoader: false }),

    downloadValidatedVinsExportBlob: (
      fieldFixId: string,
      opts?: { rc_region_id?: string | null; gd_country?: string | null },
    ) => {
      const params = new URLSearchParams();
      if (opts?.rc_region_id) params.set('rc_region_id', String(opts.rc_region_id));
      if (opts?.gd_country) params.set('gd_country', String(opts.gd_country));
      const q = params.toString();
      return fetchBlobGet(`/api/field-fixes/${fieldFixId}/vins/export${q ? `?${q}` : ''}`, { showGlobalLoader: false });
    },

    downloadValidatedVinsExportToFile: async (
      fieldFixId: string,
      fallbackFileName: string,
      opts?: { rc_region_id?: string | null; gd_country?: string | null },
    ) => {
      const params = new URLSearchParams();
      if (opts?.rc_region_id) params.set('rc_region_id', String(opts.rc_region_id));
      if (opts?.gd_country) params.set('gd_country', String(opts.gd_country));
      const q = params.toString();
      const blob = await fetchBlobGet(
        `/api/field-fixes/${fieldFixId}/vins/export${q ? `?${q}` : ''}`,
        { showGlobalLoader: false },
      );
      triggerBlobDownload(blob, fallbackFileName);
    },

    /**
     * Authenticated download for QM-generated cover letter / work order / VIN list.
     * Use this from any UI that previously did `window.location.href = …/documents/:type/download`,
     * since top-level navigation can't carry the JWT and the route is auth-gated.
     */
    downloadDocumentToFile: async (
      fieldFixId: string,
      type: 'cover_letter' | 'work_order' | 'vin_list',
      opts?: {
        regionId?: string | null;
        roRegionId?: string | null;
        gdCountry?: string | null;
        portalRole?: 'ro' | 'gd' | null;
        /** Render live from the active template + current data (matches the in-flight preview). */
        previewDraft?: boolean;
        /** CS cover letter document preferences (only used with previewDraft live render). */
        includeVinList?: boolean;
        includeMarketName?: boolean;
      },
    ): Promise<{ filename: string }> => {
      const params = new URLSearchParams();
      if (opts?.regionId) params.set('region_id', String(opts.regionId));
      if (opts?.roRegionId) params.set('rc_region_id', String(opts.roRegionId));
      if (opts?.gdCountry) params.set('gd_country', String(opts.gdCountry));
      if (opts?.portalRole) params.set('portal_role', String(opts.portalRole));
      if (opts?.previewDraft) params.set('preview', 'draft');
      if (opts?.includeVinList) params.set('include_vin_list', 'true');
      if (opts?.includeMarketName) params.set('include_market_name', 'true');
      const q = params.toString();
      const ext = type === 'cover_letter' ? 'docx' : 'xlsx';
      const fallback = `${type}_${fieldFixId.slice(0, 8)}.${ext}`;
      const { blob, filename } = await fetchBlobWithFilenameGet(
        `/api/field-fixes/${fieldFixId}/documents/${type}/download${q ? `?${q}` : ''}`,
        fallback,
      );
      triggerBlobDownload(blob, filename);
      return { filename };
    },

    /** QM / regional uploads stored in blob storage (qm_document | region_document). */
    downloadStoredDocumentToFile: async (
      fieldFixId: string,
      type: 'qm_document' | 'region_document',
      fallbackName?: string,
    ): Promise<{ filename: string }> => {
      const fallback =
        fallbackName && fallbackName.trim() !== '' ? fallbackName.trim() : 'document';
      const { blob, filename } = await fetchBlobWithFilenameGet(
        `/api/field-fixes/${fieldFixId}/documents/${type}/download`,
        fallback,
      );
      triggerBlobDownload(blob, filename);
      return { filename };
    },

    /** Triggers server-side generate + persist for cover letter, work order, and VIN list (scoped to region). */
    generateRegionalDocuments: async (
      fieldFixId: string,
      regionId: string,
      opts?: { includeVinList?: boolean; includeMarketName?: boolean },
    ) =>
      request<GenerateDocumentsResponse>(`/api/field-fixes/${fieldFixId}/documents/generate`, {
        method: 'POST',
        body: JSON.stringify({
          scope: 'CS',
          region_id: regionId,
          types: ['cover_letter', 'work_order', 'vin_list'],
          regenerate: true,
          include_vin_list: opts?.includeVinList === true,
          include_market_name: opts?.includeMarketName === true,
        }),
      }),

    getCampaignNotifications: (fieldFixId: string, scope?: FieldFixScopeQuery) => {
      const q = buildFieldFixScopeQueryString(scope);
      return request<CampaignNotification[]>(
        `/api/field-fixes/${fieldFixId}/campaign-notifications${q ? `?${q}` : ''}`,
      );
    },

    getFieldFixCampaignNotificationRegions: (fieldFixId: string, scope?: FieldFixScopeQuery) => {
      const q = buildFieldFixScopeQueryString(scope);
      return request<{ id: number; regioncenter_code?: string; regioncenter_name: string }[]>(
        `/api/field-fixes/${fieldFixId}/campaign-notifications/available-regions${q ? `?${q}` : ''}`,
      );
    },

    getFieldFixCampaignNotificationCountries: (
      fieldFixId: string,
      notificationId: number,
      opts?: { region?: string; scope?: FieldFixScopeQuery },
    ) => {
      const params = new URLSearchParams();
      if (opts?.region) params.set('region', opts.region);
      if (opts?.scope?.rc_region_id) params.set('rc_region_id', String(opts.scope.rc_region_id));
      if (opts?.scope?.gd_country) params.set('gd_country', String(opts.scope.gd_country));
      if (opts?.scope?.portal_role) params.set('portal_role', String(opts.scope.portal_role));
      const q = params.toString() ? `?${params.toString()}` : '';
      return request<
        { id: number; country_code?: string; country_name: string; already_released?: boolean }[]
      >(`/api/field-fixes/${fieldFixId}/campaign-notifications/${notificationId}/available-countries${q}`);
    },

    createCampaignNotification: (fieldFixId: string, formData: FormData, scope?: FieldFixScopeQuery) => {
      const token = localStorage.getItem('token');
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const q = buildFieldFixScopeQueryString(scope);
      return fetch(`${API_URL}/api/field-fixes/${fieldFixId}/campaign-notifications${q ? `?${q}` : ''}`, {
        method: 'POST',
        headers,
        body: formData,
      }).then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => ({ error: 'Request failed' }));
          throw new Error(err.error || 'Failed to create notification');
        }
        return res.json() as Promise<CampaignNotification>;
      });
    },

    translateCampaignNotificationContent: (
      fieldFixId: string,
      body: { html: string; from?: string; targets: string[] },
      scope?: FieldFixScopeQuery,
    ) => {
      const q = buildFieldFixScopeQueryString(scope);
      return request<{ translations: Record<string, string> }>(
        `/api/field-fixes/${fieldFixId}/campaign-notifications/translate-content${q ? `?${q}` : ''}`,
        { method: 'POST', body: JSON.stringify(body) },
      );
    },
  },

  dashboard: {
    getStats: (roRegionId?: string) =>
      request<DashboardStats>(
        roRegionId ? `/api/dashboard/stats?rc_region_id=${encodeURIComponent(roRegionId)}` : '/api/dashboard/stats',
        undefined,
        { showGlobalLoader: false }
      ),
    getRecentActivity: (limit?: number) =>
      request<DashboardActivityEntry[]>(
        `/api/dashboard/recent-activity${limit != null ? `?limit=${limit}` : ''}`,
        undefined,
        { showGlobalLoader: false }
      ),
    getRecentRemarks: (limit?: number) =>
      request<DashboardRemarkEntry[]>(
        `/api/dashboard/recent-remarks${limit != null ? `?limit=${limit}` : ''}`,
        undefined,
        { showGlobalLoader: false }
      ),
    getVinTrend: (months?: number) =>
      request<DashboardVinTrendEntry[]>(
        `/api/dashboard/vin-trend${months != null ? `?months=${months}` : ''}`,
        undefined,
        { showGlobalLoader: false }
      ),
    getCampaignProgress: () =>
      request<DashboardCampaignEntry[]>('/api/dashboard/campaign-progress', undefined, { showGlobalLoader: false }),
    getBudgetOverview: (params?: {
      roRegionId?: string;
      page?: number;
      pageSize?: number;
      /** When set, returns up to `limit` rows from page 1 (used for CSV export). */
      limit?: number;
    }) => {
      const search = new URLSearchParams();
      if (params?.roRegionId) search.set('rc_region_id', params.roRegionId);
      if (params?.page != null) search.set('page', String(params.page));
      if (params?.pageSize != null) search.set('page_size', String(params.pageSize));
      if (params?.limit != null) search.set('limit', String(params.limit));
      const qs = search.toString();
      return request<BudgetOverviewPagedResponse>(
        `/api/dashboard/budget-overview${qs ? `?${qs}` : ''}`,
        undefined,
        { showGlobalLoader: false },
      );
    },
    getPartsOverview: (params?: {
      roRegionId?: string;
      page?: number;
      pageSize?: number;
      /** When set, returns up to `limit` rows from page 1 (used for CSV export). */
      limit?: number;
      /** Dashboard filter query params (`q`, `status`, `campaign_type`, etc.). */
      filters?: Record<string, string | number | undefined>;
      /** When false, skips grand-total aggregation (faster pagination). */
      includeTotals?: boolean;
    }) => {
      const search = new URLSearchParams();
      if (params?.roRegionId) search.set('rc_region_id', params.roRegionId);
      if (params?.page != null) search.set('page', String(params.page));
      if (params?.pageSize != null) search.set('page_size', String(params.pageSize));
      if (params?.limit != null) search.set('limit', String(params.limit));
      if (params?.includeTotals === false) search.set('include_totals', 'false');
      if (params?.filters) {
        for (const [key, value] of Object.entries(params.filters)) {
          if (value !== undefined && value !== null && value !== '') {
            search.set(key, String(value));
          }
        }
      }
      const qs = search.toString();
      return request<PartsOverviewPagedResponse>(
        `/api/dashboard/parts-overview${qs ? `?${qs}` : ''}`,
        undefined,
        { showGlobalLoader: false }
      );
    },
    getPartsOverviewTotals: (params?: {
      roRegionId?: string;
      filters?: Record<string, string | number | undefined>;
    }) => {
      const search = new URLSearchParams();
      if (params?.roRegionId) search.set('rc_region_id', params.roRegionId);
      if (params?.filters) {
        for (const [key, value] of Object.entries(params.filters)) {
          if (value !== undefined && value !== null && value !== '') {
            search.set(key, String(value));
          }
        }
      }
      const qs = search.toString();
      return request<PartsOverviewTotals>(
        `/api/dashboard/parts-overview/totals${qs ? `?${qs}` : ''}`,
        undefined,
        { showGlobalLoader: false }
      );
    },
    getD2sKpiIngestStatus: () =>
      request<D2sKpiIngestStatus>(
        '/api/dashboard/d2s-kpi/status',
        undefined,
        { showGlobalLoader: false }
      ),
    ingestD2sKpiBlob: (options?: { force?: boolean }) =>
      request<D2sKpiIngestResult>('/api/dashboard/d2s-kpi/ingest', {
        method: 'POST',
        body: JSON.stringify(options ?? {}),
      }),
    getPreparationStatus: (params?: { months?: number; roRegionId?: string }) => {
      const search = new URLSearchParams();
      if (params?.months) search.set('months', String(params.months));
      if (params?.roRegionId) search.set('rc_region_id', params.roRegionId);
      const qs = search.toString();
      return request<PreparationStatusResponse>(
        `/api/dashboard/preparation-status${qs ? `?${qs}` : ''}`,
        undefined,
        { showGlobalLoader: false }
      );
    },
  },

  vins: {
    validate: (vins: string[]) =>
      request<VinValidationResponse>('/api/vins/validate', {
        method: 'POST',
        body: JSON.stringify({ vins }),
      }),
  },

  parts: {
    getByFieldFix: (fieldFixId: string) =>
      request<FieldFixPart[]>(`/api/parts/field-fix/${fieldFixId}`),

    create: (data: Partial<FieldFixPart>) =>
      request<FieldFixPart>('/api/parts', {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    createBulk: (fieldFixId: string, parts: Partial<FieldFixPart>[]) =>
      request<FieldFixPart[]>('/api/parts/bulk', {
        method: 'POST',
        body: JSON.stringify({ field_fix_id: fieldFixId, parts }),
      }),

    replaceForFieldFix: (fieldFixId: string, parts: Partial<FieldFixPart>[]) =>
      request<FieldFixPart[]>(`/api/parts/field-fix/${fieldFixId}`, {
        method: 'PUT',
        body: JSON.stringify({ parts }),
      }),

    update: (id: string, data: Partial<FieldFixPart>) =>
      request<FieldFixPart>(`/api/parts/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),

    delete: (id: string) =>
      request<{ message: string }>(`/api/parts/${id}`, {
        method: 'DELETE',
      }),
  },

  master: {
    getRegions: () => request<Region[]>('/api/master/regions', undefined, { showGlobalLoader: false }),

    getWscMarketBuckets: () =>
      request<WscMarketBucket[]>('/api/master/wsc-market-buckets', undefined, { showGlobalLoader: false }),

    getCountries: (regionId?: string) =>
      request<Country[]>(`/api/master/countries${regionId ? `?region_id=${regionId}` : ''}`, undefined, { showGlobalLoader: false }),

    getVehicleModels: (category?: string) =>
      request<VehicleModel[]>(`/api/master/vehicle-models${category ? `?category=${category}` : ''}`, undefined, { showGlobalLoader: false }),

    getAggregates: () => request<Aggregate[]>('/api/master/aggregates', undefined, { showGlobalLoader: false }),

    getSubAggregates: (aggregateId?: string) =>
      request<SubAggregate[]>(`/api/master/sub-aggregates${aggregateId ? `?aggregate_id=${aggregateId}` : ''}`, undefined, { showGlobalLoader: false }),

    generateWscCode: (regionId: string, countryId?: string) =>
      request<{ wsc_code: string }>('/api/master/generate-wsc-code', {
        method: 'POST',
        body: JSON.stringify(countryId ? { country_id: countryId } : { region_id: regionId }),
      }),

    generateKitPartNumber: (vehicleModelId: string) =>
      request<{ kit_part_number: string }>('/api/master/generate-kit-part-number', {
        method: 'POST',
        body: JSON.stringify({ vehicle_model_id: vehicleModelId }),
      }),
  },


  masterCft: {
    getList: () =>
      request<Array<{ cft_number: string; wsc_code: string; kit_part_number: string; campaign_type: "Service" | "Recall" | "FBR" }>>('/api/master-cft/list', undefined, { showGlobalLoader: false }),

    getAll: () =>
      request<Array<any>>('/api/master-cft/all'),

    getByCftNumber: (cftNumber: string) =>
      request<any>(`/api/master-cft/${encodeURIComponent(cftNumber)}`),

    save: (data: any) =>
      request<any>('/api/master-cft', {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    getRegionsFromCountries: (countryIds: string[]) =>
      request<{ region_ids: string[]; regions: Array<{ id: string; code: string; name: string }> }>('/api/master-cft/get-regions-from-countries', {
        method: 'POST',
        body: JSON.stringify({ country_ids: countryIds }),
      }),

    getSegmentCode: (countryCount: number) =>
      request<{ segment_code: string }>('/api/master-cft/get-segment-code', {
        method: 'POST',
        body: JSON.stringify({ country_count: countryCount }),
      }),

    generateWscCodes: (
      params: {
        countryIds?: string[];
        wscMarketBucketIds?: string[];
        /** BRD bucket codes C10–C14, C00 (storage); API returns WSC with SC/FC/RC per campaign_type */
        wscBucketCodes?: string[];
      },
      /** Always serialized; `undefined` would be dropped by JSON.stringify and skip SC/FC/RC mapping on the server. */
      campaignType?: string
    ) =>
      request<{
        wsc_codes: Array<{
          region_id: string;
          region_code: string;
          region_name: string;
          wsc_code: string;
          wsc_bucket_code?: string;
          wsc_market_bucket_id?: string;
        }>;
      }>('/api/master-cft/generate-wsc-codes', {
        method: 'POST',
        body: JSON.stringify({
          country_ids: params.countryIds ?? [],
          wsc_market_bucket_ids: params.wscMarketBucketIds ?? [],
          wsc_bucket_codes: params.wscBucketCodes ?? [],
          campaign_type: campaignType ?? 'Service',
        }),
      }),

    generateKitPartNumber: (vehicleModelId: string, partIndex?: number) =>
      request<{ kit_part_number: string }>('/api/master-cft/generate-kit-part-number', {
        method: 'POST',
        body: JSON.stringify({ vehicle_model_id: vehicleModelId, part_index: partIndex }),
      }),

    generateAccountingOrder: (segmentCode: string, cftNumber: string) =>
      request<{ accounting_order: string }>('/api/master-cft/generate-accounting-order', {
        method: 'POST',
        body: JSON.stringify({ segment_code: segmentCode, cft_number: cftNumber }),
      }),

    retryD2sSync: (cftNumber: string) =>
      request<{ success: boolean; d2s_sync_status: string; d2s_reference?: string; error?: string }>(`/api/master-cft/${cftNumber}/retry-d2s`, {
        method: 'POST',
      }),

    getMaterialDescriptions: () =>
      request<Array<{ id: string; description_en: string; description_ja: string; hinmoku_code: string }>>('/api/master-cft/material-descriptions'),

    getMaterialDescriptionById: (id: string) =>
      request<{ id: string; description_en: string; description_ja: string; hinmoku_code: string }>(`/api/master-cft/material-descriptions/${id}`),

    getSeihinCode: (vehicleModelId: string) =>
      request<{ seihin_code: string | null }>('/api/master-cft/get-seihin-code', {
        method: 'POST',
        body: JSON.stringify({ vehicle_model_id: vehicleModelId }),
      }),

    getHanbaiCode: (vehicleModelId: string) =>
      request<{ hanbai_code: string | null }>('/api/master-cft/get-hanbai-code', {
        method: 'POST',
        body: JSON.stringify({ vehicle_model_id: vehicleModelId }),
      }),

    calculateCountryOfOrigin: (countryIds: string[]) =>
      request<{ country_of_origin: string }>('/api/master-cft/calculate-country-of-origin', {
        method: 'POST',
        body: JSON.stringify({ country_ids: countryIds }),
      }),

    getD2sPreview: (cftNumber: string) =>
      request<{
        cft_number: string;
        bom_data: Array<{
          kit_header_part_no: string;
          plant: string;
          valid_from: string;
          child_part_number: string;
          child_part_quantity: number;
          bom_usage: string;
          psa: string;
        }>;
        material_master_data: Array<{
          material_number: string;
          dist_channel: string;
          material_description_en: string;
          material_description_ja: string;
          country_of_origin: string;
          seihin_code: string;
          hanbai_code: string;
          hinmoku_code: string;
          yuken_code: string;
        }>;
      }>(`/api/master-cft/${cftNumber}/d2s-preview`, {
        method: 'POST',
      }),

    syncToD2s: (cftNumber: string) =>
      request<{
        success: boolean;
        d2s_reference: string;
        synced_at: string;
        records_synced: {
          bom: number;
          material_master: number;
        };
      }>(`/api/master-cft/${cftNumber}/sync-to-d2s`, {
        method: 'POST',
      }),
  },

  notifications: {
    getAll: (config: RequestConfig = {}) =>
      request<Notification[]>('/api/notifications', undefined, {
        showGlobalLoader: false,
        ...config,
      }),

    markAsRead: (id: number, config: RequestConfig = {}) =>
      request<void>(`/api/notifications/${id}/read`, {
        method: 'PUT',
      }, { showGlobalLoader: false, ...config }),

    markAllAsRead: (config: RequestConfig = {}) =>
      request<void>('/api/notifications/mark-all-read', {
        method: 'PUT',
      }, { showGlobalLoader: false, ...config }),

    create: (data: {
      user_id: number;
      field_fix_id?: string;
      type: string;
      title: string;
      message: string;
      link?: string;
      priority?: string | null;
      metadata?: unknown;
    }) =>
      request<Notification>('/api/notifications', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  },

  users: {
    getActiveProfile: () => request<UserProfile>('/api/users/active'),
    updateActiveProfile: (data: Partial<UserProfile>) =>
      request<UserProfile>('/api/users/active', {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
  },

  campaignNotifications: {
    create: (formData: FormData) => {
      const token = localStorage.getItem('token');
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      return fetch(`${API_URL}/api/campaign-notifications`, {
        method: 'POST',
        headers,
        body: formData,
      }).then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => ({ error: 'Request failed' }));
          throw new Error(err.error || 'Failed to create notification');
        }
        return res.json() as Promise<CampaignNotification>;
      });
    },

    getAll: () => request<CampaignNotification[]>('/api/campaign-notifications'),

    getById: (id: number, opts?: { gdCountry?: string }) => {
      const q =
        opts?.gdCountry != null && opts.gdCountry !== ''
          ? `?gd_country=${encodeURIComponent(opts.gdCountry)}`
          : '';
      return request<CampaignNotificationDetail>(`/api/campaign-notifications/${id}${q}`);
    },

    getUserNotifications: (
      filters?: { roRegionId?: string; gdCountry?: string },
      config: RequestConfig = {}
    ) => {
      const params: string[] = [];
      if (filters?.roRegionId) {
        params.push(`rc_region_id=${encodeURIComponent(filters.roRegionId)}`);
      }
      if (filters?.gdCountry) {
        params.push(`gd_country=${encodeURIComponent(filters.gdCountry)}`);
      }
      const query = params.length ? `?${params.join('&')}` : '';
      return request<UserCampaignNotification[]>(
        `/api/campaign-notifications/user${query}`,
        undefined,
        config
      );
    },

    getByPendingWith: (level: string) =>
      request<CampaignNotification[]>(`/api/campaign-notifications/pending/${level}`),

    getAvailableRegions: () =>
      request<{ id: number; regioncenter_code: string; regioncenter_name: string }[]>(
        '/api/campaign-notifications/available-regions'
      ),

    getAllCountries: () =>
      request<{ id: number; country_code: string; country_name: string }[]>(
        '/api/campaign-notifications/available-countries'
      ),

    getAvailableCountries: (id: number, opts?: { region?: string }) => {
      const q =
        opts?.region != null && opts.region !== ''
          ? `?region=${encodeURIComponent(opts.region)}`
          : '';
      return request<
        { id: number; country_code: string; country_name: string; already_released?: boolean }[]
      >(`/api/campaign-notifications/${id}/available-countries${q}`);
    },

    releaseToCS: (id: number) =>
      request<{ notification: CampaignNotification; targetCount: number }>(
        `/api/campaign-notifications/${id}/release-to-cs`,
        { method: 'POST' }
      ),

    releaseToRO: (id: number, regions: string[]) =>
      request<{ notification: CampaignNotification; targetCount: number }>(
        `/api/campaign-notifications/${id}/release-to-rc`,
        { method: 'POST', body: JSON.stringify({ regions }) }
      ),

    releaseToGD: (
      id: number,
      countries: string[],
      opts?: { external_emails?: string[]; region?: string | null }
    ) =>
      request<{ notification: CampaignNotification; targetCount: number; externalEmailCount?: number }>(
        `/api/campaign-notifications/${id}/release-to-gd`,
        {
          method: 'POST',
          body: JSON.stringify({
            countries,
            ...(opts?.external_emails != null && opts.external_emails.length > 0
              ? { external_emails: opts.external_emails }
              : {}),
            ...(opts?.region != null && String(opts.region).trim() !== ''
              ? { region: String(opts.region).trim() }
              : {}),
          }),
        }
      ),

    markAsRead: (id: number) =>
      request<{ success: boolean }>(`/api/campaign-notifications/user/${id}/read`, { method: 'PUT' }),

    markAllAsRead: () =>
      request<{ success: boolean }>('/api/campaign-notifications/user/mark-all-read', { method: 'PUT' }),

    translateContent: (body: { html: string; from?: string; targets: string[] }) =>
      request<{ translations: Record<string, string> }>('/api/campaign-notifications/translate-content', {
        method: 'POST',
        body: JSON.stringify(body),
      }),

    /**
     * Authenticated campaign-notification document download (Authorization header).
     * Do not put JWT in href query strings — browsers can't attach Bearer tokens to navigation.
     */
    downloadDocumentToFile: async (
      notificationId: number,
      docId: number,
      fallbackName?: string,
    ): Promise<{ filename: string }> => {
      if (!Number.isSafeInteger(notificationId) || notificationId <= 0) {
        throw new Error('Invalid notification id');
      }
      if (!Number.isSafeInteger(docId) || docId <= 0) {
        throw new Error('Invalid document id');
      }
      const fallback =
        fallbackName && fallbackName.trim() !== '' ? fallbackName.trim() : `document_${docId}`;
      const { blob, filename } = await fetchBlobWithFilenameGet(
        `/api/campaign-notifications/${notificationId}/documents/${docId}/download`,
        fallback,
      );
      triggerBlobDownload(blob, filename);
      return { filename };
    },

    downloadVinListToFile: async (
      notificationId: number,
      fallbackName?: string,
    ): Promise<{ filename: string }> => {
      if (!Number.isSafeInteger(notificationId) || notificationId <= 0) {
        throw new Error('Invalid notification id');
      }
      const fallback =
        fallbackName && fallbackName.trim() !== '' ? fallbackName.trim() : 'vin_list.xlsx';
      const { blob, filename } = await fetchBlobWithFilenameGet(
        `/api/campaign-notifications/${notificationId}/vin-list/download`,
        fallback,
      );
      triggerBlobDownload(blob, filename);
      return { filename };
    },
  },

  search: {
    quick: (params: {
      q: string;
      scope?: SearchScope;
      rc_region_id?: string | null;
      gd_country?: string | null;
    }) => {
      const usp = new URLSearchParams();
      usp.set('q', params.q || '');
      if (params.scope) usp.set('scope', params.scope);
      if (params.rc_region_id) usp.set('rc_region_id', String(params.rc_region_id));
      if (params.gd_country) usp.set('gd_country', String(params.gd_country));
      return request<QuickSearchResponse>(
        `/api/search/quick?${usp.toString()}`,
        undefined,
        { showGlobalLoader: false }
      );
    },

    fieldFixes: (params: {
      q?: string;
      scope?: SearchScope;
      page?: number;
      pageSize?: number;
      rc_region_id?: string | null;
      gd_country?: string | null;
      status?: string;
      type?: string;
      region_id?: string;
      region_ids?: string;
      country_id?: string;
      country_ids?: string;
      vehicle_model_id?: string;
      release_date_from?: string;
      release_date_to?: string;
      end_date_from?: string;
      end_date_to?: string;
      field_fix_id?: string;
      cft_number?: string;
      wsc_code?: string;
      completion_status?: string;
    }) => {
      const usp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v != null && String(v).trim() !== '') usp.set(k, String(v));
      });
      return request<FieldFixSearchResponse>(
        `/api/search/field-fixes?${usp.toString()}`,
        undefined,
        { showGlobalLoader: false },
      );
    },

    vins: (
      params: {
        q?: string;
        page?: number;
        pageSize?: number;
        rc_region_id?: string | null;
        gd_country?: string | null;
        status?: string;
        type?: string;
        region_id?: string;
        region_ids?: string;
        country_id?: string;
        country_ids?: string;
        vehicle_model_id?: string;
        release_date_from?: string;
        release_date_to?: string;
        end_date_from?: string;
        end_date_to?: string;
        field_fix_id?: string;
        cft_number?: string;
        wsc_code?: string;
        completion_status?: string;
        completion_date_from?: string;
        completion_date_to?: string;
      },
      config: RequestConfig = {},
    ) => {
      const usp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v != null && String(v).trim() !== '') usp.set(k, String(v));
      });
      return request<VinSearchResponse>(
        `/api/search/vins?${usp.toString()}`,
        undefined,
        { showGlobalLoader: false, ...config },
      );
    },

    exportReportsFieldFixesCsv: (params: {
      columns?: string[];
      region_id?: string;
      region_ids?: string;
      country_id?: string;
      country_ids?: string;
      type?: string;
      vehicle_model_id?: string;
      field_fix_id?: string;
      cft_number?: string;
      wsc_code?: string;
      completion_status?: string;
      release_date_from?: string;
      release_date_to?: string;
    }) => {
      const usp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (k === 'columns') return;
        if (v != null && String(v).trim() !== '') usp.set(k, String(v));
      });
      if (params.columns?.length) usp.set('columns', params.columns.join(','));
      return fetchBlobGet(`/api/search/field-fixes/export?${usp.toString()}`);
    },

    exportReportsVinsCsv: (params: {
      columns?: string[];
      region_id?: string;
      region_ids?: string;
      country_id?: string;
      country_ids?: string;
      type?: string;
      vehicle_model_id?: string;
      field_fix_id?: string;
      cft_number?: string;
      wsc_code?: string;
      completion_status?: string;
      completion_date_from?: string;
      completion_date_to?: string;
    }) => {
      const usp = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (k === 'columns') return;
        if (v != null && String(v).trim() !== '') usp.set(k, String(v));
      });
      if (params.columns?.length) usp.set('columns', params.columns.join(','));
      return fetchBlobGet(`/api/search/vins/export?${usp.toString()}`);
    },

    recents: {
      list: (limit = 10) =>
        request<{ results: RecentSearchEntry[] }>(
          `/api/search/recents?limit=${limit}`,
          undefined,
          { showGlobalLoader: false }
        ),
      add: (body: {
        query: string;
        scope?: SearchScope;
        entity_type?: string | null;
        entity_id?: string | null;
      }) =>
        request<RecentSearchEntry>('/api/search/recents', {
          method: 'POST',
          body: JSON.stringify(body),
        }, { showGlobalLoader: false }),
      remove: (id: string) =>
        request<{ deleted: number }>(`/api/search/recents/${id}`, {
          method: 'DELETE',
        }, { showGlobalLoader: false }),
      clear: () =>
        request<{ deleted: number }>('/api/search/recents', {
          method: 'DELETE',
        }, { showGlobalLoader: false }),
    },
  },

  health: () => request<{ status: string; timestamp: string }>('/api/health'),

  /* ────── Document Generation Rebuild — Templates / Signatures / Recipients / WSC ────── */

  templates: {
    list: (filters?: {
      flow?: 'QM' | 'CS';
      document_type?: 'cover_letter' | 'work_order' | 'vin_list';
      region_id?: string | null;
      campaign_type?: string | null;
      active?: boolean;
    }) => {
      const p = new URLSearchParams();
      if (filters?.flow) p.set('flow', filters.flow);
      if (filters?.document_type) p.set('document_type', filters.document_type);
      if (filters?.region_id !== undefined && filters?.region_id !== null) p.set('region_id', String(filters.region_id));
      if (filters?.campaign_type !== undefined && filters?.campaign_type !== null) {
        p.set('campaign_type', String(filters.campaign_type));
      }
      if (typeof filters?.active === 'boolean') p.set('active', String(filters.active));
      const q = p.toString();
      return request<TemplateMasterRow[]>(`/api/templates${q ? `?${q}` : ''}`);
    },
    getById: (id: string) => request<TemplateMasterRow>(`/api/templates/${id}`),
    upload: async (
      file: File,
      meta: {
        template_key: string;
        flow: 'QM' | 'CS';
        document_type: 'cover_letter' | 'work_order' | 'vin_list';
        region_id?: string | null;
        campaign_type?: string | null;
        description?: string | null;
        placeholders?: string[];
      },
    ): Promise<TemplateMasterRow> => {
      const form = new FormData();
      form.append('file', file);
      form.append('template_key', meta.template_key);
      form.append('flow', meta.flow);
      form.append('document_type', meta.document_type);
      if (meta.region_id) form.append('region_id', String(meta.region_id));
      if (meta.campaign_type) form.append('campaign_type', String(meta.campaign_type));
      if (meta.description) form.append('description', meta.description);
      if (Array.isArray(meta.placeholders)) form.append('placeholders', JSON.stringify(meta.placeholders));
      return requestFormData<TemplateMasterRow>('/api/templates', form);
    },
    update: (
      id: string,
      patch: Partial<{
        description: string | null;
        campaign_type: string | null;
        placeholders: string[];
        active: boolean;
      }>,
    ) =>
      request<TemplateMasterRow>(`/api/templates/${id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      }),
    softDelete: (id: string) =>
      request<TemplateMasterRow>(`/api/templates/${id}`, { method: 'DELETE' }),
    downloadUrl: (id: string) => `${API_URL}/api/templates/${id}/download`,
  },

  signatures: {
    getMyProfile: () => request<UserSignatureProfile | null>('/api/me/signature'),
    getMyProfileImage: () =>
      request<{ data_url: string | null; mime_type?: string }>('/api/me/signature/image'),
    saveMyProfile: (payload: UserSignaturePayload) =>
      request<UserSignatureProfile>('/api/me/signature', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    deactivateMyProfile: () =>
      request<{ deactivated: boolean }>('/api/me/signature', { method: 'DELETE' }),
    listForFieldFix: (fieldFixId: string) =>
      request<FieldFixSignatureEntry[]>(`/api/field-fixes/${fieldFixId}/signatures`),
  },

  notificationRecipients: {
    list: (filters?: {
      region_id?: string | null;
      country_id?: string | null;
      category?: NotificationRecipientRow['category'];
      active?: boolean;
    }) => {
      const p = new URLSearchParams();
      if (filters?.region_id !== undefined && filters?.region_id !== null) p.set('region_id', String(filters.region_id));
      if (filters?.country_id !== undefined && filters?.country_id !== null) p.set('country_id', String(filters.country_id));
      if (filters?.category) p.set('category', filters.category);
      if (typeof filters?.active === 'boolean') p.set('active', String(filters.active));
      const q = p.toString();
      return request<NotificationRecipientRow[]>(`/api/notification-recipients${q ? `?${q}` : ''}`);
    },
    create: (payload: Omit<NotificationRecipientRow, 'id' | 'created_at' | 'updated_at' | 'region_code' | 'region_name' | 'country_code' | 'country_name'>) =>
      request<NotificationRecipientRow>('/api/notification-recipients', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    update: (id: string, patch: Partial<NotificationRecipientRow>) =>
      request<NotificationRecipientRow>(`/api/notification-recipients/${id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      }),
    remove: (id: string) =>
      request<NotificationRecipientRow>(`/api/notification-recipients/${id}`, { method: 'DELETE' }),
  },

  wscBuckets: {
    list: () => request<WscBucketRow[]>('/api/wsc-buckets'),
    listCountries: (id: string) =>
      request<Array<{ id: string; code: string; name: string; region_id: string | null; region_code: string | null; region_name: string | null }>>(
        `/api/wsc-buckets/${id}/countries`,
      ),
    update: (id: string, patch: Partial<Pick<WscBucketRow, 'name' | 'description' | 'active' | 'sort_order'>>) =>
      request<WscBucketRow>(`/api/wsc-buckets/${id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      }),
    reassignCountry: (countryId: string, wscBucketId: string | null) =>
      request<{ id: string; name: string; code: string; region_id: string | null; wsc_market_bucket_id: string | null }>(
        `/api/wsc-buckets/countries/${countryId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ wsc_bucket_id: wscBucketId }),
        },
      ),
  },
};

export type SearchScope = 'all' | 'title' | 'part_number' | 'vin' | 'accounting_order' | 'wsc';

export interface QuickSearchResult {
  fieldFixId: string;
  ffCode: string | null;
  title: string | null;
  campaignType: string | null;
  status: string | null;
  wscCodes: string[];
  match: { field: string };
}

export interface QuickSearchResponse {
  query: string;
  scope: SearchScope;
  totalByScope: Partial<Record<Exclude<SearchScope, 'all'>, number>>;
  results: QuickSearchResult[];
}

export interface FieldFixSearchRow {
  id: string;
  wsc_code: string | null;
  name: string | null;
  campaign_type: string | null;
  status: string | null;
  qm_release_date: string | null;
  target_end_date: string | null;
  mftbc_accounting_order: string | null;
  cft_number?: string | null;
  ff_qm_code_number?: string | null;
  region_id?: string | null;
  country_id?: string | null;
  vehicle_model_id?: string | null;
  total_vins?: number | null;
  completed_vins?: number | null;
  region_name: string | null;
  country_name: string | null;
  vehicle_model_name: string | null;
  wsc_codes: string[] | null;
  vins: string[] | null;
  part_numbers: string[] | null;
  vin_countries?: string[] | null;
  vin_regions?: string[] | null;
}

export interface FieldFixSearchResponse {
  query: string;
  scope: SearchScope;
  page: number;
  pageSize: number;
  total: number;
  results: FieldFixSearchRow[];
}

export interface VinSearchRow {
  id: string;
  vin: string;
  field_fix_id: string;
  field_fix_name: string | null;
  campaign_type: string | null;
  target_end_date: string | null;
  cft_number?: string | null;
  region_id?: string | null;
  country_id?: string | null;
  vehicle_model_id?: string | null;
  wsc_code: string | null;
  region_name: string | null;
  country_name: string | null;
  status: string | null;
  completion_date: string | null;
}

export interface VinSearchResponse {
  query: string;
  page: number;
  pageSize: number;
  total: number;
  results: VinSearchRow[];
}

export interface RecentSearchEntry {
  id: string;
  query: string;
  scope: SearchScope;
  entity_type: string | null;
  entity_id: string | null;
  searched_at: string;
}

export interface UserProfile {
  id: string;
  email: string;
  display_name: string;
  first_name: string;
  last_name: string;
  phone_number: string;
  job_title: string;
  department: string;
  profile_picture_url: string | null;
  role_id: string;
  role_name: string;
  is_active: boolean;
  language?: string;
  country?: string[];
  regions?: string[];
  /** Legacy single-region field on the `users` row (older accounts). */
  region?: string | null;
  sso_id?: string | null;
  address?: string | null;
}

export interface CampaignNotification {
  notification_id: number;
  notification_type: string;
  cft_number: string;
  cft_team: string;
  title: string;
  failure_description: string;
  content_locales?: Record<string, string>;
  region?: string;
  countries?: string[];
  priority: 'low' | 'medium' | 'high';
  release_date: string;
  expiry_date: string | null;
  vin_count: number;
  /** Stored blob key for original VIN list Excel (when uploaded). */
  vin_list_file_path?: string | null;
  vin_list_file_name?: string | null;
  status:
    | 'draft'
    | 'released_to_cs'
    | 'released_to_rc'
    | 'partially_released_to_gd'
    | 'released_to_gd'
    | 'completed';
  pending_with: 'QM' | 'CS' | 'RC' | 'GD' | 'COMPLETED';
  created_by: number;
  creator_name?: string;
  created_date: string;
  updated_at: string;
  /** Present when notification was created from a Field Fix. */
  field_fix_id?: string | null;
  notification_origin?: string | null;
}

export interface CampaignNotificationVin {
  vin_id: number;
  notification_id: number;
  vehicle_type: string;
  vin: string;
  engine_type: string;
  engine_no: string;
  production_date: string;
}

export interface CampaignNotificationDocument {
  document_id: number;
  notification_id: number;
  file_name: string;
  file_path: string;
  uploaded_by: number;
  uploaded_date: string;
}

export interface NotificationRelease {
  id: number;
  notification_id: number;
  released_by: number;
  released_by_name: string;
  from_role: string;
  to_role: string;
  target_regions: string[] | null;
  target_countries: string[] | null;
  release_date: string;
  remarks: string | null;
  /** Present on RO→GD releases when external recipients were included */
  external_emails?: string[] | null;
}

export interface CampaignNotificationDetail extends CampaignNotification {
  vins: CampaignNotificationVin[];
  documents: CampaignNotificationDocument[];
  releases: NotificationRelease[];
  display_content_html?: string | null;
  resolved_content_locale?: string | null;
}

export interface UserCampaignNotification {
  id: number;
  notification_id: number;
  user_id: number;
  read_status: boolean;
  received_date: string;
  read_date: string | null;
  notification_level: 'cs' | 'rc' | 'ro' | 'gd';
  title: string;
  notification_type: string;
  cft_number: string;
  cft_team?: string;
  priority: string;
  status: string;
  pending_with: string;
  release_date: string;
  created_date: string;
  failure_description: string;
  region: string;
  countries: string[];
  creator_name: string;
  display_content_html?: string | null;
  /** When set, open detail under Field Fix instead of global /notifications/:id */
  field_fix_id?: string | null;
  notification_origin?: string | null;
}

