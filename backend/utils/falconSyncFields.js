/** Map DB falcon_sync_* columns to legacy `falcon_synced` boolean for the UI. */
export function attachFalconSyncFields(row) {
  if (!row || typeof row !== 'object') return row;
  const status = row.falcon_sync_status;
  if (status === 'success' || status === 'partial') {
    row.falcon_synced = true;
  } else if (status === 'failed') {
    row.falcon_synced = false;
  } else {
    row.falcon_synced = null;
  }
  return row;
}

export function attachFalconSyncFieldsList(rows) {
  if (!Array.isArray(rows)) return rows;
  return rows.map((r) => attachFalconSyncFields(r));
}
