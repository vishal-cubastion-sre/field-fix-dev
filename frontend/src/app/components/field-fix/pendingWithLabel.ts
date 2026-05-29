/** Human label for "who has the ball" from field_fixes.status (client + server aligned). */
export function pendingWithLabelFromStatus(status: string | undefined | null, fieldFix?: any): string | null {
  if (!status) return null;

  if (status === "pending_cshq" && fieldFix?.csApproverSignedOff) {
    return "CS-HQ (Releasing regions)";
  }

  const map: Record<string, string> = {
    pending_fa_staff: "FA Staff",
    pending_pst_l4: "PST L4",
    pending_qm_l4: "QM L4",
    pending_qm_l3: "QM L3",
    pending_cshq: "CS-HQ",
    pending_cs_approval: "CS Approver",
    pending_rc: "RO",
    pending_gd: "GD",
    hold: "On hold",
  };
  return map[status] ?? null;
}

const PIPELINE_PENDING = new Set([
  "pending_fa_staff",
  "pending_pst_l4",
  "pending_qm_l4",
  "pending_qm_l3",
  "pending_cshq",
  "pending_cs_approval",
  "pending_rc",
  "pending_gd",
]);

/** True when the FF is waiting on an external approver / downstream role (not draft/released/returned). */
export function isPipelinePendingStatus(status: string | undefined | null): boolean {
  if (!status) return false;
  return PIPELINE_PENDING.has(status);
}
