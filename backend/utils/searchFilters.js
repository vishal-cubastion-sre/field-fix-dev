import { parseUuid } from './uuid.js';

const FIELD_FIX_STATUSES = new Set([
  'draft',
  'pending_qm_l4',
  'pending_cshq',
  'pending_cs_approval',
  'pending_rc',
  'pending_gd',
  'released',
  'hold',
  'archived',
  'returned',
  'returned_to_creator',
]);

const CAMPAIGN_TYPES = new Set(['Service', 'Recall', 'Fix Before Registration']);

const COMPLETION_STATUS_LABELS = new Set(['On Hold', 'Completed', 'In Progress']);

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDateOnly(value) {
  const s = String(value || '').trim();
  if (!DATE_ONLY_RE.test(s)) return null;
  const t = Date.parse(`${s}T00:00:00.000Z`);
  if (!Number.isFinite(t)) return null;
  return s;
}

function sanitizeStatusFilter(value) {
  const list = String(value)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .filter((s) => FIELD_FIX_STATUSES.has(s));
  if (list.length === 0) return null;
  return list.join(',');
}

/** @param {string} value @param {Set<string>} allowed */
function sanitizeCsvAllowlist(value, allowed) {
  const list = String(value)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((s) => allowed.has(s));
  if (list.length === 0) return null;
  return list.join(',');
}

/** Alphanumeric codes (WSC, CFT, QM labels) safe for parameterized SQL. */
function sanitizeLookupCode(value, maxLen = 64) {
  const s = String(value || '').trim();
  if (!s || s.length > maxLen) return null;
  if (!/^[A-Za-z0-9._\-]+$/.test(s)) return null;
  return s;
}

/**
 * Validate/normalize search filter params before SQL builders consume them.
 * Unknown or invalid values are dropped (same effect as omitting the filter).
 *
 * @param {Record<string, unknown>} raw
 * @returns {Record<string, string>}
 */
export function sanitizeSearchFilters(raw = {}) {
  const f = {};

  if (raw.status != null && String(raw.status).trim() !== '') {
    const status = sanitizeStatusFilter(raw.status);
    if (status) f.status = status;
  }

  if (raw.type != null && String(raw.type).trim() !== '') {
    const type = sanitizeCsvAllowlist(raw.type, CAMPAIGN_TYPES);
    if (type) f.type = type;
  }

  const regionId =
    raw.region_id != null && String(raw.region_id).trim() !== ''
      ? parseUuid(raw.region_id)
      : null;
  if (regionId) f.region_id = regionId;

  const countryId =
    raw.country_id != null && String(raw.country_id).trim() !== ''
      ? parseUuid(raw.country_id)
      : null;
  if (countryId) f.country_id = countryId;

  const vehicleModelId =
    raw.vehicle_model_id != null && String(raw.vehicle_model_id).trim() !== ''
      ? parseUuid(raw.vehicle_model_id)
      : null;
  if (vehicleModelId) f.vehicle_model_id = vehicleModelId;

  const fieldFixId =
    raw.field_fix_id != null && String(raw.field_fix_id).trim() !== ''
      ? parseUuid(raw.field_fix_id)
      : null;
  if (fieldFixId) f.field_fix_id = fieldFixId;

  const releaseFrom = raw.release_date_from ? parseDateOnly(raw.release_date_from) : null;
  if (releaseFrom) f.release_date_from = releaseFrom;

  const releaseTo = raw.release_date_to ? parseDateOnly(raw.release_date_to) : null;
  if (releaseTo) f.release_date_to = releaseTo;

  const endFrom = raw.end_date_from ? parseDateOnly(raw.end_date_from) : null;
  if (endFrom) f.end_date_from = endFrom;

  const endTo = raw.end_date_to ? parseDateOnly(raw.end_date_to) : null;
  if (endTo) f.end_date_to = endTo;

  const completionFrom = raw.completion_date_from ? parseDateOnly(raw.completion_date_from) : null;
  if (completionFrom) f.completion_date_from = completionFrom;

  const completionTo = raw.completion_date_to ? parseDateOnly(raw.completion_date_to) : null;
  if (completionTo) f.completion_date_to = completionTo;

  const cft = raw.cft_number ? sanitizeLookupCode(raw.cft_number) : null;
  if (cft) f.cft_number = cft;

  const wsc = raw.wsc_code ? sanitizeLookupCode(raw.wsc_code) : null;
  if (wsc) f.wsc_code = wsc;

  if (raw.completion_status != null && String(raw.completion_status).trim() !== '') {
    const label = String(raw.completion_status).trim();
    if (COMPLETION_STATUS_LABELS.has(label)) f.completion_status = label;
  }

  return f;
}

/** Trim and cap free-text search terms used in ILIKE clauses. */
export function sanitizeSearchText(q) {
  return String(q || '').trim().slice(0, 200);
}

/**
 * @param {unknown} raw
 * @param {string[]} allowedColumns
 * @returns {string[] | null}
 */
export function parseExportColumns(raw, allowedColumns) {
  if (raw == null || String(raw).trim() === '') return null;
  const allowed = new Set(allowedColumns);
  const cols = String(raw)
    .split(',')
    .map((c) => c.trim())
    .filter((c) => allowed.has(c));
  return cols.length > 0 ? cols : null;
}
