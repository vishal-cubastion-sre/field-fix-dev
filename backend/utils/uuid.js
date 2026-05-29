const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * @param {unknown} value
 * @returns {string|null} lowercase hyphenated uuid, or null if invalid
 */
export function parseUuid(value) {
  if (value == null || value === '') return null;
  const trimmed = String(value).trim();
  if (!UUID_RE.test(trimmed)) return null;
  return trimmed.toLowerCase();
}
