/**
 * Whether a field fix row is eligible for Falcon API #2 (VIN association).
 * Requires at least one Falcon fieldFixCode and a successful or partial sync.
 */
export function isFalconSyncedForVinValidate(ff) {
  if (!ff || typeof ff !== 'object') return false;

  const code = String(ff.falcon_field_fix_code || ff.falconFieldFixCode || '').trim();
  if (!code) return false;

  const status = String(ff.falcon_sync_status || ff.falconSyncStatus || '')
    .trim()
    .toLowerCase();
  if (status === 'success' || status === 'partial') return true;

  if (ff.falcon_synced === true || ff.falconSynced === true) return true;

  return false;
}
