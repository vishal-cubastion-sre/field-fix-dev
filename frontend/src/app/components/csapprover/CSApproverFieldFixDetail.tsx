import { useState, useEffect, useMemo, useCallback, Fragment, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { FieldFix } from "../../App";
import { api } from "../../../lib/api";
import type {
  FieldFixPart,
  ApprovalHistoryEntry,
  Region,
  Country,
  RegionReleaseEntry,
  FieldFixDocument,
  DocumentSharePickItem,
} from "../../../lib/api";
import {
  deriveValidRegions,
  resolveRegionIdFromVinRow,
} from "../../utils/csRegionSegregation";
import { useFieldFixApprovalHistory } from "../../../hooks/useFieldFixApprovalHistory";
import { resolveCsDocumentRegionId } from "../../../utils/csDocumentRegion";
import DocumentsTabV2 from "../field-fix/DocumentsTabV2";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Badge } from "../ui/badge";
import { Card, CardContent, CardHeader, CardDescription } from "../ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "../ui/dialog";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";
import { Checkbox } from "../ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../ui/collapsible";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import {
  ArrowLeft,
  History,
  FileDown,
  Loader2,
  FileText,
  Truck,
  Wrench,
  CheckCircle2,
  Send,
  PauseCircle,
  MapPin,
  Upload,
  FileUp,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Archive,
  RotateCcw,
  Eye,
  Sparkles,
  Info,
  Package,
  Bell,
  Check,
  X,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import {
  DocumentPreview,
  StandardVinTable,
  PaginatedStandardVinTable,
  normalizeToStandardVinRow,
  FieldFixPartsPanel,
  FieldFixVehicleDetailPanel,
  CsPipelineMilestoneTimeline,
  FieldFixRegionDocumentCascade,
  FieldFixAdditionalDocumentsPanel,
  ReleaseDocumentsPickDialog,
} from "../field-fix";
import type { WorkProcedure } from "../field-fix";
import { groupPartsIntoKitGroups } from "../field-fix/groupPartsIntoKitGroups";
import { FieldFixOverviewSection } from "../field-fix/FieldFixOverviewSection";
import { mapApiProceduresToWork } from "../field-fix/mapApiProcedures";
import { buildVersionTimeline } from "../field-fix/buildVersionTimeline";
import { VersionHistoryDialog } from "../VersionHistoryDialog";
import { FieldFixVersionViewerDialog } from "../field-fix/FieldFixVersionViewerDialog";
import { cn } from "../ui/utils";
import { SignatureCaptureDialog, type SignatureSubmission } from "../signatures/SignatureCaptureDialog";
import "../../../modules/user-management/styles/Common.css";
import "../CreateFieldFix.css";

interface CSApproverFieldFixDetailProps {
  fieldFix: FieldFix;
  onBack: () => void;
  onRefresh?: () => void;
}

const WIZARD_STEPS = [
  { n: 1, label: "Campaign Information & Vehicle Scope" },
  { n: 2, label: "Parts, VIN and Documents" },
  { n: 3, label: "VIN Validation & Documents" },
  { n: 4, label: "Upload Documents and Release to RO" },
] as const;

function splitChipValues(raw: string | undefined | null): string[] {
  if (!raw?.trim()) return [];
  return raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

type CsDocViewerState =
  | null
  | { kind: "system"; docType: "cover_letter" | "work_order"; regionId?: string }
  | { kind: "vin_list"; regionId?: string }
  | { kind: "uploaded"; doc: FieldFixDocument };

function CompactDocumentCard({
  fileName,
  onView,
  onDownload,
  downloadDisabled,
}: {
  fileName: string;
  onView: () => void;
  onDownload: () => void;
  downloadDisabled?: boolean;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden shadow-sm">
      <div className="flex items-center gap-2 px-2.5 py-2.5">
        <FileText className="h-4 w-4 text-slate-500 shrink-0" aria-hidden />
        <span className="text-xs font-medium text-slate-800 truncate flex-1 min-w-0" title={fileName}>
          {fileName}
        </span>
        <div className="flex items-center gap-0.5 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-7 w-7 border-slate-200 text-slate-600"
            disabled={downloadDisabled}
            onClick={onDownload}
            aria-label={`Download ${fileName}`}
          >
            <FileDown className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-7 w-7 border-red-200 text-[#D80C0C] hover:bg-red-50"
            onClick={onView}
            aria-label={`View ${fileName}`}
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}

function ReviewSurface({
  title,
  subtitle,
  action,
  children,
  className,
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-[14px] border border-[#E6EAF0] bg-white shadow-[0_1px_3px_rgba(16,24,40,0.06)]", className)}>
      {(title || subtitle || action) && (
        <div className="flex flex-col gap-3 border-b border-[#EEF2F6] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            {title ? <h2 className="text-[13px] font-semibold text-[#344054]">{title}</h2> : null}
            {subtitle ? <p className="mt-1 text-xs text-[#667085]">{subtitle}</p> : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

function ReviewStatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-[#E6EAF0] bg-[#FCFCFD] px-4 py-3 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium text-[#667085]">{label}</p>
          <div className="mt-1 text-[22px] font-semibold leading-7 text-[#101828]">{value}</div>
        </div>
        {icon ? (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#D80C0C] shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
            {icon}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function CSApproverFieldFixDetail({ fieldFix, onBack, onRefresh }: CSApproverFieldFixDetailProps) {
  const navigate = useNavigate();
  const procedures: WorkProcedure[] = useMemo(
    () => mapApiProceduresToWork(fieldFix.procedures),
    [fieldFix.procedures]
  );

  const defaultOverrides = useMemo(() => {
    const ov = fieldFix.csOverrides || {};
    return {
      plannedOemPartsCost: ov.plannedOemPartsCost ?? fieldFix.plannedOemPartsCost ?? "",
      plannedLabourCost: ov.plannedLabourCost ?? fieldFix.plannedLabourCost ?? "",
      plannedNonOemCost: ov.plannedNonOemCost ?? fieldFix.plannedNonOemCost ?? "",
      plannedServicesCost: ov.plannedServicesCost ?? fieldFix.plannedServicesCost ?? "",
      laborHours: ov.laborHours ?? fieldFix.laborHours ?? "",
      workSummary: ov.workSummary ?? fieldFix.workSummary ?? "",
      workDescription: ov.workDescription ?? (fieldFix.workDescription?.trim() || procedures.map(p => p.description).find(Boolean) || ""),
      remarks: ov.remarks ?? fieldFix.remarks ?? "",
    };
    // Use primitive dependencies to prevent infinite loops if fieldFix object reference changes but values stay same
  }, [
    fieldFix.csOverrides,
    fieldFix.plannedOemPartsCost,
    fieldFix.plannedLabourCost,
    fieldFix.plannedNonOemCost,
    fieldFix.plannedServicesCost,
    fieldFix.laborHours,
    fieldFix.workSummary,
    fieldFix.workDescription,
    fieldFix.remarks,
    procedures
  ]);

  const [docOverrides, setDocOverrides] = useState(defaultOverrides);

  // Sync state with upstream changes only if defaultOverrides actually changes
  useEffect(() => {
    setDocOverrides(prev => {
      // Deep compare or just trust useMemo with primitive deps
      return defaultOverrides;
    });
  }, [defaultOverrides]);

  const updateOverride = (field: string, value: string) => {
    setDocOverrides(prev => ({ ...prev, [field]: value }));
  };

  const handleSaveOverrides = async () => {
    setActionLoading(true);
    try {
      await api.fieldFixes.update(fieldFix.id, { csOverrides: docOverrides });
      toast.success("Overrides saved successfully for document generation");
      onRefresh?.();
    } catch (e) {
      toast.error("Failed to save overrides");
    } finally {
      setActionLoading(false);
    }
  };

  const isFieldModified = (field: keyof typeof docOverrides) => {
    const current = docOverrides[field];
    const original = field === 'workDescription' 
      ? (fieldFix.workDescription?.trim() || procedures.map(p => p.description).find(Boolean) || "")
      : (fieldFix[field as keyof FieldFix] ?? "");
    
    return String(current ?? "").trim() !== String(original ?? "").trim();
  };

  const hasAnyOverrides = Object.keys(docOverrides).some(k => isFieldModified(k as any));
  const [wizardStep, setWizardStep] = useState(1);
  const [csDocViewer, setCsDocViewer] = useState<CsDocViewerState>(null);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [viewingVersion, setViewingVersion] = useState<string | null>(null);
  const [parts, setParts] = useState<FieldFixPart[]>([]);
  const [partsLoading, setPartsLoading] = useState(false);
  const { approvalHistory, fetchApprovalHistory } = useFieldFixApprovalHistory(fieldFix?.id);
  const [actionLoading, setActionLoading] = useState(false);
  const [showHoldModal, setShowHoldModal] = useState(false);
  const [holdRemarks, setHoldRemarks] = useState("");
  const [regions, setRegions] = useState<Region[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [regionsLoading, setRegionsLoading] = useState(false);
  const [regionReleases, setRegionReleases] = useState<RegionReleaseEntry[]>([]);
  const [documentReadyRegions, setDocumentReadyRegions] = useState<Set<string>>(new Set());
  const [releasedToApproverRegions, setReleasedToApproverRegions] = useState<Set<string>>(new Set());
  const [releasedToRoRegions, setReleasedToRoRegions] = useState<Set<string>>(new Set());
  const [showCreateUploadModal, setShowCreateUploadModal] = useState(false);
  const [selectedRegionForDocs, setSelectedRegionForDocs] = useState<Region | null>(null);
  const [generateDocsLoading, setGenerateDocsLoading] = useState(false);
  const [showDocPreviewConfirm, setShowDocPreviewConfirm] = useState(false);
  const [regionForPreviewConfirm, setRegionForPreviewConfirm] = useState<Region | null>(null);
  const [csGenPreviewDocTab, setCsGenPreviewDocTab] = useState<"cover_letter" | "work_order" | "vin_list">("cover_letter");
  const [uploadedDocs, setUploadedDocs] = useState<FieldFixDocument[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [includeVinInCoverLetter, setIncludeVinInCoverLetter] = useState(false);
  const [includeMarketInCoverLetter, setIncludeMarketInCoverLetter] = useState(false);
  const [vinAccordionOpen, setVinAccordionOpen] = useState(true);
  const [vinPage, setVinPage] = useState(1);
  const vinPageSize = 10;
  const [regionVinPages, setRegionVinPages] = useState<Record<string, number>>({});
  const [step3RegionAccordionId, setStep3RegionAccordionId] = useState<string | null>(null);
  const [step4OpenRegionId, setStep4OpenRegionId] = useState<string | null>(null);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [returnRemarks, setReturnRemarks] = useState("");
  const [returnLoading, setReturnLoading] = useState(false);
  const [showReturnToQmCreatorModal, setShowReturnToQmCreatorModal] = useState(false);
  const [qmCreatorReturnRemarks, setQmCreatorReturnRemarks] = useState("");
  const [showArchiveDialog, setShowArchiveDialog] = useState(false);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [showCsSignatureDialog, setShowCsSignatureDialog] = useState(false);
  const [csApproving, setCsApproving] = useState(false);
  const [falconBusy, setFalconBusy] = useState(false);
  const [showKitPartsPreview, setShowKitPartsPreview] = useState(false);
  const [kitPartsPreviewSearch, setKitPartsPreviewSearch] = useState("");
  const [kitPartsPreviewPage, setKitPartsPreviewPage] = useState(1);
  const [expandedKitPreviewIds, setExpandedKitPreviewIds] = useState<Set<string>>(new Set());
  const kitPartsPreviewPageSize = 10;
  const [showReleaseRcModal, setShowReleaseRcModal] = useState(false);
  const [releaseRcRegion, setReleaseRcRegion] = useState<Region | null>(null);
  const [releaseRcPickLoading, setReleaseRcPickLoading] = useState(false);
  const [releaseRcPickItems, setReleaseRcPickItems] = useState<DocumentSharePickItem[]>([]);
  const [releaseRcDefaultIds, setReleaseRcDefaultIds] = useState<string[]>([]);

  const wscCodesList = useMemo(() => {
    return fieldFix.wscCode
      ? splitChipValues(fieldFix.wscCode)
      : [];
  }, [fieldFix.wscCode]);

  const validRegions = useMemo(
    () =>
      deriveValidRegions({
        regions,
        vinAffectedRegionIds: fieldFix.vinAffectedRegionIds,
        vinRows: fieldFix.vinRows,
        countries,
      }),
    [regions, fieldFix.vinAffectedRegionIds, fieldFix.vinRows, countries],
  );

  const applyRegionReleaseList = useCallback((list: RegionReleaseEntry[]) => {
    const l = Array.isArray(list) ? list : [];
    setRegionReleases(l);
    const docsReady = new Set<string>();
    const releasedToApprover = new Set<string>();
    const releasedToRc = new Set<string>();
    l.forEach((r) => {
      if (r.documents_generated_at) docsReady.add(r.region_id);
      if (r.released_to_cs_approver_at) releasedToApprover.add(r.region_id);
      if (r.released_to_rc_at) releasedToRc.add(r.region_id);
    });
    setDocumentReadyRegions(docsReady);
    setReleasedToApproverRegions(releasedToApprover);
    setReleasedToRoRegions(releasedToRc);
  }, []);

  /** CS Approver only works regions CS HQ explicitly released to them. */
  const step4DisplayRegions = useMemo(() => {
    const byId = new Map<string, Region>();
    for (const row of regionReleases) {
      if (!row.released_to_cs_approver_at) continue;
      const reg =
        regions.find((rg) => rg.id === row.region_id) ??
        validRegions.find((rg) => rg.id === row.region_id);
      if (reg) byId.set(reg.id, reg);
    }
    return [...byId.values()];
  }, [regionReleases, regions, validRegions]);

  useEffect(() => {
    if (!fieldFix?.id || fieldFix.partsNotApplicable) return;
    setPartsLoading(true);
    api.parts.getByFieldFix(fieldFix.id).then(setParts).catch(() => setParts([])).finally(() => setPartsLoading(false));
  }, [fieldFix?.id, fieldFix?.partsNotApplicable]);

  useEffect(() => {
    if (!fieldFix?.id) return;
    api.fieldFixes
      .getRegionReleases(fieldFix.id)
      .then(applyRegionReleaseList)
      .catch(() => {
        applyRegionReleaseList([]);
      });
  }, [fieldFix?.id, fieldFix, applyRegionReleaseList]);

  useEffect(() => {
    setRegionsLoading(true);
    Promise.all([api.master.getRegions(), api.master.getCountries()])
      .then(([regs, ctr]) => {
        setRegions(regs);
        setCountries(ctr);
      })
      .catch(() => {
        setRegions([]);
        setCountries([]);
      })
      .finally(() => setRegionsLoading(false));
  }, []);

  useEffect(() => {
    if (!fieldFix?.id) return;
    setDocsLoading(true);
    api.fieldFixes.listDocuments(fieldFix.id)
      .then((docs) => setUploadedDocs(Array.isArray(docs) ? docs : []))
      .catch(() => setUploadedDocs([]))
      .finally(() => setDocsLoading(false));
  }, [fieldFix?.id]);

  useEffect(() => {
    if (["pending_rc", "pending_gd", "released", "pending_cs_approval"].includes(fieldFix.status)) {
      setWizardStep(4);
    }
  }, [fieldFix.status]);



  const documentPreviewData = useMemo(
    () => ({
      name: fieldFix.name,
      wscCode: fieldFix.wscCode,
      ffQmCodeNumber: fieldFix.qmCode,
      regionName: fieldFix.regionCenter,
      regionCode: fieldFix.regionCode,
      vehicleCategory: fieldFix.vehicleCategory,
      vehicleModelName: fieldFix.vehicleModelName || "—",
      aggregateName: fieldFix.aggregate,
      laborHours: docOverrides.laborHours ?? fieldFix.laborHours,
      totalVINs: fieldFix.totalVINs,
      budgetAllocated: fieldFix.budgetAllocated,
      cftNumber: fieldFix.cftNumber,
      cftType: fieldFix.cftType,
      workSummary: docOverrides.workSummary || fieldFix.workSummary,
      workDescription: docOverrides.workDescription || fieldFix.workDescription,
      qmReleaseDate: fieldFix.qmReleaseDate,
      targetEndDate: fieldFix.targetDate,
      campaignType: fieldFix.campaignType,
      mftbcAccountingOrder: fieldFix.mftbcAccountingOrder,
    }),
    [fieldFix, docOverrides],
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

  const standardVinRows = useMemo(() => {
    const raw = Array.isArray(fieldFix.vinRows) ? fieldFix.vinRows : [];
    return raw.map((v: Record<string, unknown>) =>
      normalizeToStandardVinRow(v, { defaultCountry: fieldFix.countryName }),
    );
  }, [fieldFix.vinRows, fieldFix.countryName]);

  const vinRowsByRegionId = useMemo(() => {
    const raw = Array.isArray(fieldFix.vinRows) ? fieldFix.vinRows : [];
    const map = new Map<string, ReturnType<typeof normalizeToStandardVinRow>[]>();
    for (const v of raw) {
      const rec = v as Record<string, unknown>;
      const std = normalizeToStandardVinRow(rec, { defaultCountry: fieldFix.countryName });
      const rid = resolveRegionIdFromVinRow(rec, countries);
      if (!rid) continue;
      if (!map.has(rid)) map.set(rid, []);
      map.get(rid)!.push(std);
    }
    return map;
  }, [fieldFix.vinRows, fieldFix.countryName, countries]);

  const uniqueCountries = useMemo(() => {
    const s = new Set<string>();
    standardVinRows.forEach((r) => {
      if (r.country && r.country !== "—") s.add(r.country);
    });
    if (s.size === 0 && fieldFix.countryName) s.add(fieldFix.countryName);
    return [...s];
  }, [standardVinRows, fieldFix.countryName]);

  const vinTotalPages = Math.max(1, Math.ceil(standardVinRows.length / vinPageSize));
  const vinSlice = useMemo(() => {
    const start = (vinPage - 1) * vinPageSize;
    return standardVinRows.slice(start, start + vinPageSize);
  }, [standardVinRows, vinPage, vinPageSize]);

  useEffect(() => {
    if (vinPage > vinTotalPages) {
      setVinPage(vinTotalPages);
    }
  }, [vinPage, vinTotalPages]);

  useEffect(() => {
    setRegionVinPages((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const reg of validRegions) {
        const count = vinRowsByRegionId.get(reg.id)?.length ?? 0;
        const totalPages = Math.max(1, Math.ceil(count / vinPageSize));
        const current = next[reg.id] ?? 1;
        if (current > totalPages) {
          next[reg.id] = totalPages;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [validRegions, vinRowsByRegionId, vinPageSize]);

  const setRegionVinPage = useCallback((regionId: string, page: number) => {
    setRegionVinPages((prev) => ({ ...prev, [regionId]: page }));
  }, []);

  const getStatusColor = (status: string): "released" | "pending" | "draft" | "returned" | "onHold" | "default" => {
    switch (status) {
      case "released": return "released";
      case "pending_cshq":
      case "pending_cs_approval":
      case "pending_rc":
      case "pending_gd": return "pending";
      case "hold": return "onHold";
      default: return "default";
    }
  };

  const getStatusLabel = (status: string) => {
    if (status === "pending_cshq" && fieldFix.csApproverSignedOff) {
      return "CS SIGNED OFF";
    }
    return status.replace(/_/g, " ").toUpperCase();
  };

  const isNewFromQm = fieldFix.status === "pending_cshq";
  const isInProgress = ["pending_rc", "pending_gd"].includes(fieldFix.status);
  const canEditFlow =
    (isNewFromQm || isInProgress || fieldFix.status === "hold" || fieldFix.status === "pending_cs_approval") &&
    fieldFix.status !== "released";
  const canReturnOrArchive = fieldFix.status === "pending_cshq";
  const canReturnToQmCreator = fieldFix.status === "pending_cs_approval";
  const canCsApproverSignOff = fieldFix.status === "pending_cs_approval";
  const csSignOff = fieldFix.csApproverSignedOff === true;

  const handleCsApproveWithSignature = async (signature: SignatureSubmission) => {
    if (!canCsApproverSignOff) return;
    setCsApproving(true);
    try {
      await api.fieldFixes.csApprove(fieldFix.id, { remarks: "", signature });
      setShowCsSignatureDialog(false);
      toast.success("CS approval recorded with signature");
      fetchApprovalHistory();
      onRefresh?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "CS approve failed";
      toast.error(msg);
      throw e;
    } finally {
      setCsApproving(false);
    }
  };

  // Auto-select a region when entering step 4 or when the released-region list changes.
  // Do not re-open when the user collapses the accordion (step4OpenRegionId → null).
  useEffect(() => {
    if (wizardStep !== 4 || step4DisplayRegions.length === 0) return;
    setStep4OpenRegionId((prev) => {
      if (prev && step4DisplayRegions.some((r) => r.id === prev)) return prev;
      return step4DisplayRegions[0].id;
    });
  }, [wizardStep, step4DisplayRegions]);

  const toggleKitPreviewExpand = (id: string) => {
    setExpandedKitPreviewIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };


  const handleCreateUploadDone = () => {
    if (selectedRegionForDocs) {
      setDocumentReadyRegions((prev) => new Set(prev).add(selectedRegionForDocs.id));
      setSelectedRegionForDocs(null);
      setShowCreateUploadModal(false);
    }
  };

  const openCreateUploadModal = (region: Region) => {
    setSelectedRegionForDocs(region);
    setShowCreateUploadModal(true);
  };

  const handleGenerateRegionDocs = async (region?: Region | null) => {
    const target = region ?? selectedRegionForDocs;
    if (!target) return;
    if (region) setSelectedRegionForDocs(region);
    setGenerateDocsLoading(true);
    try {
      await new Promise((r) => setTimeout(r, 600));
      setRegionForPreviewConfirm(target);
      setCsGenPreviewDocTab("cover_letter");
      setShowDocPreviewConfirm(true);
    } catch (e) {
      console.error("Generate region docs failed", e);
    } finally {
      setGenerateDocsLoading(false);
    }
  };

  const handleConfirmDocumentsGenerated = async () => {
    if (!fieldFix?.id || !regionForPreviewConfirm) return;
    setGenerateDocsLoading(true);
    try {
      await api.fieldFixes.generateRegionalDocuments(fieldFix.id, regionForPreviewConfirm.id, {
        includeVinList: includeVinInCoverLetter,
        includeMarketName: includeMarketInCoverLetter,
      });
      await api.fieldFixes.upsertRegionRelease(fieldFix.id, { region_id: regionForPreviewConfirm.id, documents_generated_at: true });
      const list = await api.fieldFixes.getRegionReleases(fieldFix.id);
      applyRegionReleaseList(list);
      setShowDocPreviewConfirm(false);
      setRegionForPreviewConfirm(null);
      setShowCreateUploadModal(false);
      setSelectedRegionForDocs(null);
      toast.success("Document generated successfully");
    } catch (e) {
      console.error("Confirm documents failed", e);
      toast.error("Could not save generated documents");
    } finally {
      setGenerateDocsLoading(false);
    }
  };

  const openReleaseToRcModal = async (region: Region) => {
    setReleaseRcRegion(region);
    setShowReleaseRcModal(true);
    setReleaseRcPickLoading(true);
    try {
      const pick = await api.fieldFixes.getCsRcSharePicklist(fieldFix.id, region.id);
      setReleaseRcPickItems(pick.items || []);
      setReleaseRcDefaultIds(
        pick.default_selected_ids?.length
          ? pick.default_selected_ids
          : (pick.items || []).filter((i) => i.selected).map((i) => i.id),
      );
    } catch (e) {
      console.error("Load RC share picklist failed", e);
      toast.error("Could not load documents for release");
      setShowReleaseRcModal(false);
    } finally {
      setReleaseRcPickLoading(false);
    }
  };

  const handleConfirmReleaseToRc = async (documentIds: string[]) => {
    if (!releaseRcRegion) return;
    setActionLoading(true);
    try {
      await api.fieldFixes.shareDocumentsToRc(fieldFix.id, releaseRcRegion.id, documentIds);
      const list = await api.fieldFixes.getRegionReleases(fieldFix.id);
      applyRegionReleaseList(list);
      setShowReleaseRcModal(false);
      setReleaseRcRegion(null);
      fetchApprovalHistory();
      onRefresh?.();
      toast.success("Released to RO with selected documents");
    } catch (e) {
      console.error("Release to RO failed", e);
      const msg = e instanceof Error ? e.message : "Release to RO failed";
      toast.error(msg);
    } finally {
      setActionLoading(false);
    }
  };

  const handlePutOnHold = async () => {
    setActionLoading(true);
    try {
      await api.fieldFixes.update(fieldFix.id, { status: "hold", remarks: holdRemarks });
      setShowHoldModal(false);
      setHoldRemarks("");
      fetchApprovalHistory();
      onRefresh?.();
      toast.success("Field fix put on hold");
    } catch (e) {
      console.error("Put on hold failed", e);
      toast.error("Could not put on hold");
    } finally {
      setActionLoading(false);
    }
  };

  const csDocumentRegionId = useMemo(
    () =>
      resolveCsDocumentRegionId({
        selectedRegion: selectedRegionForDocs,
        openRegionId: step4OpenRegionId ?? regionForPreviewConfirm?.id ?? null,
        validRegions: step4DisplayRegions,
        documentReadyRegionIds: documentReadyRegions,
      }),
    [
      selectedRegionForDocs,
      step4OpenRegionId,
      regionForPreviewConfirm,
      step4DisplayRegions,
      documentReadyRegions,
    ],
  );

  const activeCsDocumentRegionId = useMemo(() => {
    if (csDocViewer && csDocViewer.kind !== "uploaded" && csDocViewer.regionId) {
      return csDocViewer.regionId;
    }
    return csDocumentRegionId;
  }, [csDocViewer, csDocumentRegionId]);

  const handleDownload = async (
    type: "cover_letter" | "work_order" | "vin_list",
    regionIdOverride?: string,
  ) => {
    const regionId = regionIdOverride ?? activeCsDocumentRegionId;
    if (!regionId && step4DisplayRegions.length > 1) {
      toast.error(
        "Select a region in Document Preferences (or open a region in the workflow) before downloading regional documents.",
      );
      return;
    }
    try {
      await api.fieldFixes.downloadDocumentToFile(fieldFix.id, type, {
        regionId: regionId ?? undefined,
      });
    } catch (err) {
      console.error("Document download failed", err);
      toast.error("Could not download document");
    }
  };

  const handleReturnToQm = async () => {
    const r = returnRemarks.trim();
    if (!r) {
      toast.error("Remarks are required");
      return;
    }
    setReturnLoading(true);
    try {
      await api.fieldFixes.update(fieldFix.id, {
        status: "pending_cshq",
        reason_for_return: r,
        remarks: r,
      });
      setShowReturnModal(false);
      setReturnRemarks("");
      fetchApprovalHistory();
      onRefresh?.();
      toast.success("Returned to CS-HQ");
      onBack();
    } catch (e) {
      console.error("Return to QM failed", e);
      toast.error("Could not return to QM");
    } finally {
      setReturnLoading(false);
    }
  };

  const handleReturnToQmCreatorFromCsApprover = async () => {
    const r = qmCreatorReturnRemarks.trim();
    if (!r) {
      toast.error("Remarks are required");
      return;
    }
    setReturnLoading(true);
    try {
      await api.fieldFixes.csReturn(fieldFix.id, { remarks: r });
      setShowReturnToQmCreatorModal(false);
      setQmCreatorReturnRemarks("");
      fetchApprovalHistory();
      onRefresh?.();
      toast.success("Returned to QM creator");
      onBack();
    } catch (e) {
      console.error("Return to QM creator failed", e);
      const msg = e instanceof Error ? e.message : "Could not return to QM creator";
      toast.error(msg);
    } finally {
      setReturnLoading(false);
    }
  };

  const handleArchive = async () => {
    setArchiveLoading(true);
    try {
      await api.fieldFixes.update(fieldFix.id, { status: "archived" });
      setShowArchiveDialog(false);
      fetchApprovalHistory();
      onRefresh?.();
      toast.success("Field fix archived");
      onBack();
    } catch (e) {
      console.error("Archive failed", e);
      toast.error("Could not archive");
    } finally {
      setArchiveLoading(false);
    }
  };

  const handleSyncFalconClick = useCallback(async () => {
    setFalconBusy(true);
    try {
      const res = await api.fieldFixes.syncFalconById(fieldFix.id);
      onRefresh?.();
      toast.success(
        res.message ||
          (res.falcon_sync as { isResync?: boolean })?.isResync
            ? "Field fix re-synced to Falcon"
            : "Field fix synced to Falcon"
      );
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Falcon sync failed";
      toast.error(msg);
    } finally {
      setFalconBusy(false);
    }
  }, [fieldFix.id, onRefresh]);

  /** Finish wizard without leaving field fix detail (do not use header/list back navigation). */
  const handleWizardDone = () => {
    void onRefresh?.();
  };

  const handleSaveDraftClick = () => {
    toast.success("Draft preferences saved");
  };


  const kitPartGroups = useMemo(() => groupPartsIntoKitGroups(parts), [parts]);

  const filteredKitGroupsPreview = useMemo(() => {
    const q = kitPartsPreviewSearch.trim().toLowerCase();
    if (!q) return kitPartGroups;
    return kitPartGroups.filter(
      (g) =>
        g.kit.part_number.toLowerCase().includes(q) ||
        (g.kit.description || "").toLowerCase().includes(q) ||
        g.children.some(
          (c) =>
            c.part_number.toLowerCase().includes(q) ||
            (c.description || "").toLowerCase().includes(q),
        ),
    );
  }, [kitPartGroups, kitPartsPreviewSearch]);

  const kitPreviewTotal = filteredKitGroupsPreview.length;
  const kitPreviewMaxPage = Math.max(1, Math.ceil(kitPreviewTotal / kitPartsPreviewPageSize) || 1);
  const paginatedKitPreviewGroups = useMemo(() => {
    const start = (kitPartsPreviewPage - 1) * kitPartsPreviewPageSize;
    return filteredKitGroupsPreview.slice(start, start + kitPartsPreviewPageSize);
  }, [filteredKitGroupsPreview, kitPartsPreviewPage, kitPartsPreviewPageSize]);

  useEffect(() => {
    setKitPartsPreviewPage(1);
  }, [kitPartsPreviewSearch]);

  useEffect(() => {
    if (kitPartsPreviewPage > kitPreviewMaxPage) {
      setKitPartsPreviewPage(kitPreviewMaxPage);
    }
  }, [kitPreviewMaxPage, kitPartsPreviewPage]);

  const stepMeta = WIZARD_STEPS[wizardStep - 1];

  return (
    <div
      className="w-full px-3 pb-6 pt-2 animate-in fade-in duration-300 sm:px-4 lg:px-6"
      data-figma-flow="cshq-wizard-1571-24768_1586-36560"
    >
      <div className="w-full rounded-[18px] border border-[#E6EAF0] bg-white p-5 shadow-[0_10px_30px_rgba(16,24,40,0.06)] sm:p-6">
        <header className="mb-6 border-b border-[#EEF2F6] pb-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <Button
                variant="ghost"
                size="sm"
                onClick={onBack}
                className="mb-3 h-auto pl-0 text-[12px] font-medium text-[#D80C0C] hover:bg-transparent hover:text-[#B0000C]"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to List
              </Button>
              <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-[#1D2939]">
                Review and Update Field Fix Details
              </h1>
              <p className="mt-1 text-[16px] font-medium text-[#344054]">
                {stepMeta.label}{" "}
                <span className="text-[12px] font-normal text-[#98A2B3]">(step {wizardStep} of 4)</span>
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Badge variant={getStatusColor(fieldFix.status)} className="h-6 rounded-full px-3 text-[10px] font-semibold uppercase tracking-[0.08em]">
                  {getStatusLabel(fieldFix.status)}
                </Badge>
                <span className="max-w-[320px] truncate text-sm font-medium text-[#475467]">{fieldFix.name}</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                variant="outline"
                size="icon"
                className="h-9 w-9 rounded-[10px] border-[#D0D5DD] text-[#667085]"
                aria-label="Notifications"
                onClick={() => navigate(`/field-fixes/${fieldFix.id}/notifications`)}
              >
                <Bell className="h-4 w-4" />
              </Button>
              {fieldFix.status !== "draft" && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 rounded-[10px] border-[#D0D5DD] px-3 text-[#475467]"
                  onClick={() => setShowVersionHistory(true)}
                >
                  <History className="h-4 w-4 mr-2" />
                  Version {displayVersionLabel}
                </Button>
              )}
              {hasAnyOverrides && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 rounded-[10px] bg-orange-50 border-orange-200 text-orange-700 hover:bg-orange-100 shadow-sm transition-all"
                  onClick={handleSaveOverrides}
                  disabled={actionLoading}
                >
                  {actionLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Sparkles className="h-4 w-4 mr-2" />}
                  Save Overrides
                </Button>
              )}
              {canCsApproverSignOff && (
                <Button
                  size="sm"
                  className="h-10 gap-2 rounded-lg bg-emerald-600 px-6 font-medium text-white hover:bg-emerald-700"
                  onClick={() => setShowCsSignatureDialog(true)}
                  disabled={csApproving}
                >
                  {csApproving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Check className="h-4 w-4 mr-2" />}
                  Approve & sign
                </Button>
              )}
              {canReturnToQmCreator && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-10 gap-2 rounded-lg !border !border-slate-800 !bg-white px-6 font-medium !text-slate-900 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:!bg-slate-50"
                  onClick={() => setShowReturnToQmCreatorModal(true)}
                  disabled={returnLoading}
                >
                  <RotateCcw className="h-4 w-4 mr-2" />
                  Return to QM creator
                </Button>
              )}
              {canReturnOrArchive && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 rounded-[10px] border-[#D0D5DD] px-3 text-[#475467]"
                    onClick={() => setShowArchiveDialog(true)}
                  >
                    <Archive className="h-4 w-4 mr-2" />
                    Archive
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-10 gap-2 rounded-lg !border !border-[#D80C0C] !bg-white px-6 font-medium !text-[#D80C0C] shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:!border-[#D80C0C] hover:!bg-[#FFF3F3] hover:!text-[#D80C0C]"
                    onClick={() => setShowReturnModal(true)}
                  >
                    <RotateCcw className="h-4 w-4 mr-2" />
                    Return to CS-HQ
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className="mt-5 flex gap-2" role="progressbar" aria-valuenow={wizardStep} aria-valuemin={1} aria-valuemax={4}>
            {WIZARD_STEPS.map((s) => (
              <div
                key={s.n}
                className={cn(
                  "h-[4px] flex-1 rounded-full transition-colors",
                  wizardStep >= s.n ? "bg-[#D80C0C]" : "bg-[#E4E7EC]",
                )}
              />
            ))}
          </div>
        </header>

        {fieldFix.status === "pending_cs_approval" && (
          <div className="mb-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-950">
            <Info className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" />
            <div>
              <p className="font-semibold">CS Approver review</p>
              <p className="text-amber-900/90 mt-0.5">
                This field fix is waiting for your review. Verify or override details, regenerate regional documents if needed, then use <strong className="text-amber-950">Release to RO</strong> per region when ready.
              </p>
            </div>
          </div>
        )}

        {fieldFix.status === "pending_cshq" && !csSignOff && (
          <div className="mb-5 rounded-xl border border-[#E4E7EC] bg-[#F8FAFC] px-4 py-3 text-sm text-slate-700">
            Complete all steps, then use <strong className="text-slate-900">Release to CS-HQ Approval</strong> on the final step before you can release regions to RO.
          </div>
        )}

        {/* Step 1 — Figma 1571:24768 */}
        {wizardStep === 1 && (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_280px]" data-figma="1571-24768">
            <div className="space-y-4">
              <ReviewSurface>
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
                  <div className="rounded-[14px] border border-[#E6EAF0] bg-[#FCFCFD] p-4">
                    <p className="text-[13px] font-semibold text-[#344054]">General Information</p>
                    <div className="mt-3 divide-y divide-[#EEF2F6]">
                      <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-3">
                        <span className="text-[11px] font-medium text-[#667085]">Accounting Order No.</span>
                        <span className="text-sm font-medium text-[#101828]">{fieldFix.mftbcAccountingOrder ?? "—"}</span>
                      </div>
                      <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-3">
                        <span className="text-[11px] font-medium text-[#667085]">WSC Codes</span>
                        <div className="flex flex-wrap gap-1.5">
                          {wscCodesList.length > 0 ? (
                            wscCodesList.map((code) => (
                              <Badge key={code} variant="secondary" className="rounded-md border border-[#EAECF0] bg-white px-2 py-0.5 text-[11px] font-normal text-[#344054]">
                                {code}
                              </Badge>
                            ))
                          ) : (
                            <span className="text-sm text-[#101828]">—</span>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-3">
                        <span className="text-[11px] font-medium text-[#667085]">Region</span>
                        <div className="flex flex-wrap gap-1.5">
                          {validRegions.length > 0 ? (
                            validRegions.map((region) => (
                              <Badge key={region.id} variant="secondary" className="rounded-md border border-[#EAECF0] bg-white px-2 py-0.5 text-[11px] font-normal text-[#344054]">
                                {region.name}
                              </Badge>
                            ))
                          ) : fieldFix.regionCenter ? (
                            <Badge variant="secondary" className="rounded-md border border-[#EAECF0] bg-white px-2 py-0.5 text-[11px] font-normal text-[#344054]">
                              {fieldFix.regionCenter}
                            </Badge>
                          ) : (
                            <span className="text-sm text-[#101828]">—</span>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-3">
                        <span className="text-[11px] font-medium text-[#667085]">Segment Code</span>
                        <span className="text-sm font-medium text-[#101828]">{fieldFix.qmCode || "—"}</span>
                      </div>
                      <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-3">
                        <span className="text-[11px] font-medium text-[#667085]">Severity</span>
                        <div>
                          <Badge className="rounded-full border-0 bg-[#F04438] px-2.5 py-1 text-[11px] font-semibold text-white">
                            {fieldFix.severity || "—"}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-[14px] border border-[#E6EAF0] bg-[#FCFCFD] p-4">
                    <p className="text-[13px] font-semibold text-[#344054]">Technical Information</p>
                    <div className="mt-3 divide-y divide-[#EEF2F6]">
                      <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-3">
                        <span className="text-[11px] font-medium text-[#667085]">CFT Number</span>
                        <span className="text-sm font-medium text-[#101828]">{fieldFix.cftNumber ?? "—"}</span>
                      </div>
                      <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-3">
                        <span className="text-[11px] font-medium text-[#667085]">CFT Team</span>
                        <span className="text-sm font-medium text-[#101828]">{fieldFix.cftType ?? "—"}</span>
                      </div>
                      <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-3">
                        <span className="text-[11px] font-medium text-[#667085]">Manufacturer key</span>
                        <span className="text-sm font-medium text-[#101828]">{fieldFix.manufacturerKey ?? "—"}</span>
                      </div>
                      <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-3">
                        <span className="flex items-center text-[11px] font-medium text-[#667085] self-center">
                          Parts Cost
                          {isFieldModified('plannedOemPartsCost') && (
                            <Badge variant="outline" className="ml-2 bg-orange-50 text-orange-600 border-orange-200 text-[9px] px-1.5 h-4 font-bold uppercase shrink-0">Modified</Badge>
                          )}
                        </span>
                        <Input value={docOverrides.plannedOemPartsCost?.toString() || ""} onChange={e => updateOverride('plannedOemPartsCost', e.target.value)} className="h-8 max-w-[200px]" />
                      </div>
                      <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-3">
                        <span className="flex items-center text-[11px] font-medium text-[#667085] self-center">
                          Labor Cost
                          {isFieldModified('plannedLabourCost') && (
                            <Badge variant="outline" className="ml-2 bg-orange-50 text-orange-600 border-orange-200 text-[9px] px-1.5 h-4 font-bold uppercase shrink-0">Modified</Badge>
                          )}
                        </span>
                        <Input value={docOverrides.plannedLabourCost?.toString() || ""} onChange={e => updateOverride('plannedLabourCost', e.target.value)} className="h-8 max-w-[200px]" />
                      </div>
                      <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-3">
                        <span className="flex items-center text-[11px] font-medium text-[#667085] self-center">
                          Non OEM Parts Cost
                          {isFieldModified('plannedNonOemCost') && (
                            <Badge variant="outline" className="ml-2 bg-orange-50 text-orange-600 border-orange-200 text-[9px] px-1.5 h-4 font-bold uppercase shrink-0">Modified</Badge>
                          )}
                        </span>
                        <Input value={docOverrides.plannedNonOemCost?.toString() || ""} onChange={e => updateOverride('plannedNonOemCost', e.target.value)} className="h-8 max-w-[200px]" />
                      </div>
                      <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-3">
                        <span className="flex items-center text-[11px] font-medium text-[#667085] self-center">
                          Service Cost
                          {isFieldModified('plannedServicesCost') && (
                            <Badge variant="outline" className="ml-2 bg-orange-50 text-orange-600 border-orange-200 text-[9px] px-1.5 h-4 font-bold uppercase shrink-0">Modified</Badge>
                          )}
                        </span>
                        <Input value={docOverrides.plannedServicesCost?.toString() || ""} onChange={e => updateOverride('plannedServicesCost', e.target.value)} className="h-8 max-w-[200px]" />
                      </div>
                      <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-3">
                        <span className="text-[11px] font-medium text-[#667085]">Aggregate</span>
                        <span className="text-sm font-medium text-[#101828]">{fieldFix.aggregate || "—"}</span>
                      </div>
                      <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-3">
                        <span className="text-[11px] font-medium text-[#667085]">Sub Aggregate</span>
                        <span className="text-sm font-medium text-[#101828]">{fieldFix.subAggregate || "—"}</span>
                      </div>
                      <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-3">
                        <span className="text-[11px] font-medium text-[#667085]">No. of Working Steps</span>
                        <span className="text-sm font-medium text-[#101828]">{procedures.length}</span>
                      </div>
                      <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 py-3">
                        <span className="flex items-center text-[11px] font-medium text-[#667085] self-center">
                          Labor Hours
                          {isFieldModified('laborHours') && (
                            <Badge variant="outline" className="ml-2 bg-orange-50 text-orange-600 border-orange-200 text-[9px] px-1.5 h-4 font-bold uppercase shrink-0">Modified</Badge>
                          )}
                        </span>
                        <Input value={docOverrides.laborHours?.toString() || ""} onChange={e => updateOverride('laborHours', e.target.value)} className="h-8 max-w-[200px]" />
                      </div>
                    </div>
                    {!fieldFix.partsNotApplicable && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="border-red-200 text-red-700 hover:bg-red-50 shrink-0 mt-4"
                        onClick={() => {
                          setKitPartsPreviewPage(1);
                          setShowKitPartsPreview(true);
                        }}
                      >
                        <Eye className="h-4 w-4 mr-2" />
                        View list
                      </Button>
                    )}
                  </div>
                </div>
              </ReviewSurface>

              <ReviewSurface title="Descriptions and Remarks">
                <div className="divide-y divide-[#EEF2F6]">
                  <div className="grid gap-3 py-3 md:grid-cols-[140px_minmax(0,1fr)]">
                    <span className="flex items-center text-[11px] font-medium text-[#667085] pt-2">
                      Work Summary
                      {isFieldModified('workSummary') && (
                        <Badge variant="outline" className="ml-2 bg-orange-50 text-orange-600 border-orange-200 text-[9px] px-1.5 h-4 font-bold uppercase">Modified</Badge>
                      )}
                    </span>
                    <Textarea className="w-full text-sm leading-6 text-[#344054]" value={docOverrides.workSummary || ""} onChange={e => updateOverride('workSummary', e.target.value)} />
                  </div>
                  <div className="grid gap-3 py-3 md:grid-cols-[140px_minmax(0,1fr)]">
                    <span className="flex items-center text-[11px] font-medium text-[#667085] pt-2">
                      Description of Failure
                      {isFieldModified('workDescription') && (
                        <Badge variant="outline" className="ml-2 bg-orange-50 text-orange-600 border-orange-200 text-[9px] px-1.5 h-4 font-bold uppercase">Modified</Badge>
                      )}
                    </span>
                    <Textarea
                      className="w-full text-sm leading-6 text-[#344054]"
                      value={docOverrides.workDescription || ""}
                      onChange={e => updateOverride('workDescription', e.target.value)}
                    />
                  </div>
                  <div className="grid gap-3 py-3 md:grid-cols-[140px_minmax(0,1fr)]">
                    <span className="flex items-center text-[11px] font-medium text-[#667085] pt-2">
                      Remarks
                      {isFieldModified('remarks') && (
                        <Badge variant="outline" className="ml-2 bg-orange-50 text-orange-600 border-orange-200 text-[9px] px-1.5 h-4 font-bold uppercase">Modified</Badge>
                      )}
                    </span>
                    <Textarea className="w-full text-sm leading-6 text-[#344054]" value={docOverrides.remarks || ""} onChange={e => updateOverride('remarks', e.target.value)} />
                  </div>
                </div>
              </ReviewSurface>
            </div>

            <ReviewSurface title="Approval Status" className="h-fit">
              <div className="space-y-3">
                <CsPipelineMilestoneTimeline fieldFix={fieldFix} approvalHistory={approvalHistory} />
                <FieldFixRegionDocumentCascade releases={regionReleases} />
              </div>
            </ReviewSurface>
          </div>
        )}

        {/* Step 2 — Figma 1571:25248 */}
        {wizardStep === 2 && (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_280px]" data-figma="1571-25248">
            <div className="space-y-4">
              <FieldFixPartsPanel fieldFix={fieldFix} parts={parts} partsLoading={partsLoading} procedures={procedures} />

              <ReviewSurface title="Descriptions">
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Work Summary</Label>
                    <Textarea readOnly value={fieldFix.workSummary || ""} placeholder="Work Summary description" className="min-h-[100px] resize-none bg-slate-50" />
                  </div>
                  <div className="space-y-2">
                    <Label>Description of Failure</Label>
                    <Textarea
                      readOnly
                      value={fieldFix.workDescription || procedures.map((p) => p.description).find(Boolean) || ""}
                      placeholder="Enter description"
                      className="min-h-[100px] resize-none bg-slate-50"
                    />
                  </div>
                </div>
              </ReviewSurface>
            </div>

            <ReviewSurface title="Approval Status" className="h-fit">
              <div className="space-y-3">
                <CsPipelineMilestoneTimeline fieldFix={fieldFix} approvalHistory={approvalHistory} />
                <FieldFixRegionDocumentCascade releases={regionReleases} />
              </div>
            </ReviewSurface>
          </div>
        )}

        {/* Step 3 — Figma 2005:48198 + 1577:28168 */}
        {wizardStep === 3 && (
          <div className="space-y-4" data-figma="2005-48198_1577-28168">
            <div className="space-y-4">
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" size="sm" className="h-9 rounded-[10px] border-[#D0D5DD] px-3 text-[#475467]" onClick={() => handleDownload("vin_list")}>
                  <FileDown className="mr-2 h-4 w-4" />
                  Download VIN List
                </Button>
                <Button variant="outline" size="sm" className="h-9 rounded-[10px] border-[#FF0000] px-3 text-[#FF0000] hover:bg-red-50" onClick={() => setVinAccordionOpen(true)}>
                  <Eye className="mr-2 h-4 w-4" />
                  View VIN List
                </Button>
              </div>
              <FieldFixVehicleDetailPanel
                fieldFix={fieldFix}
                userRole="cs_approver"
                onDownload={() => handleDownload("vin_list")}
                countryPreviewNames={uniqueCountries}
              />
            </div>

            <ReviewSurface
              title="CS regional documents (generated per region)"
              subtitle="Region-isolated cover letters, work orders & VIN lists"
            >
              <DocumentsTabV2 fieldFixId={fieldFix.id} defaultFlow="CS" canGenerate={true} />
            </ReviewSurface>

            <ReviewSurface
              title="Documents Preview"
              subtitle={hasAnyOverrides ? "Currently using custom CS Approver overrides" : "Final documents generated based on field fix data"}
              data-figma="2005-48198"
            >
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                <CompactDocumentCard
                  fileName="CoverLetter.docx"
                  onView={() => setCsDocViewer({ kind: "system", docType: "cover_letter" })}
                  onDownload={() => handleDownload("cover_letter")}
                />
                <CompactDocumentCard
                  fileName="WorkOrder.xlsx"
                  onView={() => setCsDocViewer({ kind: "system", docType: "work_order" })}
                  onDownload={() => handleDownload("work_order")}
                />
                <CompactDocumentCard
                  fileName="VIN_List.xlsx"
                  onView={() => setCsDocViewer({ kind: "vin_list" })}
                  onDownload={() => handleDownload("vin_list")}
                />
                {docsLoading ? (
                  <div className="col-span-full flex items-center justify-center rounded-lg border border-dashed border-slate-200 py-10 text-sm text-slate-500">
                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                    Loading additional documents…
                  </div>
                ) : (
                  uploadedDocs.map((doc) => (
                      <CompactDocumentCard
                        key={doc.id}
                        fileName={doc.file_name}
                        downloadDisabled
                        onView={() => setCsDocViewer({ kind: "uploaded", doc })}
                        onDownload={() => toast.info("Per-file download from this list is not available yet")}
                      />
                    ))
                )}
              </div>
            </ReviewSurface>

            <ReviewSurface title="Document Preferences and Affected Regions">
              <div className="space-y-4">
                <div className="rounded-xl border border-[#E6EAF0] bg-[#FCFCFD] p-4">
                  <p className="mb-3 text-[12px] font-semibold text-[#344054]">Document Preferences</p>
                  <div className="space-y-3">
                    <label className="!mb-0 !flex w-full !cursor-pointer !items-center gap-3 rounded-md py-0.5 font-normal">
                      <div className="relative flex h-5 w-5 shrink-0 items-center justify-center">
                        <input
                          type="checkbox"
                          checked={includeVinInCoverLetter}
                          onChange={(e) => setIncludeVinInCoverLetter(e.target.checked)}
                          className="peer h-5 w-5 cursor-pointer appearance-none rounded border-2 border-[#E7E7E7] bg-white transition-colors checked:border-[#D80C0C]"
                        />
                        <Check
                          className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 text-[#D80C0C] opacity-0 peer-checked:opacity-100"
                          strokeWidth={3}
                          aria-hidden
                        />
                      </div>
                      <span className="text-sm leading-snug text-gray-700">Include VIN list in cover letter</span>
                    </label>
                    <label className="!mb-0 !flex w-full !cursor-pointer !items-center gap-3 rounded-md py-0.5 font-normal">
                      <div className="relative flex h-5 w-5 shrink-0 items-center justify-center">
                        <input
                          type="checkbox"
                          checked={includeMarketInCoverLetter}
                          onChange={(e) => setIncludeMarketInCoverLetter(e.target.checked)}
                          className="peer h-5 w-5 cursor-pointer appearance-none rounded border-2 border-[#E7E7E7] bg-white transition-colors checked:border-[#D80C0C]"
                        />
                        <Check
                          className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 text-[#D80C0C] opacity-0 peer-checked:opacity-100"
                          strokeWidth={3}
                          aria-hidden
                        />
                      </div>
                      <span className="text-sm leading-snug text-gray-700">Include market name in cover letter</span>
                    </label>
                  </div>
                </div>

                <div className="rounded-xl border border-[#E6EAF0] bg-white">
                  <div className="flex flex-col gap-3 border-b border-[#EEF2F6] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-[13px] font-semibold text-[#344054]">Review Regions Wise Affected VINs</p>
                    </div>
                    <Button variant="outline" size="sm" className="h-9 w-fit rounded-[10px] border-[#FF0000] px-3 text-[#FF0000] hover:bg-red-50" onClick={() => setVinAccordionOpen(true)}>
                      <Eye className="mr-2 h-4 w-4" />
                      View VIN List
                    </Button>
                  </div>

                  <div className="p-4">
                    <Collapsible open={vinAccordionOpen} onOpenChange={setVinAccordionOpen}>
                      <Card className="overflow-hidden rounded-xl border border-[#E4E7EC] shadow-none">
                        <CollapsibleTrigger asChild>
                          <button
                            type="button"
                            className="flex w-full items-center justify-between border-b border-[#EEF2F6] bg-[#FCFCFD] px-4 py-3 text-left transition-colors hover:bg-[#F9FAFB]"
                          >
                            <span className="font-semibold text-[#101828]">
                              All VINs
                              <Badge className="ml-2 border-0 bg-[#EEF2F6] text-[#344054]">{standardVinRows.length} VINs</Badge>
                            </span>
                            <ChevronDown className={cn("h-5 w-5 text-slate-500 transition-transform", vinAccordionOpen ? "rotate-180" : "")} />
                          </button>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <CardContent className="p-0">
                            {standardVinRows.length === 0 ? (
                              <div className="p-8 text-center text-sm text-slate-500">No VIN rows loaded — use Download VIN List</div>
                            ) : (
                              <>
                                <StandardVinTable rows={vinSlice} />
                                <div className="flex flex-col items-center justify-between gap-2 border-t border-[#EEF2F6] px-4 py-3 text-sm text-slate-600 sm:flex-row">
                                  <span>Showing {vinSlice.length} results out of {standardVinRows.length}</span>
                                  <div className="flex items-center gap-2">
                                    <Button variant="outline" size="sm" disabled={vinPage <= 1} onClick={() => setVinPage((p) => Math.max(1, p - 1))}>
                                      <ChevronLeft className="h-4 w-4" />
                                    </Button>
                                    <span className="text-xs tabular-nums">{vinPage} of {vinTotalPages}</span>
                                    <Button variant="outline" size="sm" disabled={vinPage >= vinTotalPages} onClick={() => setVinPage((p) => Math.min(vinTotalPages, p + 1))}>
                                      <ChevronRight className="h-4 w-4" />
                                    </Button>
                                  </div>
                                </div>
                              </>
                            )}
                          </CardContent>
                        </CollapsibleContent>
                      </Card>
                    </Collapsible>

                    {validRegions.length > 0 && (
                      <div className="mt-4 space-y-2">
                        {hasAnyOverrides && (
                          <div className="mb-3 flex items-center gap-2 rounded-lg bg-orange-50 border border-orange-200 px-3 py-2 text-[12px] font-medium text-orange-800 shadow-sm animate-in fade-in duration-500">
                            <Sparkles className="h-3.5 w-3.5 text-orange-500" />
                            Overridden values are active. Regenerating documents for a region will apply your custom changes.
                          </div>
                        )}
                        {validRegions.map((reg) => {
                          const open = step3RegionAccordionId === reg.id;
                          return (
                            <Card key={reg.id} className="overflow-hidden rounded-xl border border-[#E4E7EC] shadow-none">
                              <button
                                type="button"
                                className="flex w-full items-center justify-between bg-white px-4 py-3 text-left hover:bg-[#FCFCFD]"
                                onClick={() => setStep3RegionAccordionId(open ? null : reg.id)}
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <span className="font-medium text-[#344054]">{reg.name}</span>
                                  <Badge variant="secondary" className="font-normal">{reg.code || "Region"}</Badge>
                                  <Badge variant="secondary" className="rounded-md border-0 bg-[#F2F4F7] px-2 py-0.5 text-[10px] font-medium text-[#475467]">
                                    {vinRowsByRegionId.get(reg.id)?.length ?? 0} VINs
                                  </Badge>
                                </div>
                                <ChevronDown className={cn("h-5 w-5 text-slate-400", open ? "rotate-180" : "")} />
                              </button>
                              {open && (
                                <div className="border-t border-[#EEF2F6] px-0 pb-2 pt-2 text-sm text-slate-600">
                                  {(() => {
                                    const rowsForReg = vinRowsByRegionId.get(reg.id) ?? [];
                                    if (rowsForReg.length === 0) {
                                      return (
                                        <p className="px-4 pb-2 text-xs text-slate-500">
                                          No VINs mapped to this region from country data. Check QM upload country columns or VIN master country.
                                        </p>
                                      );
                                    }
                                    return (
                                      <PaginatedStandardVinTable
                                        rows={rowsForReg}
                                        page={regionVinPages[reg.id] ?? 1}
                                        onPageChange={(p) => setRegionVinPage(reg.id, p)}
                                        pageSize={vinPageSize}
                                        variant="compact"
                                      />
                                    );
                                  })()}
                                </div>
                              )}
                            </Card>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </ReviewSurface>
          </div>
        )}

        {/* Step 4 — Figma 1581:28998, 1684:29509, 1684:49629 */}
        {wizardStep === 4 && (
          <div className="space-y-4" data-figma="1581-28998_1684-29509">
            {hasAnyOverrides && (
              <div className="flex items-start gap-3 rounded-xl border border-orange-200 bg-orange-50/50 px-4 py-3 text-sm text-orange-950 shadow-sm animate-in slide-in-from-top-2 duration-500">
                <AlertTriangle className="h-5 w-5 shrink-0 text-orange-600 mt-0.5" />
                <div>
                  <p className="font-semibold">Verify Custom Documents</p>
                  <p className="text-orange-900/90 mt-0.5">
                    You have applied custom field overrides. Regenerate documents for each affected region below, then release to RO.
                  </p>
                </div>
              </div>
            )}
            <ReviewSurface
              title="Region Data"
              subtitle={`(${step4DisplayRegions.length} Regions)`}
            >
              {regionsLoading ? (
                <div className="flex justify-center py-12 text-slate-500">
                  <Loader2 className="mr-2 h-8 w-8 animate-spin" />
                  Loading regions…
                </div>
              ) : step4DisplayRegions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 py-12 text-center text-slate-500">
                  <MapPin className="mx-auto mb-2 h-10 w-10 opacity-50" />
                  No regions released from CS HQ yet. CS HQ must release a region to you before you can verify documents.
                </div>
              ) : (
                <div className="space-y-3">
                  {step4DisplayRegions.map((region) => {
                      const docsReady = documentReadyRegions.has(region.id);
                      const released = releasedToRoRegions.has(region.id);
                      const open = step4OpenRegionId === region.id;
                      return (
                        <Card key={region.id} className="overflow-hidden rounded-xl border border-[#E4E7EC] shadow-none">
                          <button
                            type="button"
                            className="flex w-full items-center justify-between bg-[#FCFCFD] px-4 py-3 text-left hover:bg-[#F9FAFB]"
                            onClick={() => setStep4OpenRegionId(open ? null : region.id)}
                          >
                            <span className="flex items-center gap-2 font-semibold text-[#101828]">
                              <span>{region.name}</span>
                              {released && <span className="inline-block h-2 w-2 rounded-full bg-[#22C55E]" />}
                            </span>
                            <ChevronDown className={cn("h-5 w-5 shrink-0 text-slate-400", open ? "rotate-180" : "")} />
                          </button>
                          {open && (
                            <CardContent className="space-y-4 border-t border-[#EEF2F6] p-4">
                              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                                <div className="min-w-0">
                                  <p className="font-semibold text-[#344054]">Regional Document</p>
                                  <p className="mt-1 text-sm text-[#667085]">Verify generated documents or upload overrides.</p>
                                  {docsReady ? (
                                    <div className="mt-3 space-y-3">
                                      <div className="flex items-center gap-2 text-sm font-medium text-green-700">
                                        <CheckCircle2 className="h-4 w-4" />
                                        Document Ready
                                      </div>
                                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                                        <CompactDocumentCard
                                          fileName="Cover Letter.docx"
                                          onView={() => setCsDocViewer({ kind: "system", docType: "cover_letter", regionId: region.id })}
                                          onDownload={() => void handleDownload("cover_letter", region.id)}
                                        />
                                        <CompactDocumentCard
                                          fileName="Work Order.xlsx"
                                          onView={() => setCsDocViewer({ kind: "system", docType: "work_order", regionId: region.id })}
                                          onDownload={() => void handleDownload("work_order", region.id)}
                                        />
                                        <CompactDocumentCard
                                          fileName="VIN List.xlsx"
                                          onView={() => setCsDocViewer({ kind: "vin_list", regionId: region.id })}
                                          onDownload={() => void handleDownload("vin_list", region.id)}
                                        />
                                      </div>
                                      {fieldFix?.id && (
                                        <FieldFixAdditionalDocumentsPanel
                                          fieldFixId={fieldFix.id}
                                          kind="region_additional"
                                          regionId={region.id}
                                          canUpload={false}
                                          canDelete={false}
                                          title="Uploaded documents"
                                          description="Additional documents uploaded for this region."
                                          emptyText="No additional uploaded documents for this region."
                                        />
                                      )}
                                    </div>
                                  ) : (
                                    <div className="mt-3 rounded-xl border border-dashed border-[#D0D5DD] bg-[#FCFCFD] px-4 py-5 text-sm text-[#667085]">
                                      No documents generated for this region.
                                    </div>
                                  )}
                                </div>

                                <div className="flex flex-wrap gap-2 lg:justify-end">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-9 rounded-[10px] border-[#D0D5DD] px-3 text-[#475467]"
                                    disabled={!canEditFlow || released}
                                    onClick={() => setShowHoldModal(true)}
                                  >
                                    <PauseCircle className="mr-2 h-4 w-4" />
                                    Put on Hold
                                  </Button>
                                </div>
                              </div>

                              <div className="flex flex-wrap gap-2 border-t border-[#EEF2F6] pt-3">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-9 rounded-[10px] border-[#FF0000] px-3 text-[#FF0000] hover:bg-red-50"
                                  disabled={!canEditFlow || released}
                                  onClick={() => openCreateUploadModal(region)}
                                >
                                  <Upload className="mr-2 h-4 w-4" />
                                  Upload File
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-9 rounded-[10px] px-3 !border !border-[#D80C0C] !bg-white !text-[#D80C0C] text-sm font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.05)] hover:!bg-[#fff3f3] hover:!border-[#D80C0C] hover:!text-[#D80C0C] disabled:!border-[#D80C0C] disabled:!text-[#D80C0C]"
                                  disabled={!canEditFlow || released || generateDocsLoading}
                                  onClick={() => void handleGenerateRegionDocs(region)}
                                >
                                  {generateDocsLoading ? (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                  ) : (
                                    <Sparkles className="mr-2 h-4 w-4" />
                                  )}
                                  {docsReady ? "Regenerate documents" : "Generate documents"}
                                </Button>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 border-t border-[#EEF2F6] pt-3">
                                {released ? (
                                  <p className="w-full text-sm text-green-700 font-medium flex items-center gap-1.5 py-1">
                                    <CheckCircle2 className="h-4 w-4" />
                                    Released to RO User.
                                  </p>
                                ) : (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-9 rounded-[10px] border-[#FF0000] px-3 text-[#FF0000] hover:bg-red-50"
                                    disabled={!canEditFlow || !docsReady || actionLoading}
                                    onClick={() => void openReleaseToRcModal(region)}
                                  >
                                    {actionLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                                    Release to RO
                                  </Button>
                                )}
                              </div>
                            </CardContent>
                          )}
                        </Card>
                      );
                    })}
                </div>
              )}
            </ReviewSurface>
          </div>
        )}

        <div className="create-field-fix-screen mt-8 flex flex-col gap-4 border-t border-[#E4E7EC] pt-6 sm:flex-row sm:items-center sm:justify-between">
          <Button
            variant="outline"
            className="order-2 h-10 rounded-[10px] border-[#D0D5DD] px-5 text-[#475467] hover:bg-slate-50 sm:order-1"
            disabled={wizardStep <= 1}
            onClick={() => setWizardStep((s) => Math.max(1, s - 1))}
          >
            <ChevronLeft className="h-4 w-4 mr-1" />
            Back
          </Button>
          <div className="flex flex-wrap items-center justify-end gap-2 order-1 sm:order-2">
            {wizardStep === 3 && (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  className="create-field-fix-green-outline-button h-10 gap-2 rounded-lg px-6 font-medium"
                  disabled={falconBusy}
                  onClick={handleSyncFalconClick}
                >
                  {falconBusy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <RotateCcw className="h-4 w-4 mr-2" />}
                  Sync to Falcon
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="create-field-fix-red-outline-button h-10 gap-2 rounded-lg px-6 font-medium"
                  onClick={handleSaveDraftClick}
                >
                  Save As Draft
                </Button>
              </>
            )}
            {wizardStep < 4 ? (
              <Button variant="ghost" className="create-field-fix-next-button" onClick={() => setWizardStep((s) => Math.min(4, s + 1))}>
                Next
                <ChevronRight className="h-4 w-4 ml-1" />
              </Button>
            ) : (
              <Button variant="outline" className="h-10 rounded-[10px] border-[#D0D5DD] px-5 text-[#475467]" onClick={handleWizardDone}>
                Done
              </Button>
            )}
          </div>
        </div>
      </div>


      <Dialog open={showCreateUploadModal} onOpenChange={(open) => { if (!open) { setShowCreateUploadModal(false); setSelectedRegionForDocs(null); } }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create and upload documents</DialogTitle>
            <CardDescription>
              {selectedRegionForDocs ? `Region: ${selectedRegionForDocs.name}` : ""}
            </CardDescription>
          </DialogHeader>
          <p className="text-sm text-slate-600">
            Generate region-specific documents (Cover letter, Work order, VIN list for this region) and optionally upload other documents. Once done, you can release this region to RO.
          </p>
          <div className="space-y-5 py-4">
            <div className="space-y-2">
              <Label className="text-slate-700 font-medium">Generate region documents</Label>
              <p className="text-xs text-slate-500">Cover letter, Work order, and VIN list for this region only.</p>
              <Button
                variant="outline"
                size="sm"
                className="h-10 w-full sm:w-auto px-4 rounded-lg !border !border-[#D80C0C] !bg-white !text-[#D80C0C] text-sm font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.05)] hover:!bg-[#fff3f3] hover:!border-[#D80C0C] hover:!text-[#D80C0C] disabled:!border-[#D80C0C] disabled:!text-[#D80C0C]"
                onClick={() => void handleGenerateRegionDocs()}
                disabled={generateDocsLoading}
              >
                {generateDocsLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <FileText className="h-4 w-4 mr-2" />}
                {generateDocsLoading ? "Generating..." : "Generate documents"}
              </Button>
            </div>

            {fieldFix?.id && (
              <FieldFixAdditionalDocumentsPanel
                fieldFixId={fieldFix.id}
                kind="qm_additional"
                canUpload={false}
                canDelete={false}
                title="QM documents"
                description="Documents uploaded by the QM creator. Read-only here; download for reference."
                emptyText="No QM documents available."
              />
            )}

            {fieldFix?.id && selectedRegionForDocs?.id && (
              <FieldFixAdditionalDocumentsPanel
                fieldFixId={fieldFix.id}
                kind="region_additional"
                regionId={selectedRegionForDocs.id}
                canUpload={Boolean(canEditFlow)}
                canDelete={Boolean(canEditFlow)}
                title="Upload additional documents"
                description="Manually upload additional documents for this region. Multiple files allowed."
              />
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowCreateUploadModal(false); setSelectedRegionForDocs(null); }}>Cancel</Button>
            <Button onClick={handleCreateUploadDone}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showDocPreviewConfirm} onOpenChange={(open) => { if (!open) { setShowDocPreviewConfirm(false); setRegionForPreviewConfirm(null); setCsGenPreviewDocTab("cover_letter"); } }}>
        <DialogContent className="w-[min(1040px,calc(100vw-2rem))] max-w-[min(1040px,calc(100vw-2rem))] sm:max-w-[min(1040px,calc(100vw-2rem))] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Preview & confirm documents</DialogTitle>
            <CardDescription>
              {regionForPreviewConfirm ? `Region: ${regionForPreviewConfirm.name} (${regionForPreviewConfirm.code})` : ""} — Review cover letter, work order, and VIN list for this region, then confirm to generate and save all artifacts.
            </CardDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <Tabs value={csGenPreviewDocTab} onValueChange={(v) => setCsGenPreviewDocTab(v as typeof csGenPreviewDocTab)} className="w-full">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="cover_letter">Cover letter</TabsTrigger>
                <TabsTrigger value="work_order">Work order</TabsTrigger>
                <TabsTrigger value="vin_list">VIN list</TabsTrigger>
              </TabsList>
              {(["cover_letter", "work_order", "vin_list"] as const).map((docTab) => (
                <TabsContent key={docTab} value={docTab} className="mt-3">
                  <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
                    <div className="p-4 min-h-[320px] max-h-[50vh] overflow-y-auto">
                      <DocumentPreview
                        fieldFixId={fieldFix.id}
                        regionId={regionForPreviewConfirm?.id ?? null}
                        type={docTab}
                        documentFlow="CS"
                        previewDraft
                        includeVinList={includeVinInCoverLetter}
                        includeMarketName={includeMarketInCoverLetter}
                        procedures={procedures}
                        data={{
                          ...documentPreviewData,
                          regionName: regionForPreviewConfirm?.name ?? documentPreviewData.regionName,
                          regionCode: regionForPreviewConfirm?.code ?? documentPreviewData.regionCode,
                        }}
                      />
                    </div>
                  </div>
                </TabsContent>
              ))}
            </Tabs>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowDocPreviewConfirm(false); setRegionForPreviewConfirm(null); setCsGenPreviewDocTab("cover_letter"); }}>Cancel</Button>
            <Button onClick={handleConfirmDocumentsGenerated} disabled={generateDocsLoading}>
              {generateDocsLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Confirm & save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showHoldModal} onOpenChange={setShowHoldModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Put on Hold</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-slate-600">Add a reason for putting this field fix on hold.</p>
          <div className="space-y-2 py-4">
            <Label htmlFor="hold-remarks">Remarks</Label>
            <Textarea id="hold-remarks" value={holdRemarks} onChange={(e) => setHoldRemarks(e.target.value)} placeholder="Reason for hold..." rows={4} className="resize-none" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowHoldModal(false)}>Cancel</Button>
            <Button variant="destructive" onClick={handlePutOnHold} disabled={actionLoading}>
              {actionLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Put on Hold
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Return Field Fix — Figma 1586:36560 */}
      <Dialog open={showReturnModal} onOpenChange={setShowReturnModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Return Field Fix</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="return-remarks">Remarks *</Label>
            <Textarea
              id="return-remarks"
              value={returnRemarks}
              onChange={(e) => setReturnRemarks(e.target.value)}
              placeholder="Enter Remarks for returning the field fix"
              rows={5}
              className="resize-none"
            />
            <div className="flex gap-2 text-xs text-slate-600 mt-2">
              <Info className="h-4 w-4 shrink-0 text-slate-400" />
              <span>Please provide detailed remarks explaining why this field fix is being returned</span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowReturnModal(false); setReturnRemarks(""); }}>Cancel</Button>
            <Button
              variant="outline"
              className="border-red-200 text-red-700 hover:bg-red-50"
              onClick={handleReturnToQm}
              disabled={returnLoading}
            >
              {returnLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Confirm Return
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showReturnToQmCreatorModal} onOpenChange={setShowReturnToQmCreatorModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Return to QM creator</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-slate-600">
            The QM creator will edit the campaign and can either release through the full approval chain or send the fix directly back to CS Approver.
          </p>
          <div className="space-y-2 py-2">
            <Label htmlFor="qm-creator-return-remarks">Remarks *</Label>
            <Textarea
              id="qm-creator-return-remarks"
              value={qmCreatorReturnRemarks}
              onChange={(e) => setQmCreatorReturnRemarks(e.target.value)}
              placeholder="Reason for return..."
              rows={5}
              className="resize-none"
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowReturnToQmCreatorModal(false);
                setQmCreatorReturnRemarks("");
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleReturnToQmCreatorFromCsApprover}
              disabled={returnLoading || !qmCreatorReturnRemarks.trim()}
            >
              {returnLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Return
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SignatureCaptureDialog
        open={showCsSignatureDialog}
        onOpenChange={(open) => {
          setShowCsSignatureDialog(open);
          if (!open) setCsApproving(false);
        }}
        approverLabel="cs_approver"
        title="Sign to approve"
        description="Your signature will appear on generated CS regional cover letters."
        onSubmit={handleCsApproveWithSignature}
        submitting={csApproving}
      />

      <Dialog open={showArchiveDialog} onOpenChange={setShowArchiveDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Archive field fix?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-slate-600">This field fix will be moved to archived. You can open it later from the Archived list.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowArchiveDialog(false)}>Cancel</Button>
            <Button onClick={handleArchive} disabled={archiveLoading} className="bg-slate-800 hover:bg-slate-900 text-white">
              {archiveLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Archive
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Full document preview (CS step 3) — Figma 2005:48198 compact cards open this */}
      <Dialog
        open={csDocViewer != null}
        onOpenChange={(open) => {
          if (!open) setCsDocViewer(null);
        }}
      >
        <DialogContent className="w-[94vw] max-w-[94vw] sm:max-w-[920px] max-h-[92vh] flex flex-col gap-0 p-0 overflow-hidden">
          <DialogHeader className="px-6 pt-6 pb-2 shrink-0">
            <DialogTitle>
              {csDocViewer?.kind === "system" && csDocViewer.docType === "cover_letter" && "Cover letter"}
              {csDocViewer?.kind === "system" && csDocViewer.docType === "work_order" && "Work order"}
              {csDocViewer?.kind === "vin_list" && "VIN list"}
              {csDocViewer?.kind === "uploaded" && csDocViewer.doc.file_name}
            </DialogTitle>
            {csDocViewer?.kind === "uploaded" && (
              <CardDescription className="text-slate-500">
                {csDocViewer.doc.document_type}
                {csDocViewer.doc.created_at
                  ? ` · ${new Date(csDocViewer.doc.created_at).toLocaleString()}`
                  : ""}
              </CardDescription>
            )}
          </DialogHeader>
          <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-2">
            {csDocViewer?.kind === "system" && (
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50 min-h-[360px]">
                <div className="p-4 min-h-[320px]">
                  <DocumentPreview
                    fieldFixId={fieldFix.id}
                    regionId={activeCsDocumentRegionId}
                    type={csDocViewer.docType}
                    documentFlow="CS"
                    procedures={procedures}
                    data={{
                      ...documentPreviewData,
                      regionName:
                        step4DisplayRegions.find((r) => r.id === activeCsDocumentRegionId)?.name ??
                        validRegions.find((r) => r.id === activeCsDocumentRegionId)?.name ??
                        documentPreviewData.regionName,
                      regionCode:
                        step4DisplayRegions.find((r) => r.id === activeCsDocumentRegionId)?.code ??
                        validRegions.find((r) => r.id === activeCsDocumentRegionId)?.code ??
                        documentPreviewData.regionCode,
                    }}
                  />
                </div>
              </div>
            )}
            {csDocViewer?.kind === "vin_list" && (
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                {standardVinRows.length === 0 ? (
                  <div className="p-10 text-center text-slate-500 text-sm">
                    <Truck className="h-10 w-10 mx-auto mb-3 opacity-40" />
                    <p className="font-medium text-slate-700">No VIN rows in the portal for this field fix</p>
                    <p className="mt-2 text-xs">Use Download VIN List to retrieve the file.</p>
                    <Button variant="outline" size="sm" className="mt-4" onClick={() => handleDownload("vin_list")}>
                      <FileDown className="h-4 w-4 mr-2" />
                      Download VIN List
                    </Button>
                  </div>
                ) : (
                  <div className="p-2 max-h-[60vh] overflow-auto">
                    <StandardVinTable rows={standardVinRows} />
                  </div>
                )}
              </div>
            )}
            {csDocViewer?.kind === "uploaded" && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">
                <p>
                  Uploaded documents are stored with the field fix. Full in-app preview for this file type may require
                  downloading the file from your document repository.
                </p>
                <ul className="mt-3 list-disc list-inside text-slate-500 text-xs space-y-1">
                  <li>Type: {csDocViewer.doc.document_type}</li>
                  {csDocViewer.doc.file_size != null && <li>Size: {csDocViewer.doc.file_size} bytes</li>}
                  {csDocViewer.doc.mime_type && <li>MIME: {csDocViewer.doc.mime_type}</li>}
                </ul>
              </div>
            )}
          </div>
          <DialogFooter className="px-6 py-4 border-t border-slate-100 shrink-0 bg-white">
            <Button variant="outline" onClick={() => setCsDocViewer(null)}>
              Close
            </Button>
            {csDocViewer?.kind === "system" && (
              <Button onClick={() => handleDownload(csDocViewer.docType)}>
                <FileDown className="h-4 w-4 mr-2" />
                Download
              </Button>
            )}
            {csDocViewer?.kind === "vin_list" && (
              <Button onClick={() => handleDownload("vin_list")}>
                <FileDown className="h-4 w-4 mr-2" />
                Download VIN List
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={showKitPartsPreview}
        onOpenChange={(open) => {
          setShowKitPartsPreview(open);
          if (!open) {
            setKitPartsPreviewSearch("");
            setKitPartsPreviewPage(1);
            setExpandedKitPreviewIds(new Set());
          }
        }}
      >
        <DialogContent className="max-w-6xl max-h-[85vh] flex flex-col gap-0 p-0 overflow-hidden sm:max-w-6xl">
          <DialogHeader className="px-6 pt-6 pb-4 border-b border-slate-200 space-y-0">
            <div className="flex items-start justify-between gap-4">
              <DialogTitle className="text-lg font-bold text-slate-900">Kit Parts Preview</DialogTitle>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0 text-slate-500 hover:text-slate-900"
                onClick={() => setShowKitPartsPreview(false)}
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </DialogHeader>
          <div className="px-6 pt-4">
            <h3 className="text-base font-bold text-slate-900">Kit Part List</h3>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-2">
            {fieldFix.partsNotApplicable ? (
              <div className="py-10 text-center text-sm text-slate-500">Parts are not applicable for this field fix.</div>
            ) : partsLoading ? (
              <div className="py-16 flex justify-center text-slate-500">
                <Loader2 className="h-8 w-8 animate-spin" />
              </div>
            ) : parts.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">No parts recorded.</div>
            ) : (
              <div className="space-y-3 pb-2">
                <Input
                  type="search"
                  placeholder="Search kit or part number…"
                  value={kitPartsPreviewSearch}
                  onChange={(e) => setKitPartsPreviewSearch(e.target.value)}
                  className="max-w-sm h-9 text-sm"
                />
                <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm min-w-[640px]">
                      <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                          <th className="w-10 border-r border-slate-200" aria-hidden />
                          <th className="px-4 py-3 text-left font-semibold text-slate-600 border-r border-slate-200">
                            Kit Part Number
                          </th>
                          <th className="px-4 py-3 text-left font-semibold text-slate-600 border-r border-slate-200">
                            Description
                          </th>
                          <th className="px-4 py-3 text-center font-semibold text-slate-600 border-r border-slate-200 w-24">
                            Units
                          </th>
                          <th className="px-4 py-3 text-center font-semibold text-slate-600">Order Type</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {paginatedKitPreviewGroups.map(({ kit: p, children }) => {
                          const isExpanded = expandedKitPreviewIds.has(p.id);
                          const hasChildren = children.length > 0;
                          return (
                            <Fragment key={p.id}>
                              <tr
                                className={cn(
                                  "bg-white",
                                  hasChildren && "hover:bg-slate-50/80 cursor-pointer",
                                  isExpanded && "bg-slate-50",
                                )}
                                onClick={() => hasChildren && toggleKitPreviewExpand(p.id)}
                              >
                                <td className="pl-3 pr-1 py-3 border-r border-slate-200 text-slate-500 align-middle">
                                  {hasChildren ? (
                                    isExpanded ? (
                                      <ChevronDown className="h-4 w-4" />
                                    ) : (
                                      <ChevronRight className="h-4 w-4" />
                                    )
                                  ) : (
                                    <span className="inline-block w-4" aria-hidden />
                                  )}
                                </td>
                                <td className="px-4 py-3 border-r border-slate-200 font-mono font-semibold text-slate-900">
                                  {p.part_number}
                                </td>
                                <td className="px-4 py-3 border-r border-slate-200 text-slate-800">
                                  {p.description || "—"}
                                </td>
                                <td className="px-4 py-3 border-r border-slate-200 text-center font-semibold text-slate-900 tabular-nums">
                                  {p.quantity_per_vin}
                                </td>
                                <td className="px-4 py-3 text-center">
                                  <Badge
                                    className={cn(
                                      "text-xs font-semibold border-0 text-white",
                                      p.order_type === "Billable"
                                        ? "bg-blue-500 hover:bg-blue-500"
                                        : "bg-sky-400 hover:bg-sky-400",
                                    )}
                                  >
                                    {p.order_type}
                                  </Badge>
                                </td>
                              </tr>
                              {isExpanded && hasChildren && (
                                <tr>
                                  <td colSpan={5} className="bg-slate-50/80 px-0 py-0 border-t border-slate-200">
                                    <div className="mx-3 my-3 rounded-md border border-slate-200 bg-white overflow-hidden">
                                      <table className="w-full text-sm">
                                        <thead className="bg-slate-50 border-b border-slate-200">
                                          <tr>
                                            <th className="px-4 py-2 text-left font-semibold text-slate-600 text-xs">
                                              Part Number
                                            </th>
                                            <th className="px-4 py-2 text-left font-semibold text-slate-600 text-xs">
                                              Description
                                            </th>
                                            <th className="px-4 py-2 text-right font-semibold text-slate-600 text-xs">
                                              Units
                                            </th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                          {children.map((c) => (
                                            <tr key={c.id} className="hover:bg-slate-50/60">
                                              <td className="px-4 py-2.5 font-mono text-slate-800">{c.part_number}</td>
                                              <td className="px-4 py-2.5 text-slate-700">{c.description || "—"}</td>
                                              <td className="px-4 py-2.5 text-right font-medium text-slate-800 tabular-nums">
                                                {c.quantity_per_vin}
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {filteredKitGroupsPreview.length === 0 && (
                    <div className="px-4 py-8 text-center text-sm text-slate-500">No parts match your search.</div>
                  )}
                </div>
              </div>
            )}
          </div>
          {!fieldFix.partsNotApplicable && !partsLoading && parts.length > 0 && (
            <div className="border-t border-slate-200 px-6 py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between bg-slate-50/80 text-sm text-slate-600 shrink-0">
              <p>
                Showing{" "}
                {kitPreviewTotal === 0
                  ? 0
                  : (kitPartsPreviewPage - 1) * kitPartsPreviewPageSize + 1}
                –
                {Math.min(kitPartsPreviewPage * kitPartsPreviewPageSize, kitPreviewTotal)} of {kitPreviewTotal}{" "}
                results
              </p>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 px-2"
                  disabled={kitPartsPreviewPage <= 1}
                  onClick={() => setKitPartsPreviewPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="text-xs tabular-nums px-2">
                  {kitPartsPreviewPage} / {kitPreviewMaxPage}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 px-2"
                  disabled={kitPartsPreviewPage >= kitPreviewMaxPage}
                  onClick={() => setKitPartsPreviewPage((p) => Math.min(kitPreviewMaxPage, p + 1))}
                  aria-label="Next page"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ReleaseDocumentsPickDialog
        open={showReleaseRcModal}
        onOpenChange={(open) => {
          setShowReleaseRcModal(open);
          if (!open) setReleaseRcRegion(null);
        }}
        title="Release to RO — select documents"
        description="Choose which QM and CS documents RO users may access for this region."
        regionLabel={releaseRcRegion?.name || releaseRcRegion?.code || null}
        loading={releaseRcPickLoading}
        submitting={actionLoading}
        items={releaseRcPickItems}
        initialSelectedIds={releaseRcDefaultIds}
        confirmLabel="Release to RO"
        onConfirm={handleConfirmReleaseToRc}
      />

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
