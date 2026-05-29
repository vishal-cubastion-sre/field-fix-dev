import { CheckCircle2 } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { FieldFix } from "../../App";
import type { ApprovalHistoryEntry } from "../../../lib/api";
import { cn } from "../ui/utils";
import {
  buildPipelineMilestones,
  formatPipelineMilestoneStatusLine,
  type PipelineMilestone,
  type PipelineMilestoneState,
} from "./buildPipelineMilestones";

/**
 * Public re-export so existing call sites that imported the old enum from this
 * module keep compiling. New code should import `PipelineMilestoneState`
 * directly from `buildPipelineMilestones`.
 */
export type ReviewMilestoneState = PipelineMilestoneState;

/**
 * @deprecated Kept for legacy callers. Prefer `buildPipelineMilestones(...)`,
 * which returns the canonical 8-step pipeline with per-step timestamps.
 */
export function getCsPipelineMilestoneStates(
  status: FieldFix["status"],
  _csSignOff: boolean,
  _isReleased: boolean,
): { csHq: PipelineMilestoneState; qm: PipelineMilestoneState; released: PipelineMilestoneState } {
  void _csSignOff;
  void _isReleased;
  const ms = buildPipelineMilestones({ status }, []);
  const findState = (key: PipelineMilestone["key"]): PipelineMilestoneState =>
    ms.find((m) => m.key === key)?.state ?? "pending";
  return {
    qm: findState("qm_l3"),
    csHq: findState("cs_hq"),
    released: findState("released"),
  };
}

interface ReviewSurfaceProps {
  title: string;
  className?: string;
  children: React.ReactNode;
}

export function CsPipelineApprovalSurface({ title, className, children }: ReviewSurfaceProps) {
  return (
    <section
      className={cn(
        "rounded-2xl border border-[#E4E7EC] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.05)] overflow-hidden",
        className,
      )}
    >
      <div className="border-b border-[#EEF2F6] px-4 py-3">
        <p className="text-[13px] font-semibold text-[#101828]">{title}</p>
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

interface CsPipelineMilestoneTimelineProps {
  fieldFix: FieldFix;
  approvalHistory: ApprovalHistoryEntry[];
}

/**
 * Canonical 8-step pipeline timeline used by both CS-HQ and CS Approver
 * preview sidebars. Each milestone shows its state plus the precise approve /
 * release date pulled from `field_fix_approval_history`.
 */
export function CsPipelineMilestoneTimeline({
  fieldFix,
  approvalHistory,
}: CsPipelineMilestoneTimelineProps) {
  const { t } = useTranslation();
  /**
   * Render with pending steps at the top so the next required action is
   * immediately visible; completed steps anchor the bottom.
   */
  const milestones = useMemo(
    () => buildPipelineMilestones(fieldFix, approvalHistory).slice().reverse(),
    [fieldFix, approvalHistory],
  );

  return (
    <div className="relative space-y-4 pl-1">
      <div className="absolute left-[10px] top-3 bottom-3 w-px bg-[#EAECF0]" aria-hidden />
      {milestones.map((milestone) => {
        const statusLine = formatPipelineMilestoneStatusLine(milestone, t);
        return (
          <div key={milestone.key} className="relative flex gap-3">
            <div className="relative z-[1] mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-white shadow-sm">
              {milestone.state === "completed" ? (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#22C55E] text-white">
                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2.4} />
                </span>
              ) : milestone.state === "in_progress" ? (
                <span className="h-5 w-5 rounded-full border-4 border-[#FDB022] bg-[#FFF7E6]" />
              ) : milestone.state === "returned" ? (
                <span className="h-5 w-5 rounded-full border-4 border-[#F97066] bg-[#FEF3F2]" />
              ) : milestone.state === "skipped" ? (
                <span className="h-5 w-5 rounded-full border border-[#D0D5DD] bg-[#F2F4F7]" />
              ) : (
                <span className="h-5 w-5 rounded-full border border-[#D0D5DD] bg-white" />
              )}
            </div>
            <div className="min-w-0 pb-1">
              <p className="text-[12px] font-semibold text-[#344054]">{t(milestone.titleKey)}</p>
              <p
                className={cn(
                  "mt-0.5 text-[11px] font-medium",
                  milestone.state === "completed" && "text-[#16A34A]",
                  milestone.state === "in_progress" && "text-[#F79009]",
                  milestone.state === "returned" && "text-[#B42318]",
                  milestone.state === "skipped" && "text-[#98A2B3]",
                  milestone.state === "pending" && "text-[#98A2B3]",
                )}
              >
                {statusLine}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface ReviewApprovalPanelProps {
  fieldFix: FieldFix;
  approvalHistory: ApprovalHistoryEntry[];
  surfaceTitle?: string;
  className?: string;
  children?: React.ReactNode;
}

/** Bundled sidebar (surface + timeline). Prefer `CsPipelineMilestoneTimeline` inside a local `ReviewSurface` where layouts already match CS-HQ. */
export function CsPipelineReviewApprovalPanel({
  fieldFix,
  approvalHistory,
  surfaceTitle = "Approval Status",
  className,
  children,
}: ReviewApprovalPanelProps) {
  return (
    <CsPipelineApprovalSurface title={surfaceTitle} className={className}>
      <CsPipelineMilestoneTimeline fieldFix={fieldFix} approvalHistory={approvalHistory} />
      {children}
    </CsPipelineApprovalSurface>
  );
}
