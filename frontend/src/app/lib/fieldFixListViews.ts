/** Maps list route `viewType` to API `view` query param. */
export function viewTypeToApiView(viewType: string): string {
  switch (viewType) {
    case "saved-field-fix":
      return "drafts";
    case "returned-field-fix":
      return "returned";
    case "pending-approval-field-fix":
    case "cshq-new-from-qm":
    case "ro-new-from-cshq":
    case "gd-pending":
      return "approvals";
    case "released-field-fix":
    case "cshq-released":
      return "released";
    case "ro-released":
      return "ro-released";
    case "gd-released":
      return "gd-released";
    case "hold-field-fix":
    case "on-hold-field-fix":
    case "cshq-hold":
    case "ro-hold":
    case "gd-hold":
      return "hold";
    case "archived-field-fix":
    case "cshq-archived":
    case "ro-archived":
    case "gd-archived":
      return "archived";
    case "cshq-awaiting-cs-approval":
      return "cshq-awaiting-cs-approval";
    case "cshq-in-progress":
      return "cshq-in-progress";
    case "all-field-fix":
    case "cshq-all":
    case "ro-all":
    case "gd-all":
    default:
      return "all";
  }
}

export interface FieldFixTabCounts {
  all: number;
  drafts: number;
  returned: number;
  approvals: number;
  released: number;
  ro_released: number;
  gd_released: number;
  hold: number;
  archived: number;
  cshq_awaiting_cs: number;
  cshq_in_progress: number;
  cshq_new_from_qm: number;
  gd_pending: number;
}

/** Tab badge count for the active view (undefined when not applicable). */
export function tabCountForViewType(
  tabCounts: FieldFixTabCounts | null,
  viewType: string,
): number | undefined {
  if (!tabCounts) return undefined;
  switch (viewType) {
    case "saved-field-fix":
      return tabCounts.drafts;
    case "returned-field-fix":
      return tabCounts.returned;
    case "pending-approval-field-fix":
      return tabCounts.approvals;
    case "released-field-fix":
    case "cshq-released":
      return tabCounts.released;
    case "ro-released":
      return tabCounts.ro_released;
    case "gd-released":
      return tabCounts.gd_released;
    case "hold-field-fix":
    case "on-hold-field-fix":
    case "cshq-hold":
    case "ro-hold":
    case "gd-hold":
      return tabCounts.hold;
    case "archived-field-fix":
    case "cshq-archived":
    case "ro-archived":
    case "gd-archived":
      return tabCounts.archived;
    case "cshq-awaiting-cs-approval":
      return tabCounts.cshq_awaiting_cs;
    case "cshq-in-progress":
      return tabCounts.cshq_in_progress;
    case "cshq-new-from-qm":
      return tabCounts.cshq_new_from_qm;
    case "ro-new-from-cshq":
      return tabCounts.approvals;
    case "gd-pending":
      return tabCounts.gd_pending;
    case "all-field-fix":
    case "cshq-all":
    case "ro-all":
    case "gd-all":
      return tabCounts.all;
    default:
      return undefined;
  }
}
