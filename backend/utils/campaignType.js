/** Allowed values for field_fixes.campaign_type (see migration 001). */
export const FIELD_FIX_CAMPAIGN_TYPES = ['Service', 'Recall', 'Fix Before Registration'];

/**
 * Map UI / master-data aliases to the DB check-constraint value.
 * Create flow uses "FBR"; PostgreSQL expects "Fix Before Registration".
 */
export function normalizeCampaignTypeForDb(value) {
  if (value == null || value === '') return value;
  const s = String(value).trim();
  if (s === 'FBR' || s.toLowerCase() === 'fbr') return 'Fix Before Registration';
  if (FIELD_FIX_CAMPAIGN_TYPES.includes(s)) return s;
  const lower = s.toLowerCase();
  if (lower === 'service') return 'Service';
  if (lower === 'recall') return 'Recall';
  if (lower === 'fix before registration') return 'Fix Before Registration';
  return s;
}
