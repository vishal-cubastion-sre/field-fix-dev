import type { FieldFix } from "../../App";
import type { ApprovalHistoryEntry } from "../../../lib/api";

export type PipelineMilestoneState =
  | "pending"
  | "in_progress"
  | "completed"
  | "returned"
  | "skipped";

export type PipelineMilestoneKey =
  | "fa_staff"
  | "pst_l4"
  | "qm_l4"
  | "qm_l3"
  | "cs_approver"
  | "cs_hq"
  | "ro"
  | "released";

export interface PipelineMilestone {
  key: PipelineMilestoneKey;
  /** Backend `field_fix_approval_history.step` value (data column, not display order). */
  step: number;
  /** i18n key under `fieldFix.pipeline.*`. */
  titleKey: string;
  state: PipelineMilestoneState;
  /** ISO timestamp from the matched approval history row, or null if none. */
  actedAt: string | null;
  actedBy: string | null;
}

interface MilestoneSpec {
  key: PipelineMilestoneKey;
  step: number;
  titleKey: string;
  /** Action(s) that satisfy "completed" for this step. */
  completedActions: Array<ApprovalHistoryEntry["action"]>;
}

export interface ScopedRoRelease {
  releasedToGdAt: string | null;
  releasedToGdBy?: string | null;
}

/**
 * Display order is FA Staff -> PST L4 -> QM L4 -> QM L3 -> CS-HQ release -> CS Approver -> RO release -> Released.
 *
 * Lifecycle: CS-HQ first releases regions to CS Approver, then CS Approver
 * reviews/approves, then CS-HQ releases regions to RO. So in the timeline we
 * list CS-HQ before CS Approver (CS-HQ kicks off the CS step), even though
 * the backend `step` column orders CS-HQ=5 and CS Approver=6.
 */
const MILESTONE_SPECS: MilestoneSpec[] = [
  { key: "fa_staff", step: 1, titleKey: "fieldFix.pipeline.fa_staff", completedActions: ["approved"] },
  { key: "pst_l4", step: 2, titleKey: "fieldFix.pipeline.pst_l4", completedActions: ["approved"] },
  { key: "qm_l4", step: 3, titleKey: "fieldFix.pipeline.qm_l4", completedActions: ["approved"] },
  { key: "qm_l3", step: 4, titleKey: "fieldFix.pipeline.qm_l3", completedActions: ["approved"] },
  { key: "cs_hq", step: 5, titleKey: "fieldFix.pipeline.cs_hq", completedActions: ["released"] },
  { key: "cs_approver", step: 6, titleKey: "fieldFix.pipeline.cs_approver", completedActions: ["approved"] },
  { key: "ro", step: 7, titleKey: "fieldFix.pipeline.ro", completedActions: ["released"] },
  { key: "released", step: 8, titleKey: "fieldFix.pipeline.released", completedActions: ["released"] },
];

/** Maps the field fix's current pending status to the pipeline milestone key currently in progress. */
const PENDING_STATUS_TO_KEY: Record<string, PipelineMilestoneKey> = {
  pending_fa_staff: "fa_staff",
  pending_pst_l4: "pst_l4",
  pending_qm_l4: "qm_l4",
  pending_qm_l3: "qm_l3",
  pending_cs_approval: "cs_approver",
  pending_cshq: "cs_hq",
  hold: "cs_hq",
  pending_rc: "ro",
  pending_gd: "released",
};

const KEY_DISPLAY_ORDER: PipelineMilestoneKey[] = MILESTONE_SPECS.map((s) => s.key);

function findLatestRow(
  history: ApprovalHistoryEntry[],
  step: number,
  actions: Array<ApprovalHistoryEntry["action"]>,
): ApprovalHistoryEntry | null {
  const rows = history.filter((h) => h.step === step && actions.includes(h.action));
  if (!rows.length) return null;
  return rows.reduce((a, b) =>
    new Date(a.acted_at).getTime() > new Date(b.acted_at).getTime() ? a : b,
  );
}

function findLatestReturnedRow(
  history: ApprovalHistoryEntry[],
  step: number,
): ApprovalHistoryEntry | null {
  const rows = history.filter((h) => h.step === step && h.action === "returned");
  if (!rows.length) return null;
  return rows.reduce((a, b) =>
    new Date(a.acted_at).getTime() > new Date(b.acted_at).getTime() ? a : b,
  );
}

/**
 * CS Approver may complete without a step-6 history row (e.g. per-region
 * "Release to RO" while still pending_cs_approval). Treat the step as done when
 * we have explicit approval, sign-off, RO release history, or workflow past RO.
 */
function resolveCsApproverMilestone(
  history: ApprovalHistoryEntry[],
  fieldFix: Pick<FieldFix, "status" | "csApproverSignedOff">,
): { completed: boolean; actedAt: string | null; actedBy: string | null } {
  const approved = findLatestRow(history, 6, ["approved"]);
  if (approved) {
    return { completed: true, actedAt: approved.acted_at, actedBy: approved.acted_by };
  }
  if (fieldFix.csApproverSignedOff === true) {
    return { completed: true, actedAt: null, actedBy: null };
  }
  const roReleased = findLatestRow(history, 7, ["released"]);
  if (roReleased) {
    return {
      completed: true,
      actedAt: roReleased.acted_at,
      actedBy: roReleased.acted_by,
    };
  }
  const pendingKey = PENDING_STATUS_TO_KEY[fieldFix.status] ?? null;
  const pendingDisplayIndex = pendingKey ? KEY_DISPLAY_ORDER.indexOf(pendingKey) : -1;
  const csApproverIndex = KEY_DISPLAY_ORDER.indexOf("cs_approver");
  if (pendingDisplayIndex > csApproverIndex) {
    return { completed: true, actedAt: null, actedBy: null };
  }
  return { completed: false, actedAt: null, actedBy: null };
}

/**
 * Build the canonical 8-step pipeline for a field fix. Each milestone reports
 * its current state (pending / in_progress / completed / returned / skipped)
 * plus the precise acted_at / acted_by from the latest matching history row.
 */
export function buildPipelineMilestones(
  fieldFix: Pick<FieldFix, "status" | "csApproverSignedOff" | "id">,
  history: ApprovalHistoryEntry[],
  opts: {
    includeCsApprover?: boolean;
    scopedStatus?: string | null;
    scopedRoRelease?: ScopedRoRelease | null;
  } = {},
): PipelineMilestone[] {
  const includeCsApprover = opts.includeCsApprover !== false;
  const scopedRoRelease = opts.scopedRoRelease ?? null;
  const status = opts.scopedStatus ?? fieldFix.status;
  const rawList = Array.isArray(history) ? history : [];
  const list =
    fieldFix.id != null
      ? rawList.filter((row) => row.field_fix_id === fieldFix.id)
      : rawList;

  const isReleased = status === "released";
  const isReturned = status === "returned" || status === "returned_to_creator";

  const pendingKey = PENDING_STATUS_TO_KEY[status] ?? null;
  const pendingDisplayIndex = pendingKey ? KEY_DISPLAY_ORDER.indexOf(pendingKey) : -1;

  return MILESTONE_SPECS.filter(
    (spec) => includeCsApprover || spec.key !== "cs_approver",
  ).map((spec) => {
    const latestCompleted =
      spec.key === "ro" && scopedRoRelease
        ? null
        : findLatestRow(list, spec.step, spec.completedActions);
    const latestReturned = findLatestReturnedRow(list, spec.step);

    let state: PipelineMilestoneState = "pending";
    let actedAt: string | null = null;
    let actedBy: string | null = null;

    if (spec.key === "ro" && scopedRoRelease) {
      if (scopedRoRelease.releasedToGdAt) {
        state = "completed";
        actedAt = scopedRoRelease.releasedToGdAt;
        actedBy = scopedRoRelease.releasedToGdBy?.trim() || null;
      } else if (pendingKey === "ro") {
        state = "in_progress";
      } else if (
        pendingDisplayIndex !== -1 &&
        KEY_DISPLAY_ORDER.indexOf(spec.key) < pendingDisplayIndex
      ) {
        state = "completed";
      }
    } else if (isReleased) {
      // Every milestone is implicitly complete when the field fix is fully released.
      state = "completed";
      actedAt = latestCompleted?.acted_at ?? null;
      actedBy = latestCompleted?.acted_by ?? null;
    } else if (latestCompleted) {
      state = "completed";
      actedAt = latestCompleted.acted_at;
      actedBy = latestCompleted.acted_by;
    } else if (
      isReturned &&
      latestReturned &&
      (pendingDisplayIndex === -1 ||
        KEY_DISPLAY_ORDER.indexOf(spec.key) >= pendingDisplayIndex)
    ) {
      state = "returned";
      actedAt = latestReturned.acted_at;
      actedBy = latestReturned.acted_by;
    } else if (pendingKey === spec.key) {
      state = "in_progress";
    } else if (
      pendingDisplayIndex !== -1 &&
      KEY_DISPLAY_ORDER.indexOf(spec.key) < pendingDisplayIndex
    ) {
      if (spec.key === "cs_approver") {
        const csDone = resolveCsApproverMilestone(list, fieldFix);
        if (csDone.completed) {
          state = "completed";
          actedAt = csDone.actedAt;
          actedBy = csDone.actedBy;
        } else {
          state = "skipped";
        }
      } else {
        state = "completed";
      }
    }

    if (
      spec.key === "cs_approver" &&
      state === "completed" &&
      !actedAt
    ) {
      const csDone = resolveCsApproverMilestone(list, fieldFix);
      if (csDone.actedAt) {
        actedAt = csDone.actedAt;
        actedBy = csDone.actedBy;
      }
    }

    return {
      key: spec.key,
      step: spec.step,
      titleKey: spec.titleKey,
      state,
      actedAt,
      actedBy,
    };
  });
}

type PipelineT = (key: string, options?: Record<string, unknown>) => string;

/** Sub-label for a pipeline milestone (e.g. "Approved by Jane on May 22, 2026"). */
export function formatPipelineMilestoneStatusLine(
  milestone: Pick<PipelineMilestone, "state" | "actedAt" | "actedBy" | "key">,
  t: PipelineT,
): string {
  const dateStr = formatPipelineDate(milestone.actedAt);
  const actor = milestone.actedBy?.trim() || "";
  const isReleaseStep =
    milestone.key === "cs_hq" || milestone.key === "ro" || milestone.key === "released";

  switch (milestone.state) {
    case "completed": {
      if (dateStr && actor) {
        return isReleaseStep
          ? t("fieldFix.pipeline.stateReleasedByOn", { user: actor, date: dateStr })
          : t("fieldFix.pipeline.stateApprovedByOn", { user: actor, date: dateStr });
      }
      if (dateStr) {
        return isReleaseStep
          ? t("fieldFix.pipeline.stateReleasedOn", { date: dateStr })
          : t("fieldFix.pipeline.stateApprovedOn", { date: dateStr });
      }
      return t("fieldFix.detailCompleted");
    }
    case "in_progress":
      return t("fieldFix.pipeline.stateInProgress");
    case "returned":
      return dateStr
        ? `${t("fieldFix.pipeline.stateReturned")} · ${dateStr}`
        : t("fieldFix.pipeline.stateReturned");
    case "skipped":
      return t("fieldFix.pipeline.stateSkipped");
    default:
      return t("fieldFix.pipeline.statePending");
  }
}

/** Format an ISO timestamp as a short display date (e.g. "May 6, 2026"). */
export function formatPipelineDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  } catch {
    return null;
  }
}
