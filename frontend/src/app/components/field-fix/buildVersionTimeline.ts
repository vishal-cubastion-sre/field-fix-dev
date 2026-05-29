import type { ApprovalHistoryEntry } from "../../../lib/api";

export interface VersionTimelineItem {
  /** Stable key for React lists */
  id: string;
  version: string;
  revisedBy: string;
  revisedDate: string;
  revisionRemarks: string;
  status: string;
  isOriginal?: boolean;
}

interface FieldFixLike {
  version: string;
  createdAt?: string;
  qmReleaseDate?: string;
  createdBy?: string;
  status: string;
}

const AUTO_SUBMIT_REMARK = /auto-approved upon submission/i;

function sortByActedAt(a: ApprovalHistoryEntry, b: ApprovalHistoryEntry): number {
  return new Date(a.acted_at).getTime() - new Date(b.acted_at).getTime();
}

/**
 * Document-style version history for QM field fixes.
 * - Does not list individual approver steps (FA Staff, PST L4, etc.): those are not new document versions.
 * - Version 1.0 = initial creation.
 * - Each return cycle followed by a re-submission (first approval after that return) bumps major version (2.0, 3.0, …).
 * - Newest version first (for timeline UI).
 */
export function buildVersionTimeline(
  fieldFix: FieldFixLike,
  history: ApprovalHistoryEntry[],
): VersionTimelineItem[] {
  const sorted = [...history].sort(sortByActedAt);
  const returns = sorted.filter((h) => h.action === "returned");
  const approvals = sorted
    .map((h, index) => ({ h, index }))
    .filter(({ h }) => h.action === "approved");

  const usedApproval = new Set<number>();
  const resubmitRows: VersionTimelineItem[] = [];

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
    let revisionRemarks = appr.remarks?.trim() || "";
    if (autoRemark || !revisionRemarks) {
      const note = ret.remarks?.trim();
      revisionRemarks = note
        ? `Re-submitted for approval after return. Return note: ${note}`
        : "Re-submitted for approval after return.";
    }

    resubmitRows.push({
      id: `resubmit-${ret.id}-${appr.id}`,
      version: `${major}.0`,
      revisedBy: appr.acted_by || appr.role || "Submitter",
      revisedDate: appr.acted_at,
      revisionRemarks,
      status: "re-submitted",
      isOriginal: false,
    });
  }

  const createdDate =
    fieldFix.createdAt || fieldFix.qmReleaseDate || "";
  const original: VersionTimelineItem = {
    id: "original",
    version: "1.0",
    revisedBy: fieldFix.createdBy || "Creator",
    revisedDate: createdDate,
    revisionRemarks: "Field fix created.",
    status: "created",
    isOriginal: true,
  };

  const chronological = [original, ...resubmitRows];
  return chronological.reverse();
}
