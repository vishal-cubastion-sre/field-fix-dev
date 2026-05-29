import { CheckCircle2, AlertTriangle, Clock } from "lucide-react";
import type { ApprovalHistoryEntry } from "../../../lib/api";
import { pendingWithLabelFromStatus, isPipelinePendingStatus } from "../field-fix/pendingWithLabel";

interface ApprovalStepDef {
  id: string;
  label: string;
  step: number;
}

const STEPS: ApprovalStepDef[] = [
  { id: "fa_staff", label: "FA Staff", step: 1 },
  { id: "pst_l4", label: "PST L4", step: 2 },
  { id: "qm_l4", label: "QM L4", step: 3 },
  { id: "qm_l3", label: "QM L3", step: 4 },
];

interface DocumentSignatureStatusProps {
  currentStep: number | null;
  approvalHistory: ApprovalHistoryEntry[];
  isReleased: boolean;
  /** When set, shows pipeline “pending with” (CS / RO / GD, etc.) below the section title. */
  fieldFixStatus?: string | null;
}

export function DocumentSignatureStatus({
  currentStep,
  approvalHistory,
  isReleased,
  fieldFixStatus = null,
}: DocumentSignatureStatusProps) {
  const pendingWith = pendingWithLabelFromStatus(fieldFixStatus);
  const showPipelinePending = isPipelinePendingStatus(fieldFixStatus);
  /** Same linear rule as FieldFixDetail SignatureStatusBanner: history may include stale approvals from earlier cycles — only steps before `currentStep` are “done” for this release. */
  const getStepState = (step: number): "approved" | "action_required" | "pending" | "returned" => {
    if (isReleased) return "approved";

    if (currentStep === null) return "pending";

    if (step < currentStep) {
      const lastApproval = approvalHistory
        .filter((h) => h.step === step && h.action === "approved")
        .sort((a, b) => new Date(b.acted_at).getTime() - new Date(a.acted_at).getTime())[0];
      return lastApproval ? "approved" : "pending";
    }

    if (step === currentStep) return "action_required";

    return "pending";
  };

  const getApproverName = (step: number): string | null => {
    const historyForStep = approvalHistory.filter(h => h.step === step);
    const lastApproval = historyForStep.filter(h => h.action === "approved").pop();
    return lastApproval?.acted_by || null;
  };

  const getApprovalDate = (step: number): string | null => {
    const historyForStep = approvalHistory.filter(h => h.step === step);
    const lastApproval = historyForStep.filter(h => h.action === "approved").pop();
    if (!lastApproval?.acted_at) return null;
    return new Date(lastApproval.acted_at).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  return (
    <div className="mb-8">
      <div className="mb-3">
        <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Document Signature Status</h3>
        {showPipelinePending && pendingWith && (
          <p className="text-xs text-slate-600 mt-1">
            Pending with: <span className="font-semibold text-slate-800">{pendingWith}</span>
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {STEPS.map(({ label, step }) => {
          const state = getStepState(step);
          const approver = getApproverName(step);
          const date = getApprovalDate(step);

          return (
            <div
              key={step}
              className={`relative rounded-xl border p-4 transition-all ${
                state === "approved"
                  ? "border-green-200 bg-green-50/50"
                  : state === "action_required"
                    ? "border-amber-200 bg-amber-50/50 ring-1 ring-amber-200"
                    : "border-slate-200 bg-slate-50/50"
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-700">{label}</span>
                {state === "approved" && <CheckCircle2 className="h-4 w-4 text-green-600" />}
                {state === "action_required" && <AlertTriangle className="h-4 w-4 text-amber-500" />}
                {state === "pending" && <Clock className="h-4 w-4 text-slate-400" />}
              </div>
              <div className="text-[11px] font-medium">
                {state === "approved" && (
                  <span className="text-green-700">Approved</span>
                )}
                {state === "action_required" && (
                  <span className="text-amber-600">Action Required</span>
                )}
                {state === "pending" && (
                  <span className="text-slate-400">Pending</span>
                )}
              </div>
              {state === "approved" && approver && (
                <p className="text-[10px] text-slate-500 mt-1">{approver} {date ? `- ${date}` : ""}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
