/*
 * wscMapper.js — convert FFP 1.0 raw WSC codes into FFP 2.0 display WSCs.
 *
 * FFP 1.0 stores WSC codes as plain Falcon C-codes ("C00996", "C10119").
 * FFP 2.0 prefixes them per campaign type:
 *
 *   - Service Campaign        → SC<digits>   (SC00996)
 *   - Recall Campaign         → RC<digits>   (RC00996)
 *   - Fix Before Registration → FC<digits>   (FC00996)
 *
 * Bare codes that are already prefixed (the rare clean SC.../RC.../FC...
 * rows) are returned unchanged.
 *
 * Also exports `pickPrimaryWsc(codes[])` which selects a deterministic
 * primary code for the field_fixes.wsc_code UNIQUE column when a fix
 * has many VINs spanning multiple WSCs.
 */

const CAMPAIGN_PREFIX = {
  Service: 'SC',
  Recall: 'RC',
  'Fix Before Registration': 'FC',
};

const RAW_PREFIX = /^([A-Za-z]{1,2})(\d+)$/;

export function toDisplayWsc(rawWsc, campaignType) {
  if (rawWsc === undefined || rawWsc === null) return null;
  const trimmed = String(rawWsc).trim().toUpperCase();
  if (!trimmed) return null;

  const match = RAW_PREFIX.exec(trimmed);
  if (!match) return trimmed;

  const [, prefix, digits] = match;

  // Already campaign-prefixed (SC/RC/FC) — leave as is.
  if (prefix === 'SC' || prefix === 'RC' || prefix === 'FC') {
    return `${prefix}${digits}`;
  }

  // Plain C-code → derive the campaign prefix.
  if (prefix === 'C') {
    const campaignPrefix = CAMPAIGN_PREFIX[campaignType];
    if (!campaignPrefix) {
      // Unknown campaign type — leave as-is so the validation report
      // can flag it for review.
      return trimmed;
    }
    return `${campaignPrefix}${digits}`;
  }

  return trimmed;
}

/**
 * Choose a single deterministic primary WSC for the
 * `field_fixes.wsc_code` UNIQUE column. We bias toward the most
 * common code; ties break alphabetically. Returns null if `codes` is
 * empty.
 */
export function pickPrimaryWsc(codes) {
  if (!Array.isArray(codes) || codes.length === 0) return null;
  const counts = new Map();
  for (const c of codes) {
    if (!c) continue;
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  if (counts.size === 0) return null;
  const sorted = [...counts.entries()].sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return a[0].localeCompare(b[0]);
  });
  return sorted[0][0];
}

export default { toDisplayWsc, pickPrimaryWsc };
