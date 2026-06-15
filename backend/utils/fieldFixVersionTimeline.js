/**
 * Server-side mirror of frontend buildVersionTimeline — document version boundaries.
 */

const AUTO_SUBMIT_REMARK = /auto-approved upon submission/i;

function sortByActedAt(a, b) {
  return new Date(a.acted_at).getTime() - new Date(b.acted_at).getTime();
}

/**
 * @param {object} fieldFix - row with created_at, created_by (optional)
 * @param {Array<{ id: string, action: string, acted_at: string, acted_by?: string, role?: string, remarks?: string }>} history
 * @returns {Array<{ version: string, revisedBy: string, revisedDate: string, revisionRemarks: string, status: string, isOriginal?: boolean, id: string }>}
 */
export function buildVersionTimelineFromHistory(fieldFix, history) {
  const sorted = [...(Array.isArray(history) ? history : [])].sort(sortByActedAt);
  const returns = sorted.filter((h) => h.action === 'returned');
  const approvals = sorted
    .map((h, index) => ({ h, index }))
    .filter(({ h }) => h.action === 'approved');

  const usedApproval = new Set();
  const resubmitRows = [];

  for (const ret of returns) {
    const retTime = new Date(ret.acted_at).getTime();
    const pair = approvals.find(
      ({ h, index }) =>
        !usedApproval.has(index) && new Date(h.acted_at).getTime() > retTime,
    );
    if (!pair) continue;

    usedApproval.add(pair.index);
    const appr = pair.h;
    const major = resubmitRows.length + 2;
    const autoRemark = appr.remarks && AUTO_SUBMIT_REMARK.test(appr.remarks);
    let revisionRemarks = appr.remarks?.trim() || '';
    if (autoRemark || !revisionRemarks) {
      const note = ret.remarks?.trim();
      revisionRemarks = note
        ? `Re-submitted for approval after return. Return note: ${note}`
        : 'Re-submitted for approval after return.';
    }

    resubmitRows.push({
      id: `resubmit-${ret.id}-${appr.id}`,
      version: `${major}.0`,
      revisedBy: appr.acted_by || appr.role || 'Submitter',
      revisedDate: appr.acted_at,
      revisionRemarks,
      status: 're-submitted',
      isOriginal: false,
      boundaryApprovalId: appr.id,
    });
  }

  const createdDate = fieldFix?.created_at || fieldFix?.qm_release_date || '';
  const original = {
    id: 'original',
    version: '1.0',
    revisedBy: fieldFix?.created_by || 'Creator',
    revisedDate: createdDate,
    revisionRemarks: 'Field fix created.',
    status: 'created',
    isOriginal: true,
  };

  return [original, ...resubmitRows];
}

/**
 * Newest version label from timeline (e.g. "2.0"), or "1.0" when no resubmits.
 * @param {object} fieldFix
 * @param {Array} history
 */
export function latestVersionLabel(fieldFix, history) {
  const timeline = buildVersionTimelineFromHistory(fieldFix, history);
  return timeline[timeline.length - 1]?.version || '1.0';
}

/**
 * If this approval row completes a return→resubmit version boundary, return that version label.
 * @param {Array} history - full history including the new row
 * @param {string} approvalHistoryId - id of the approval just inserted
 */
export function versionLabelForApprovalBoundary(history, approvalHistoryId) {
  const sorted = [...(Array.isArray(history) ? history : [])].sort(sortByActedAt);
  const returns = sorted.filter((h) => h.action === 'returned');
  const approvals = sorted
    .map((h, index) => ({ h, index }))
    .filter(({ h }) => h.action === 'approved');

  const usedApproval = new Set();
  let major = 1;

  for (const ret of returns) {
    const retTime = new Date(ret.acted_at).getTime();
    const pair = approvals.find(
      ({ h, index }) =>
        !usedApproval.has(index) && new Date(h.acted_at).getTime() > retTime,
    );
    if (!pair) continue;
    usedApproval.add(pair.index);
    major += 1;
    if (String(pair.h.id) === String(approvalHistoryId)) {
      return `${major}.0`;
    }
  }
  return null;
}
