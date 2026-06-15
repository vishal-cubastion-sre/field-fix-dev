/**
 * Coerce Express query values to safe primitives (reject objects/arrays from ?key[sub]=…).
 */

/** @returns {string | undefined} */
export function parseOptionalQueryString(value, maxLen = 500) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

/** @returns {boolean | undefined} */
export function parseOptionalQueryBoolean(value) {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (value === 1) return true;
    if (value === 0) return false;
    return undefined;
  }
  if (typeof value !== 'string') return undefined;
  const v = value.trim().toLowerCase();
  if (v === 'true' || v === '1') return true;
  if (v === 'false' || v === '0') return false;
  return undefined;
}

/** @returns {number | undefined} */
export function parseOptionalQueryPositiveInt(value, { max } = {}) {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
    return max != null ? Math.min(value, max) : value;
  }
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!/^\d{1,9}$/.test(trimmed)) return undefined;
  const n = parseInt(trimmed, 10);
  if (!Number.isSafeInteger(n) || n < 1) return undefined;
  return max != null ? Math.min(n, max) : n;
}

/** @returns {'asc' | 'desc' | undefined} */
export function parseSortDirQuery(value) {
  const s = parseOptionalQueryString(value, 8);
  if (!s) return undefined;
  const lower = s.toLowerCase();
  if (lower === 'asc' || lower === 'desc') return lower;
  return undefined;
}

/** @returns {string | undefined} */
export function parseSortColumnQuery(value) {
  const s = parseOptionalQueryString(value, 128);
  if (!s) return undefined;
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(s)) return undefined;
  return s;
}

/** @param {readonly string[]} allowed */
export function parseAllowedSortColumn(value, allowed) {
  const s = parseSortColumnQuery(value);
  if (!s || !allowed.includes(s)) return undefined;
  return s;
}

/** @returns {string[] | undefined} */
export function parseCommaSeparatedQueryString(
  value,
  { itemMaxLen = 128, maxItems = 50 } = {}
) {
  const raw = parseOptionalQueryString(value, itemMaxLen * Math.max(maxItems, 1));
  if (!raw) return undefined;
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return undefined;
  const out = [];
  for (const p of parts.slice(0, maxItems)) {
    const item = p.slice(0, itemMaxLen);
    if (item) out.push(item);
  }
  return out.length ? out : undefined;
}

/** Master list APIs (isActive + search). */
export function parseMasterListQuery(query = {}) {
  return {
    isActive: parseOptionalQueryBoolean(query.isActive),
    search: parseOptionalQueryString(query.search, 200),
  };
}

/** User list API query params. */
export function parseUserListQuery(query = {}) {
  return {
    isActive: parseOptionalQueryBoolean(query.isActive),
    roleId: parseOptionalQueryPositiveInt(query.roleId),
    search: parseOptionalQueryString(query.search, 200),
  };
}

export const COUNTRY_RC_MAPPING_SORT_COLUMNS = [
  'regioncenter_name',
  'country_name',
  'created_at',
  'id',
];

/** Country RC mapping list API query params. */
export function parseCountryRcMappingListQuery(query = {}) {
  return {
    isActive: parseOptionalQueryBoolean(query.isActive),
    search: parseOptionalQueryString(query.search, 200),
    sortBy: parseAllowedSortColumn(query.sortBy, COUNTRY_RC_MAPPING_SORT_COLUMNS),
    sortOrder: parseSortDirQuery(query.sortOrder),
  };
}

/** Shared list/export query params for data-management table APIs. */
export function parseDataManagementRowQuery(query = {}) {
  return {
    page: parseOptionalQueryPositiveInt(query.page),
    pageSize: parseOptionalQueryPositiveInt(query.pageSize, { max: 500 }),
    sortColumn: parseSortColumnQuery(query.sortColumn),
    sortDir: parseSortDirQuery(query.sortDir),
    search: parseOptionalQueryString(query.search, 500),
  };
}
