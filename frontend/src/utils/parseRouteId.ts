const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * @returns lowercase hyphenated UUID, or null if invalid
 */
export function parseUuid(value: string | undefined | null): string | null {
  if (value == null || value === '') return null;
  const trimmed = String(value).trim();
  if (!UUID_RE.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

/**
 * Parse a positive integer id from a route param or prop (digits only).
 * Rejects malformed values so untrusted URL segments are not used in URLs/DOM sinks.
 */
export function parsePositiveIntId(raw: string | undefined | null): number | null {
  const s = raw?.trim();
  if (!s || !/^\d{1,15}$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** CFT master record numbers (allowlisted for router search params / deep links). */
const CFT_NUMBER_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export function parseCftNumber(value: unknown): string | null {
  if (value == null || value === '') return null;
  const trimmed = String(value).trim();
  if (!CFT_NUMBER_RE.test(trimmed)) return null;
  if (/^\/\/|https?:|javascript:/i.test(trimmed)) return null;
  return trimmed;
}

/** Safe `?cft=` query for in-app navigation only. */
export function cftSearchQuery(value: unknown): string {
  const safe = parseCftNumber(value);
  return safe ? `?${new URLSearchParams({ cft: safe }).toString()}` : '';
}
