/**
 * Classify Falcon sync HTTP responses. 422 returns a parsed body (field fix may be saved locally).
 * @param {number} status
 * @param {unknown} data
 * @returns {{ ok: boolean, status: number, data: unknown, throwError?: boolean }}
 */
export function buildFalconSyncResult(status, data) {
  if (status === 201 || status === 200) {
    return { ok: true, status, data };
  }
  if (status === 422 && data && typeof data === 'object') {
    return { ok: false, status: 422, data };
  }
  return { ok: false, status, data, throwError: true };
}
