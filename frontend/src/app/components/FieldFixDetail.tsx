import { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { FieldFix, UserRole } from "../App";
import { api } from "../../lib/api";
import type { FieldFixPart, ApprovalHistoryEntry } from "../../lib/api";
import { useFieldFixApprovalHistory } from "../../hooks/useFieldFixApprovalHistory";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "./ui/tabs";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "./ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "./ui/dialog";
import { Tooltip, TooltipTrigger, TooltipContent } from "./ui/tooltip";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import {
  ArrowLeft, CheckCircle2, History,
  Edit3, FileDown, Loader2, Clock, Bell, AlertTriangle, Info,
} from "lucide-react";
import {
  DocumentPreview,
  WorkProcedure,
  FieldFixPartsPanel,
  FieldFixVehicleDetailPanel,
  FieldFixAdditionalDocumentsPanel,
} from "./field-fix";
import { pendingWithLabelFromStatus, isPipelinePendingStatus } from "./field-fix/pendingWithLabel";
import { mapApiProceduresToWork } from "./field-fix/mapApiProcedures";
import { buildVersionTimeline } from "./field-fix/buildVersionTimeline";
import { FieldFixOverviewSection } from "./field-fix/FieldFixOverviewSection";
import {
  buildPipelineMilestones,
  formatPipelineMilestoneStatusLine,
  type PipelineMilestone,
  type PipelineMilestoneState,
} from "./field-fix/buildPipelineMilestones";
import { VersionHistoryDialog } from "./VersionHistoryDialog";
import { FieldFixVersionViewerDialog } from "./field-fix/FieldFixVersionViewerDialog";
import { SignatureCaptureDialog, type SignatureSubmission } from "./signatures/SignatureCaptureDialog";
import DocumentsTabV2 from "./field-fix/DocumentsTabV2";
import { cn } from "./ui/utils";
import { useAuth } from "../../context/AuthContext";
import { canAccessFieldFixNotifications } from "../../modules/notifications/utils/fieldFixNotificationAccess";
import "../../modules/user-management/styles/Common.css";
import { useTranslation } from "react-i18next";

const STATUS_TO_STEP: Record<string, number> = {
  pending_fa_staff: 1,
  pending_pst_l4: 2,
  pending_qm_l4: 3,
  pending_qm_l3: 4,
};

interface FieldFixDetailProps {
  fieldFix: FieldFix;
  userRole: UserRole;
  onBack: () => void;
  onUpdateStatus?: (id: string, newStatus: FieldFix["status"], remarks?: string) => Promise<void>;
  onRefresh?: () => void;
}

const QM_APPROVER_ROLES: UserRole[] = ["fa_staff", "pst_l4", "qm_l4", "qm_l3"];

const STATUS_LABEL_KEY: Record<string, string> = {
  draft: "statusDraft",
  pending_fa_staff: "statusPendingFaStaff",
  pending_pst_l4: "statusPendingPstL4",
  pending_qm_l4: "statusPendingQmL4",
  pending_qm_l3: "statusPendingQmL3",
  pending_cshq: "statusPendingCshq",
  pending_cs_approval: "statusPendingCsApproval",
  pending_rc: "statusPendingRo",
  pending_gd: "statusPendingGd",
  released: "statusReleased",
  hold: "statusHold",
  archived: "statusArchived",
  returned: "statusReturned",
  returned_to_creator: "statusReturnedToCreator",
};

export function FieldFixDetail({ fieldFix, userRole, onBack, onUpdateStatus, onRefresh }: FieldFixDetailProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, hasPermission } = useAuth();
  const [activeTab, setActiveTab] = useState("overview");
  const [approving, setApproving] = useState(false);
  const [returning, setReturning] = useState(false);
  const [showReturnDialog, setShowReturnDialog] = useState(false);
  const [returnRemarks, setReturnRemarks] = useState("");
  const [showApproveDialog, setShowApproveDialog] = useState(false);
  const [showSignatureDialog, setShowSignatureDialog] = useState(false);
  const [signatureDialogPurpose, setSignatureDialogPurpose] = useState<"qm" | "cs">("qm");
  const [approveRemarks, setApproveRemarks] = useState("");
  const [activeDocTab, setActiveDocTab] = useState<"cover_letter" | "work_order">("cover_letter");
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [viewingVersion, setViewingVersion] = useState<string | null>(null);
  const [parts, setParts] = useState<FieldFixPart[]>([]);
  const [partsLoading, setPartsLoading] = useState(false);
  const { approvalHistory, fetchApprovalHistory } = useFieldFixApprovalHistory(fieldFix?.id);
  const [reminding, setReminding] = useState(false);
  const [remindFeedback, setRemindFeedback] = useState<string | null>(null);

  const canViewFieldFixNotifications = canAccessFieldFixNotifications(userRole, hasPermission);

  useEffect(() => {
    if (!fieldFix?.id || fieldFix.partsNotApplicable) return;
    setPartsLoading(true);
    api.parts.getByFieldFix(fieldFix.id).then(setParts).catch(() => setParts([])).finally(() => setPartsLoading(false));
  }, [fieldFix?.id, fieldFix?.partsNotApplicable]);

  const procedures: WorkProcedure[] = useMemo(
    () => mapApiProceduresToWork(fieldFix.procedures),
    [fieldFix.procedures]
  );

  const versionTimeline = useMemo(
    () =>
      buildVersionTimeline(
        {
          version: fieldFix.version,
          createdAt: fieldFix.createdAt,
          qmReleaseDate: fieldFix.qmReleaseDate,
          createdBy: fieldFix.createdBy,
          status: fieldFix.status,
        },
        approvalHistory,
      ),
    [
      fieldFix.version,
      fieldFix.createdAt,
      fieldFix.qmReleaseDate,
      fieldFix.createdBy,
      fieldFix.status,
      approvalHistory,
    ],
  );

  const displayVersionLabel = versionTimeline[0]?.version ?? "1.0";

  const currentStep = STATUS_TO_STEP[fieldFix.status] ?? null;
  const isInApprovalFlow = currentStep !== null;
  const isReleased = fieldFix.status === "released";
  const isReturned = fieldFix.status === "returned_to_creator" || fieldFix.status === "returned";

  const canCurrentUserAct = QM_APPROVER_ROLES.includes(userRole) && currentStep !== null &&
    ((userRole === "fa_staff" && currentStep === 1) ||
      (userRole === "pst_l4" && currentStep === 2) ||
      (userRole === "qm_l4" && currentStep === 3) ||
      (userRole === "qm_l3" && currentStep === 4));

  const canCsApproverAct =
    userRole === "cs_approver" && fieldFix.status === "pending_cs_approval";

  const isApproverButNotTheirTurn = QM_APPROVER_ROLES.includes(userRole) && isInApprovalFlow && !canCurrentUserAct;

  const pendingWithLabel = useMemo(
    () => pendingWithLabelFromStatus(fieldFix.status, fieldFix),
    [fieldFix.status, fieldFix.csApproverSignedOff],
  );

  const canShowRemind = useMemo(() => {
    if (!isPipelinePendingStatus(fieldFix.status)) return false;
    if (canCurrentUserAct || canCsApproverAct) return false;
    return userRole === "creator" || QM_APPROVER_ROLES.includes(userRole);
  }, [fieldFix.status, canCurrentUserAct, canCsApproverAct, userRole]);

  const getStatusColor = (status: string): "released" | "pending" | "draft" | "returned" | "onHold" | "default" => {
    switch (status) {
      case "released": return "released";
      case "pending_fa_staff":
      case "pending_pst_l4":
      case "pending_qm_l4":
      case "pending_qm_l3":
      case "pending_cshq":
      case "pending_cs_approval":
      case "pending_rc":
      case "pending_gd": return "pending";
      case "draft": return "draft";
      case "returned":
      case "returned_to_creator": return "returned";
      case "hold": return "onHold";
      default: return "default";
    }
  };

  const returnedByRole = useMemo(() => {
    if (!isReturned) return null;
    const returnEntry = [...approvalHistory]
      .filter((h) => h.action === "returned")
      .sort((a, b) => new Date(b.acted_at).getTime() - new Date(a.acted_at).getTime())[0];
    return returnEntry?.role || null;
  }, [isReturned, approvalHistory]);

  const getStatusLabel = (status: string) => {
    if ((status === "returned_to_creator" || status === "returned") && returnedByRole) {
      return t("fieldFix.detailStatusReturnedBy", { role: returnedByRole });
    }
    if (status === "pending_cshq" && fieldFix.csApproverSignedOff) {
      return t("fieldFix.detailCsSignedOffBadge");
    }
    const lk = STATUS_LABEL_KEY[status];
    if (lk) return t(`fieldFix.${lk}`);
    return status.replace(/_/g, " ").toUpperCase();
  };

  /**
   * Step 1: validate role + open the signature dialog. The actual approve call
   * happens from the signature dialog's onSubmit (so we can include the captured
   * signature payload in the same request).
   */
  const handleApproveConfirm = () => {
    if (!QM_APPROVER_ROLES.includes(userRole)) return;
    setShowApproveDialog(false);
    setSignatureDialogPurpose("qm");
    setShowSignatureDialog(true);
  };

  const handleApproveWithSignature = async (signature: SignatureSubmission) => {
    if (!QM_APPROVER_ROLES.includes(userRole)) return;
    setApproving(true);
    try {
      await api.fieldFixes.approve(fieldFix.id, {
        role: userRole as "fa_staff" | "pst_l4" | "qm_l4" | "qm_l3",
        remarks: approveRemarks.trim(),
        actedBy: user?.name || user?.email || undefined,
        signature,
      });
      setShowSignatureDialog(false);
      setApproveRemarks("");
      fetchApprovalHistory();
      onRefresh?.();
    } catch (e) {
      console.error("Approve failed", e);
      throw e;
    } finally {
      setApproving(false);
    }
  };

  const handleCsApproveConfirm = () => {
    if (!canCsApproverAct) return;
    setSignatureDialogPurpose("cs");
    setShowSignatureDialog(true);
  };

  const handleCsApproveWithSignature = async (signature: SignatureSubmission) => {
    if (!canCsApproverAct) return;
    setApproving(true);
    try {
      await api.fieldFixes.csApprove(fieldFix.id, {
        remarks: approveRemarks.trim(),
        signature,
      });
      setShowSignatureDialog(false);
      setApproveRemarks("");
      fetchApprovalHistory();
      onRefresh?.();
    } catch (e) {
      console.error("CS approve failed", e);
      throw e;
    } finally {
      setApproving(false);
    }
  };

  const handleCsReturnConfirm = async () => {
    if (!canCsApproverAct) return;
    setReturning(true);
    try {
      await api.fieldFixes.csReturn(fieldFix.id, { remarks: returnRemarks });
      setShowReturnDialog(false);
      setReturnRemarks("");
      fetchApprovalHistory();
      onRefresh?.();
    } catch (e) {
      console.error("CS return failed", e);
    } finally {
      setReturning(false);
    }
  };

  const handleRemind = async () => {
    if (!canShowRemind) return;
    setReminding(true);
    setRemindFeedback(null);
    try {
      const r = await api.fieldFixes.remind(fieldFix.id);
      setRemindFeedback(
        typeof r?.notified === "number"
          ? t("fieldFix.detailRemindSentToUsers", { count: r.notified })
          : t("fieldFix.detailRemindSent"),
      );
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : t("fieldFix.detailRemindCouldNotSend");
      setRemindFeedback(msg);
    } finally {
      setReminding(false);
    }
  };

  const handleReturnConfirm = async () => {
    if (!QM_APPROVER_ROLES.includes(userRole)) return;
    setReturning(true);
    try {
      await api.fieldFixes.return(fieldFix.id, {
        role: userRole as "fa_staff" | "pst_l4" | "qm_l4" | "qm_l3",
        remarks: returnRemarks,
        actedBy: user?.name || user?.email || undefined,
      });
      setShowReturnDialog(false);
      setReturnRemarks("");
      fetchApprovalHistory();
      onRefresh?.();
    } catch (e) {
      console.error("Return failed", e);
    } finally {
      setReturning(false);
    }
  };

  const handleDownload = async (type: "cover_letter" | "work_order" | "vin_list") => {
    try {
      await api.fieldFixes.downloadDocumentToFile(fieldFix.id, type);
    } catch (err) {
      console.error("Document download failed", err);
    }
  };

  return (
    <div className="w-full pb-12 animate-in fade-in duration-300">
      <div className="rounded-lg border border-gray-100 bg-white p-4 shadow-sm sm:p-5">
      <header className="mb-3 border-b border-slate-200 pb-3">
        <Button variant="ghost" size="sm" onClick={onBack} className="pl-0 mb-2 gap-1.5 text-[#D80C0C] hover:bg-red-50 hover:text-[#B0000C]">
          <ArrowLeft className="h-4 w-4" />
          {t("fieldFix.detailBackToList")}
        </Button>
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-3 mb-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">{fieldFix.name}</h1>
              <Badge variant={getStatusColor(fieldFix.status)} className="h-6 px-3 text-[11px] font-semibold uppercase tracking-wide">
                {getStatusLabel(fieldFix.status)}
              </Badge>
            </div>
            <p className="text-sm text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0">
              {fieldFix.cftNumber && <span className="font-medium text-slate-700">{fieldFix.cftNumber}</span>}
              {fieldFix.qmCode && <><span>-</span><span>{fieldFix.qmCode}</span></>}
              <span>-</span>
              <span>{fieldFix.campaignType}</span>
              <span>-</span>
              <span>{fieldFix.vehicleCategory}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 md:justify-end">
            {canViewFieldFixNotifications && (
              <Button
                variant="outline"
                size="sm"
                className="border-slate-200 text-slate-700"
                onClick={() => navigate(`/field-fixes/${fieldFix.id}/notifications`)}
              >
                <Bell className="h-4 w-4 mr-2" aria-hidden />
                {t("fieldFix.detailNotifications")}
              </Button>
            )}
            {fieldFix.status !== "draft" && (
              <Button variant="outline" size="sm" className="border-slate-200 text-slate-700" onClick={() => setShowVersionHistory(true)}>
                <History className="h-4 w-4 mr-2" />
                {t("fieldFix.detailVersion", { label: displayVersionLabel })}
              </Button>
            )}
            {fieldFix.status === "draft" && (
              <Button size="sm" onClick={() => navigate(`/create?edit=${fieldFix.id}`)}>
                <Edit3 className="h-4 w-4 mr-2" />
                {t("fieldFix.detailEditCampaign")}
              </Button>
            )}
            {fieldFix.status === "released" && userRole === "creator" && (
              <Button size="sm" variant="outline" className="border-amber-300 text-amber-700 hover:bg-amber-50">
                <Edit3 className="h-4 w-4 mr-2" />
                {t("fieldFix.detailReReleaseRevise")}
              </Button>
            )}
            {isReturned && userRole === "creator" && (
              <Button size="sm" onClick={() => navigate(`/create?edit=${fieldFix.id}`)}>
                <Edit3 className="h-4 w-4 mr-2" />
                {t("fieldFix.detailEditCampaign")}
              </Button>
            )}
            {canCurrentUserAct && (
              <>
                <Button size="sm" variant="outline" className="border-red-200 text-red-700 hover:bg-red-50" onClick={() => setShowReturnDialog(true)}>
                  {t("fieldFix.detailReturn")}
                </Button>
                <Button size="sm" onClick={() => setShowApproveDialog(true)} disabled={approving}>
                  {approving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  {approving ? t("fieldFix.detailProcessing") : t("fieldFix.detailApprove")}
                </Button>
              </>
            )}
            {canCsApproverAct && (
              <>
                <Button size="sm" variant="outline" className="border-red-200 text-red-700 hover:bg-red-50" onClick={() => setShowReturnDialog(true)}>
                  {t("fieldFix.detailReturn")}
                </Button>
                <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white" onClick={handleCsApproveConfirm} disabled={approving}>
                  {approving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  {approving ? t("fieldFix.detailProcessing") : t("fieldFix.detailApprove")}
                </Button>
              </>
            )}
            {isApproverButNotTheirTurn && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span tabIndex={0}>
                    <Button size="sm" className="bg-slate-200 text-slate-500 cursor-not-allowed" disabled>
                      {t("fieldFix.detailApprove")}
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="bg-slate-900 text-white max-w-[260px]">
                  <p className="text-xs leading-relaxed">{t("fieldFix.detailApproveTooltipDisabled")}</p>
                </TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>
      </header>

      {pendingWithLabel && isPipelinePendingStatus(fieldFix.status) && (
        <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <p className="text-sm text-slate-700">
            <span className="font-semibold text-slate-900">{t("fieldFix.detailPendingWithLabel")}</span>{" "}
            <span className="text-slate-800">{pendingWithLabel}</span>
          </p>
          {canShowRemind && (
            <div className="flex flex-col items-stretch sm:items-end gap-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="border-amber-200 text-amber-900 hover:bg-amber-50 shrink-0"
                disabled={reminding}
                onClick={() => void handleRemind()}
              >
                {reminding ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Bell className="h-4 w-4 mr-2" />}
                {reminding ? t("fieldFix.detailSending") : t("fieldFix.detailRemind")}
              </Button>
              {remindFeedback && (
                <p className="text-xs text-slate-600 max-w-md text-right">{remindFeedback}</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Return remark banner — visible when field fix is returned */}
      {isReturned && (
        <div className="mb-3 rounded-lg border border-amber-200/80 bg-amber-50/40 px-3 py-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2 min-w-0">
              <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-100 mt-0.5">
                <AlertTriangle className="h-3 w-3 text-amber-600" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800">{t("fieldFix.detailRemarksByQm")}</p>
                {fieldFix.reasonForReturn && (
                  <p className="text-sm text-slate-600 mt-0.5 whitespace-pre-wrap leading-snug">{fieldFix.reasonForReturn}</p>
                )}
              </div>
            </div>
            {userRole === "creator" && (
              <button
                type="button"
                className="flex items-center gap-1.5 text-sm font-semibold text-[#D80C0C] hover:text-[#B0000C] whitespace-nowrap shrink-0 transition-colors"
                onClick={() => navigate(`/create?edit=${fieldFix.id}`)}
              >
                <Edit3 className="h-4 w-4" />
                {t("fieldFix.detailEditDetails")}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Document Signature Status — visible to QM approvers while field fix is in QM approval steps */}
      {QM_APPROVER_ROLES.includes(userRole) && isInApprovalFlow && (
        <SignatureStatusBanner
          currentStep={currentStep}
          approvalHistory={approvalHistory}
        />
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_minmax(240px,300px)] lg:items-start">
        <div className="min-w-0 space-y-4">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full gap-0">
            <TabsList className="user-management-tabs !flex h-auto w-full min-h-0 justify-start rounded-none bg-transparent p-0 text-foreground shadow-none">
              {[
                { value: "overview", label: t("fieldFix.detailTabOverview") },
                { value: "parts", label: t("fieldFix.detailTabParts") },
                { value: "vehicles", label: t("fieldFix.detailTabVehicles") },
                { value: "documents", label: t("fieldFix.detailTabDocuments") },
              ].map((tab) => (
                <TabsTrigger
                  key={tab.value}
                  value={tab.value}
                  className={cn(
                    "tab-button !h-auto !max-h-none !min-h-0 !w-auto shrink-0 !flex-none !rounded-none !border-x-0 !border-t-0 !border-b-[3px] !border-b-transparent !bg-transparent !px-4 !py-2 !text-sm !font-medium !leading-normal !shadow-none !ring-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D80C0C]/25 data-[state=active]:!border-b-[#D80C0C]",
                  )}
                >
                  {tab.label}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="overview" className="mt-0">
              <FieldFixOverviewSection
                fieldFix={fieldFix}
                procedureCount={procedures.length}
                procedures={procedures}
                approvalHistory={approvalHistory}
              />
            </TabsContent>

            <TabsContent value="parts" className="mt-0">
              <FieldFixPartsPanel
                fieldFix={fieldFix}
                parts={parts}
                partsLoading={partsLoading}
                procedures={procedures}
              />
            </TabsContent>

            <TabsContent value="vehicles" className="mt-0">
              <FieldFixVehicleDetailPanel
                fieldFix={fieldFix}
                userRole={userRole}
                onDownload={() => handleDownload("vin_list")}
              />
            </TabsContent>

            <TabsContent value="documents" className="mt-0 space-y-6">
              {/* New per-scope (WSC bucket / region) document generation cards */}
              <DocumentsTabV2 fieldFixId={fieldFix.id} defaultFlow="QM" canGenerate={true} />
              {/* Live preview of the in-flight cover letter / work order data — useful pre-generate */}
              <DocumentsContent
                fieldFix={fieldFix}
                activeDocTab={activeDocTab}
                setActiveDocTab={setActiveDocTab}
                procedures={procedures}
                onDownload={handleDownload}
              />
            </TabsContent>
          </Tabs>
        </div>

        <aside className="min-w-0 lg:sticky lg:top-4 self-start">
          <ApprovalSidebar
            fieldFix={fieldFix}
            currentStep={currentStep}
            approvalHistory={approvalHistory}
            isReleased={isReleased}
            pendingWithLabel={pendingWithLabel}
          />
        </aside>
      </div>
      </div>

      <Dialog
        open={showApproveDialog}
        onOpenChange={(open) => {
          setShowApproveDialog(open);
          if (!open) setApproveRemarks("");
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("fieldFix.detailApproveDialogTitle")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-slate-600">{t("fieldFix.detailApproveDialogDescription")}</p>
          <div className="space-y-2">
            <Label htmlFor="approve-remarks">
              {t("fieldFix.detailRemarksLabel")}
              <span className="ml-1 text-xs font-normal text-slate-500">
                {t("fieldFix.detailApproveRemarksOptionalSuffix")}
              </span>
            </Label>
            <Textarea
              id="approve-remarks"
              value={approveRemarks}
              onChange={(e) => setApproveRemarks(e.target.value)}
              placeholder={t("fieldFix.detailApproveDialogPlaceholder")}
              rows={4}
              className="resize-none"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowApproveDialog(false)}>
              {t("fieldFix.detailCancel")}
            </Button>
            <Button
              variant="outline"
              className="min-w-[88px] h-10 px-4 rounded-lg !border !border-[#D80C0C] !bg-white !text-[#D80C0C] text-sm font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.05)] hover:!bg-[#fff3f3] hover:!border-[#D80C0C] hover:!text-[#D80C0C] disabled:!border-[#D80C0C] disabled:!text-[#D80C0C]"
              onClick={handleApproveConfirm}
              disabled={approving}
            >
              {approving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              {approving ? t("fieldFix.detailProcessing") : t("fieldFix.detailApprove")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SignatureCaptureDialog
        open={showSignatureDialog}
        onOpenChange={(open) => {
          setShowSignatureDialog(open);
          if (!open) {
            setApproving(false);
          }
        }}
        approverLabel={userRole}
        onSubmit={signatureDialogPurpose === "cs" ? handleCsApproveWithSignature : handleApproveWithSignature}
        submitting={approving}
      />

      <Dialog open={showReturnDialog} onOpenChange={setShowReturnDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("fieldFix.detailReturnDialogTitle")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-slate-600">
            {canCsApproverAct
              ? t("fieldFix.detailReturnDialogBodyCs")
              : t("fieldFix.detailReturnDialogBodyQm")}
          </p>
          <div className="space-y-2">
            <Label htmlFor="return-remarks">
              {t("fieldFix.detailRemarksLabel")}
              {canCsApproverAct ? t("fieldFix.detailRemarksRequiredSuffix") : ""}
            </Label>
            <Textarea
              id="return-remarks"
              value={returnRemarks}
              onChange={(e) => setReturnRemarks(e.target.value)}
              placeholder={t("fieldFix.detailReturnPlaceholder")}
              rows={4}
              className="resize-none"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowReturnDialog(false)}>{t("fieldFix.detailCancel")}</Button>
            <Button
              variant="destructive"
              onClick={canCsApproverAct ? handleCsReturnConfirm : handleReturnConfirm}
              disabled={returning || (canCsApproverAct && !returnRemarks.trim())}
            >
              {returning ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              {t("fieldFix.detailReturn")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <VersionHistoryDialog
        open={showVersionHistory}
        onOpenChange={setShowVersionHistory}
        fieldFixId={fieldFix.id}
        fieldFixName={fieldFix.name}
        versions={versionTimeline}
        onViewVersion={setViewingVersion}
      />

      <FieldFixVersionViewerDialog
        open={!!viewingVersion}
        onOpenChange={(open) => {
          if (!open) setViewingVersion(null);
        }}
        fieldFixId={fieldFix.id}
        fieldFixName={fieldFix.name}
        versionLabel={viewingVersion}
      />
    </div>
  );
}

// ── Signature status banner ──────────────────────────────────────────────────

function SignatureStatusBanner({
  currentStep,
  approvalHistory,
}: {
  currentStep: number | null;
  approvalHistory: ApprovalHistoryEntry[];
}) {
  const { t } = useTranslation();
  const qmSteps: { step: number; role: string; label: string }[] = [
    { step: 1, role: "FA Staff", label: t("fieldFix.detailQmStepFaStaff") },
    { step: 2, role: "PST L4", label: t("fieldFix.detailQmStepPstL4") },
    { step: 3, role: "QM L4", label: t("fieldFix.detailQmStepQmL4") },
    { step: 4, role: "QM L3", label: t("fieldFix.detailQmStepQmL3") },
  ];
  const total = qmSteps.length;
  /** Linear QM chain: only steps strictly before `currentStep` are done for this release. History may contain stale approvals from earlier rounds — ignore those for completion UI. */
  const completedCount =
    currentStep !== null ? Math.min(Math.max(0, currentStep - 1), total) : 0;

  return (
    <div className="mb-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-semibold text-slate-800">{t("fieldFix.detailDocSignatureTitle")}</span>
        <span className="text-xs text-slate-500 italic flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5 text-slate-400" />
          {t("fieldFix.detailStepsCompleted", { completed: completedCount, total })}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {qmSteps.map(({ step, label }) => {
          const approvedRow = approvalHistory
            .filter((h) => h.step === step && h.action === "approved")
            .sort((a, b) => new Date(b.acted_at).getTime() - new Date(a.acted_at).getTime())[0];

          const isCompleted = currentStep !== null && step < currentStep;
          const isActive = currentStep !== null && currentStep === step;

          const dateStr = approvedRow
            ? new Date(approvedRow.acted_at).toLocaleDateString("en-US", {
                month: "2-digit", day: "2-digit", year: "numeric",
              }) + " at " + new Date(approvedRow.acted_at).toLocaleTimeString("en-US", {
                hour: "2-digit", minute: "2-digit",
              })
            : null;

          return (
            <div
              key={step}
              className={cn(
                "rounded-lg border bg-white p-3 flex flex-col gap-2",
                isCompleted && "border-green-200",
                isActive && "border-amber-300",
                !isCompleted && !isActive && "border-slate-200",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className={cn(
                  "text-sm font-bold leading-tight",
                  isCompleted ? "text-slate-800" : isActive ? "text-slate-800" : "text-slate-400",
                )}>
                  {label}
                </span>
                {isCompleted && (
                  <CheckCircle2 className="h-[18px] w-[18px] text-green-500 shrink-0" />
                )}
                {isActive && (
                  <AlertTriangle className="h-[18px] w-[18px] text-amber-500 shrink-0" />
                )}
                {!isCompleted && !isActive && (
                  <Info className="h-[18px] w-[18px] text-slate-300 shrink-0" />
                )}
              </div>

              {isCompleted && approvedRow && (
                <div className="text-xs text-slate-500 leading-snug">
                  {approvedRow.acted_by && (
                    <p className="text-slate-600">{t("fieldFix.detailByLabel", { name: approvedRow.acted_by })}</p>
                  )}
                  {dateStr && <p>{dateStr}</p>}
                </div>
              )}

              {isActive && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-bold text-amber-700 bg-amber-100 border border-amber-200 rounded px-1.5 py-0.5">
                    {t("fieldFix.detailActionRequired")}
                  </span>
                  <button
                    className="flex items-center gap-1 text-[10px] font-bold text-[#D80C0C] border border-red-200 rounded px-1.5 py-0.5 hover:bg-red-50 transition-colors"
                    onClick={() => {}}
                  >
                    <Bell className="h-3 w-3" />
                    {t("fieldFix.detailRemind")}
                  </button>
                </div>
              )}

              {!isCompleted && !isActive && (
                <span className="text-[10px] font-semibold text-slate-400 bg-slate-50 border border-slate-100 rounded px-1.5 py-0.5 w-fit">
                  {t("fieldFix.detailPendingApproval")}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function DocumentsContent({ fieldFix, activeDocTab, setActiveDocTab, procedures, onDownload }: {
  fieldFix: FieldFix;
  activeDocTab: "cover_letter" | "work_order";
  setActiveDocTab: (tab: "cover_letter" | "work_order") => void;
  procedures: WorkProcedure[];
  onDownload: (type: "cover_letter" | "work_order" | "vin_list") => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <Card className="border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <CardHeader className="bg-slate-50/50 border-b border-slate-100 py-4 flex flex-row items-center justify-between flex-wrap gap-4">
          <div>
            <CardTitle className="text-base font-bold text-slate-900">{t("fieldFix.detailSystemGenDocs")}</CardTitle>
            <CardDescription className="text-slate-500 text-sm">{t("fieldFix.detailSystemGenDocsDesc")}</CardDescription>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <Button
              variant="outline"
              size="sm"
              className={
                activeDocTab === "cover_letter"
                  ? "text-xs h-8 px-3 !border-[#6A7282] !bg-[#F5F6F8] !text-[#364153]"
                  : "text-xs h-8 px-3 !border-transparent !bg-transparent !text-slate-600 shadow-none hover:!bg-slate-200/60"
              }
              onClick={() => setActiveDocTab("cover_letter")}
            >
              {t("fieldFix.coverLetter")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className={
                activeDocTab === "work_order"
                  ? "text-xs h-8 px-3 !border-[#6A7282] !bg-[#F5F6F8] !text-[#364153]"
                  : "text-xs h-8 px-3 !border-transparent !bg-transparent !text-slate-600 shadow-none hover:!bg-slate-200/60"
              }
              onClick={() => setActiveDocTab("work_order")}
            >
              {t("fieldFix.workOrder")}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="bg-slate-50/30 px-4 py-2 border-b border-slate-100 flex justify-between items-center">
            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">{t("fieldFix.detailPreview")}</span>
            <Button variant="ghost" size="sm" className="h-8 text-xs gap-1.5 text-[#D80C0C] hover:bg-red-50" onClick={() => onDownload(activeDocTab)}>
              <FileDown className="h-3.5 w-3.5" /> {t("fieldFix.detailDownloadPdf")}
            </Button>
          </div>
          <div className="p-4 min-h-[400px]">
            <DocumentPreview
              fieldFixId={fieldFix.id}
              type={activeDocTab}
              procedures={procedures}
              data={{
                name: fieldFix.name,
                wscCode: fieldFix.wscCode,
                ffQmCodeNumber: fieldFix.qmCode,
                regionName: fieldFix.regionCenter,
                regionCode: fieldFix.regionCode,
                vehicleCategory: fieldFix.vehicleCategory,
                vehicleModelName: fieldFix.vehicleModelName || "-",
                aggregateName: fieldFix.aggregate,
                laborHours: fieldFix.laborHours,
                totalVINs: fieldFix.totalVINs,
                budgetAllocated: fieldFix.budgetAllocated,
                cftNumber: fieldFix.cftNumber,
                cftType: fieldFix.cftType,
                workSummary: fieldFix.workSummary,
                workDescription: fieldFix.workDescription,
                qmReleaseDate: fieldFix.qmReleaseDate,
                targetEndDate: fieldFix.targetDate,
                campaignType: fieldFix.campaignType,
                mftbcAccountingOrder: fieldFix.mftbcAccountingOrder,
              }}
            />
          </div>
        </CardContent>
      </Card>

      <Card className="border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <CardHeader className="bg-slate-50/50 border-b border-slate-100 py-4">
          <CardTitle className="text-base font-bold text-slate-900">{t("fieldFix.detailUploadedAttachments")}</CardTitle>
          <CardDescription className="text-slate-500 text-sm">{t("fieldFix.detailSupportingDocs")}</CardDescription>
        </CardHeader>
        <CardContent className="p-6 space-y-4">
          {fieldFix.id && (
            <FieldFixAdditionalDocumentsPanel
              fieldFixId={fieldFix.id}
              kind="qm_additional"
              canUpload={false}
              canDelete={false}
              title="QM additional documents"
              description="Documents uploaded by the QM creator."
              emptyText={t("fieldFix.detailNoUploadedAttachments")}
            />
          )}
          {fieldFix.id && (
            <FieldFixAdditionalDocumentsPanel
              fieldFixId={fieldFix.id}
              kind="region_additional"
              canUpload={false}
              canDelete={false}
              title="Region-specific additional documents"
              description="Documents uploaded by CS-HQ / CS Approver per region."
              emptyText="No region-specific additional documents yet."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function MilestoneNode({ state }: { state: PipelineMilestoneState }) {
  return (
    <div
      className={cn(
        "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-white shadow-sm ring-1 ring-slate-100",
        state === "completed" && "bg-green-500 text-white",
        state === "in_progress" && "bg-amber-400 text-white",
        state === "returned" && "bg-amber-400 text-white",
        state === "skipped" && "bg-slate-100 text-slate-400",
        state === "pending" && "bg-slate-200 text-slate-500",
      )}
    >
      {state === "completed" ? (
        <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2.5} />
      ) : state === "in_progress" || state === "returned" ? (
        <Clock className="h-3.5 w-3.5" strokeWidth={2.5} />
      ) : (
        <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
      )}
    </div>
  );
}

function PipelineMilestoneRow({ milestone }: { milestone: PipelineMilestone }) {
  const { t } = useTranslation();
  const statusLine = formatPipelineMilestoneStatusLine(milestone, t);
  const statusTone =
    milestone.state === "completed"
      ? "text-green-600"
      : milestone.state === "in_progress" || milestone.state === "returned"
        ? "text-amber-600"
        : "text-slate-400";

  return (
    <div className="relative flex gap-3">
      <div className="relative z-[1] pt-0.5">
        <MilestoneNode state={milestone.state} />
      </div>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-sm font-semibold text-slate-900">{t(milestone.titleKey)}</p>
        <p className={cn("text-xs font-medium", statusTone)}>{statusLine}</p>
      </div>
    </div>
  );
}

function ApprovalSidebar({
  fieldFix,
  approvalHistory,
  isReleased,
  pendingWithLabel,
}: {
  fieldFix: FieldFix;
  currentStep: number | null;
  approvalHistory: ApprovalHistoryEntry[];
  isReleased: boolean;
  pendingWithLabel?: string | null;
}) {
  const { t } = useTranslation();
  /**
   * Pipeline rendered top-to-bottom with **pending steps on top** and completed
   * steps at the bottom, so the next/upcoming actions are immediately visible.
   */
  const milestones = useMemo(
    () => buildPipelineMilestones(fieldFix, approvalHistory).slice().reverse(),
    [fieldFix, approvalHistory],
  );

  return (
    <Card className="overflow-hidden rounded-xl border border-slate-200 shadow-sm">
      <CardHeader className="border-b border-slate-100 bg-slate-50/50 py-2.5 px-4 space-y-1">
        <CardTitle className="text-sm font-bold text-slate-900">{t("fieldFix.detailApprovalStatus")}</CardTitle>
        {pendingWithLabel && isPipelinePendingStatus(fieldFix.status) && !isReleased && (
          <p className="text-xs text-slate-600">
            {t("fieldFix.detailPendingWithAside")} <span className="font-semibold text-slate-800">{pendingWithLabel}</span>
          </p>
        )}
      </CardHeader>
      <CardContent className="pb-4 pt-3">
        <div className="relative space-y-3.5 pl-2">
          <div className="absolute left-[17px] top-3 bottom-3 w-px bg-slate-200" aria-hidden />
          {milestones.map((m) => (
            <PipelineMilestoneRow key={m.key} milestone={m} />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

