import { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { FieldFix } from "../../App";
import { api } from "../../../lib/api";
import type {
  DBFieldFix,
  FieldFixPart,
  ApprovalHistoryEntry,
  RegionReleaseEntry,
  FieldFixGdRecipientUser,
} from "../../../lib/api";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../ui/tabs";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "../ui/card";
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
import {
  ArrowLeft,
  History,
  FileDown,
  Loader2,
  FileText,
  Wrench,
  Send,
  PauseCircle,
  Upload,
  Car,
  Bell,
} from "lucide-react";
import {
  DocumentPreview,
  normalizeToStandardVinRow,
  FieldFixPartsPanel,
  FieldFixVehicleDetailPanel,
  FieldFixRegionDocumentCascade,
  FieldFixAdditionalDocumentsPanel,
} from "../field-fix";
import {
  buildPipelineMilestones,
  formatPipelineMilestoneStatusLine,
} from "../field-fix/buildPipelineMilestones";
import type { WorkProcedure } from "../field-fix";
import { FieldFixOverviewSection } from "../field-fix/FieldFixOverviewSection";
import { mapApiProceduresToWork } from "../field-fix/mapApiProcedures";
import { buildVersionTimeline } from "../field-fix/buildVersionTimeline";
import {
  buildVinDrilldownRows,
  buildCountryDrilldownRows,
  buildRegionDrilldownRows,
} from "../field-fix/releaseDrilldown";
import { VersionHistoryDialog } from "../VersionHistoryDialog";
import { cn } from "../ui/utils";
import "../../../modules/user-management/styles/Common.css";
import { useTranslation } from "react-i18next";

export interface ROFieldFixDetailProps {
  fieldFix: FieldFix;
  /** RO header region — scopes VIN countries and GD user count (same as field fix list). Not used when `variant` is `gd`. */
  roRegionId: string | null;
  /** GD header country (optional); VIN list is scoped server-side for GD detail fetch. */
  gdCountryFilter?: string | null;
  /** `gd` = read-only GD user layout (Figma 1694:50848); hides RO release/hold actions. */
  variant?: "ro" | "gd";
  onBack: () => void;
  onRefresh?: () => void;
}

const RO_STATUS_LABEL_KEYS: Record<string, string> = {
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

export function ROFieldFixDetail({
  fieldFix,
  roRegionId,
  gdCountryFilter = null,
  variant = "ro",
  onBack,
  onRefresh,
}: ROFieldFixDetailProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isGdView = variant === "gd";
  const [activeTab, setActiveTab] = useState("overview");
  const [activeDocTab, setActiveDocTab] = useState<"cover_letter" | "work_order">("cover_letter");
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [parts, setParts] = useState<FieldFixPart[]>([]);
  const [partsLoading, setPartsLoading] = useState(false);
  const [approvalHistory, setApprovalHistory] = useState<ApprovalHistoryEntry[]>([]);
  const [actionLoading, setActionLoading] = useState(false);
  const [showHoldModal, setShowHoldModal] = useState(false);
  const [holdRemarks, setHoldRemarks] = useState("");
  const [showReleaseToGdModal, setShowReleaseToGdModal] = useState(false);
  const [regionReleases, setRegionReleases] = useState<RegionReleaseEntry[]>([]);
  const [gdRecipientsLoading, setGdRecipientsLoading] = useState(false);
  const [gdRecipients, setGdRecipients] = useState<FieldFixGdRecipientUser[]>([]);
  const [countriesInScope, setCountriesInScope] = useState<string[]>([]);
  const [alreadyReleasedCountries, setAlreadyReleasedCountries] = useState<string[]>([]);
  const [gdRecipientsHint, setGdRecipientsHint] = useState<string | null>(null);
  /** New country selections for this release (already released countries stay visible but are not selectable). */
  const [selectedGdCountries, setSelectedGdCountries] = useState<string[]>([]);
  /**
   * Full DBFieldFix payload (with `vins` array), scoped server-side to the
   * RO region or GD country. Used by the Market progress tab to aggregate
   * per-country (GD view) or per-WSC-region (RO view) rows so a Swiss GD
   * user sees "Switzerland" instead of the field fix's primary RC name.
   */
  const [detail, setDetail] = useState<DBFieldFix | null>(null);

  useEffect(() => {
    if (!fieldFix?.id || fieldFix.partsNotApplicable) return;
    setPartsLoading(true);
    api.parts.getByFieldFix(fieldFix.id).then(setParts).catch(() => setParts([])).finally(() => setPartsLoading(false));
  }, [fieldFix?.id, fieldFix?.partsNotApplicable]);

  useEffect(() => {
    if (!fieldFix?.id) return;
    api.fieldFixes.getRegionReleases(fieldFix.id).then(setRegionReleases).catch(() => setRegionReleases([]));
  }, [fieldFix?.id]);

  useEffect(() => {
    if (!fieldFix?.id) return;
    let cancelled = false;
    const opts: {
      rc_region_id?: string | null;
      gd_country?: string | null;
      portal_role?: string;
    } = { portal_role: isGdView ? "gd" : "ro" };
    if (!isGdView && roRegionId != null && String(roRegionId).trim() !== "") {
      opts.rc_region_id = String(roRegionId).trim();
    }
    if (isGdView && gdCountryFilter != null && String(gdCountryFilter).trim() !== "") {
      opts.gd_country = String(gdCountryFilter).trim();
    }
    api.fieldFixes
      .getById(fieldFix.id, opts)
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      });
    return () => {
      cancelled = true;
    };
  }, [fieldFix?.id, isGdView, roRegionId, gdCountryFilter]);

  const fetchApprovalHistory = useCallback(() => {
    if (!fieldFix?.id) return;
    api.fieldFixes.getApprovalHistory(fieldFix.id)
      .then((data) => setApprovalHistory(Array.isArray(data) ? data : []))
      .catch(() => setApprovalHistory([]));
  }, [fieldFix?.id]);

  useEffect(() => {
    fetchApprovalHistory();
  }, [fetchApprovalHistory]);

  useEffect(() => {
    if (isGdView || !showReleaseToGdModal || !fieldFix?.id) return;
    setGdRecipientsLoading(true);
    setGdRecipientsHint(null);
    setAlreadyReleasedCountries([]);
    setSelectedGdCountries([]);
    api.fieldFixes
      .getGdRecipients(fieldFix.id, roRegionId)
      .then((res) => {
        const countries = res.countriesInScope ?? [];
        const released = res.alreadyReleasedCountries ?? [];
        const remaining = res.remainingCountries ?? [];
        setCountriesInScope(countries);
        setAlreadyReleasedCountries(released);
        setSelectedGdCountries(remaining.length > 0 ? [...remaining] : []);
        const users = res.gdUsers ?? [];
        setGdRecipients(users);
        setGdRecipientsHint(res.hint ?? null);
      })
      .catch((err: unknown) => {
        setCountriesInScope([]);
        setAlreadyReleasedCountries([]);
        setGdRecipients([]);
        const msg =
          err instanceof Error && err.message
            ? err.message
            : t("fieldFix.roGdRecipientsError");
        setGdRecipientsHint(msg);
      })
      .finally(() => setGdRecipientsLoading(false));
  }, [isGdView, showReleaseToGdModal, fieldFix?.id, roRegionId, t]);

  const procedures: WorkProcedure[] = useMemo(
    () => mapApiProceduresToWork(fieldFix.procedures),
    [fieldFix.procedures]
  );

  /**
   * Rows for the Market progress tab: one per market in scope. GD view groups
   * by country (so a Swiss GD user sees "Switzerland", not the field fix's
   * primary RC name); RO view groups by WSC region. Aggregates are derived
   * from the server-scoped VIN list returned by `getById`.
   */
  const marketRows = useMemo(() => {
    const hasVins = Array.isArray(detail?.vins) && detail.vins.length > 0;
    if (!hasVins) return [] as Array<{
      market: string;
      total: number;
      processed: number;
      open: number;
      progress: number;
    }>;
    const vinRows = buildVinDrilldownRows(fieldFix, detail);
    if (isGdView) {
      return buildCountryDrilldownRows(fieldFix, vinRows).map((r) => ({
        market: r.country,
        total: r.vinAffected,
        processed: r.vinCompleted,
        open: r.vinAffected - r.vinCompleted,
        progress: r.progress,
      }));
    }
    return buildRegionDrilldownRows(fieldFix, vinRows).map((r) => ({
      market: r.region,
      total: r.vinAffected,
      processed: r.vinCompleted,
      open: r.vinAffected - r.vinCompleted,
      progress: r.progress,
    }));
  }, [detail, fieldFix, isGdView]);

  const countryPreviewNamesFromVins = useMemo(() => {
    const raw = Array.isArray(fieldFix.vinRows) ? fieldFix.vinRows : [];
    const rows = raw.map((v: Record<string, unknown>) =>
      normalizeToStandardVinRow(v, { defaultCountry: fieldFix.countryName }),
    );
    const s = new Set<string>();
    for (const r of rows) {
      if (r.country && r.country !== "—") s.add(r.country);
    }
    const fallback = (fieldFix.countryName || "").trim();
    if (s.size === 0 && fallback) s.add(fallback);
    return [...s];
  }, [fieldFix.vinRows, fieldFix.countryName]);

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

  const getStatusColor = (status: string): "released" | "pending" | "draft" | "returned" | "onHold" | "default" => {
    switch (status) {
      case "released":
      case "pending_gd":
        return "released";
      case "pending_rc":
        return "pending";
      case "hold":
        return "onHold";
      default:
        return "default";
    }
  };

  const getStatusLabel = (status: string) => {
    if (status === "pending_cshq" && fieldFix.csApproverSignedOff) {
      return t("fieldFix.detailCsSignedOffBadge");
    }
    const lk = RO_STATUS_LABEL_KEYS[status];
    if (lk) return t(`fieldFix.${lk}`);
    return status.replace(/_/g, " ").toUpperCase();
  };

  const releasedCountryKeys = useMemo(
    () => new Set(alreadyReleasedCountries.map((c) => c.trim().toLowerCase()).filter(Boolean)),
    [alreadyReleasedCountries],
  );

  const isCountryAlreadyReleased = useCallback(
    (country: string) => releasedCountryKeys.has(country.trim().toLowerCase()),
    [releasedCountryKeys],
  );

  const canSubmitGdRelease =
    !gdRecipientsLoading &&
    countriesInScope.length > 0 &&
    selectedGdCountries.some((c) => !isCountryAlreadyReleased(c));

  const selectedGdUserCount = useMemo(() => {
    const selected = new Set(selectedGdCountries.map((c) => c.trim().toLowerCase()).filter(Boolean));
    if (selected.size === 0) return 0;
    return gdRecipients.filter((user) => {
      const countries = Array.isArray(user.countries) ? user.countries : [];
      return countries.some((country) => selected.has(String(country || "").trim().toLowerCase()));
    }).length;
  }, [gdRecipients, selectedGdCountries]);

  const handleReleaseToGd = async () => {
    if (!canSubmitGdRelease) return;
    setActionLoading(true);
    try {
      const countriesToRelease = selectedGdCountries
        .map((c) => c.trim())
        .filter(Boolean)
        .filter((c) => !isCountryAlreadyReleased(c));
      await api.fieldFixes.roRelease(fieldFix.id, {
        countries: countriesToRelease,
        rcRegionId: roRegionId || undefined,
      });
      setShowReleaseToGdModal(false);
      setSelectedGdCountries([]);
      fetchApprovalHistory();
      onRefresh?.();
    } catch (e) {
      console.error("Release to GD failed", e);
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
    } catch (e) {
      console.error("Put on hold failed", e);
    } finally {
      setActionLoading(false);
    }
  };

  const handleDownload = async (type: "cover_letter" | "work_order" | "vin_list") => {
    try {
      const opts: { roRegionId?: string; gdCountry?: string } = {};
      if (!isGdView && roRegionId != null && String(roRegionId).trim() !== "") {
        opts.roRegionId = String(roRegionId).trim();
      }
      if (isGdView && gdCountryFilter != null && String(gdCountryFilter).trim() !== "") {
        opts.gdCountry = String(gdCountryFilter).trim();
      }
      await api.fieldFixes.downloadDocumentToFile(fieldFix.id, type, opts);
    } catch (err) {
      console.error("Document download failed", err);
    }
  };

  const isNewFromCshq = fieldFix.status === "pending_rc";
  const canReleaseToGd = isNewFromCshq || fieldFix.status === "pending_gd";
  const isReleasedToGd = fieldFix.status === "pending_gd" || fieldFix.status === "released";

  return (
    <div className="w-full pb-16 animate-in fade-in duration-300" data-figma="1660-54296">
      <div className="rounded-lg border border-gray-100 bg-white p-6 shadow-sm">
      {/* Figma 1660-54296: RO detail header */}
      <header className="mb-6 border-b border-slate-200 pb-6" data-figma="1660-54777">
        <Button variant="ghost" size="sm" onClick={onBack} className="pl-0 mb-4 gap-1.5 text-[#D80C0C] hover:bg-red-50 hover:text-[#B0000C]">
          <ArrowLeft className="h-4 w-4" />
          {t("fieldFix.detailBackToList")}
        </Button>
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3 mb-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">{fieldFix.name}</h1>
              <Badge variant={getStatusColor(fieldFix.status)} className="h-6 px-3 text-[11px] font-semibold uppercase tracking-wide">
                {getStatusLabel(fieldFix.status)}
              </Badge>
            </div>
            <p className="text-sm text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0">
              {fieldFix.cftNumber && <span className="font-medium text-slate-700">{fieldFix.cftNumber}</span>}
              {fieldFix.qmCode && <><span>•</span><span>{fieldFix.qmCode}</span></>}
              <span>•</span>
              <span>{fieldFix.campaignType}</span>
              <span>•</span>
              <span>{fieldFix.vehicleCategory}</span>
            </p>
            {isGdView && (
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-600" data-figma="1699-44852">
                <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1">
                  <Wrench className="h-3.5 w-3.5 text-slate-500" aria-hidden />
                  <span className="font-medium text-slate-700">
                    {fieldFix.campaignType === "Recall" ? t("fieldFix.roCampaignRecall") : t("fieldFix.roCampaignService")}
                  </span>
                </span>
                <span className="text-slate-300" aria-hidden>
                  |
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1">
                  <Car className="h-3.5 w-3.5 text-slate-500" aria-hidden />
                  <span className="font-medium text-slate-700">
                    {fieldFix.status === "hold"
                      ? "On Hold"
                      : fieldFix.completedVINs >= fieldFix.totalVINs && fieldFix.totalVINs > 0
                        ? "Complete"
                        : "On Track"}
                  </span>
                </span>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="border-slate-200 text-slate-700"
              onClick={() => navigate(`/field-fixes/${fieldFix.id}/notifications`)}
            >
              <Bell className="h-4 w-4 mr-2" aria-hidden />
              {t("fieldFix.detailNotifications")}
            </Button>
            {fieldFix.status !== "draft" && (
              <Button variant="outline" size="sm" className="border-slate-200 text-slate-700" onClick={() => setShowVersionHistory(true)}>
                <History className="h-4 w-4 mr-2" />
                {t("fieldFix.detailVersion", { label: displayVersionLabel })}
              </Button>
            )}
            {!isGdView && canReleaseToGd && (
              <Button size="sm" onClick={() => setShowReleaseToGdModal(true)} disabled={actionLoading}>
                {actionLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Send className="h-4 w-4 mr-2" />}
                {actionLoading ? t("fieldFix.roReleasing") : t("fieldFix.roReleaseToGd")}
              </Button>
            )}
            {!isGdView && (isNewFromCshq || isReleasedToGd) && (
              <Button size="sm" variant="outline" className="border-red-200 text-red-700 hover:bg-red-50" onClick={() => setShowHoldModal(true)}>
                <PauseCircle className="h-4 w-4 mr-2" />
                {t("fieldFix.roPutOnHold")}
              </Button>
            )}
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        <div className="lg:col-span-3 space-y-6" data-figma="1660-54777">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full gap-0">
            <TabsList className="user-management-tabs !flex h-auto w-full min-h-0 justify-start rounded-none bg-transparent p-0 text-foreground shadow-none">
              {[
                { value: "overview", label: t("fieldFix.detailTabOverview") },
                { value: "parts", label: t("fieldFix.detailTabParts") },
                { value: "vehicles", label: t("fieldFix.detailTabVehiclesVin") },
                { value: "documents", label: t("fieldFix.detailTabDocuments") },
                { value: "progress", label: t("fieldFix.detailTabMarketProgress") },
              ].map((tab) => (
                <TabsTrigger
                  key={tab.value}
                  value={tab.value}
                  className={cn(
                    "tab-button !h-auto !max-h-none !min-h-0 !w-auto shrink-0 !flex-none !rounded-none !border-x-0 !border-t-0 !border-b-[3px] !border-b-transparent !bg-transparent !px-6 !py-3 !text-[0.95rem] !font-medium !leading-normal !shadow-none !ring-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D80C0C]/25 data-[state=active]:!border-b-[#D80C0C]",
                  )}
                >
                  {tab.label}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="overview" className="mt-0">
              <div data-figma="1695-32894" className="space-y-4">
                <FieldFixOverviewSection
                  fieldFix={fieldFix}
                  procedureCount={procedures.length}
                  procedures={procedures}
                  approvalHistory={approvalHistory}
                />
                <FieldFixRegionDocumentCascade
                  releases={regionReleases}
                  highlightRegionId={!isGdView ? roRegionId : null}
                />
              </div>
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
              <div className="space-y-6" data-figma="1660-58192">
                <p className="text-sm text-slate-600">{t("fieldFix.roVinDetailsIntro")}</p>
                <FieldFixVehicleDetailPanel
                  fieldFix={fieldFix}
                  userRole={isGdView ? "gd" : "ro"}
                  onDownload={() => handleDownload("vin_list")}
                  countryPreviewNames={countryPreviewNamesFromVins}
                  vinListDownloadQuery={
                    !isGdView && roRegionId != null && String(roRegionId).trim() !== ""
                      ? `rc_region_id=${encodeURIComponent(String(roRegionId).trim())}`
                      : isGdView && gdCountryFilter != null && String(gdCountryFilter).trim() !== ""
                        ? `gd_country=${encodeURIComponent(String(gdCountryFilter).trim())}`
                        : undefined
                  }
                />
              </div>
            </TabsContent>

            <TabsContent value="documents" className="mt-0">
              <div className="space-y-6">
                {/* QM Documents — separate section */}
                <Card className="border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                  <CardHeader className="bg-slate-50/50 border-b border-slate-100 py-4 flex flex-row items-center justify-between flex-wrap gap-4">
                    <div>
                      <CardTitle className="text-base font-bold text-slate-900">{t("fieldFix.roQmDocumentsTitle")}</CardTitle>
                      <CardDescription className="text-slate-500 text-sm">{t("fieldFix.roQmDocumentsDesc")}</CardDescription>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className={
                          activeDocTab === "cover_letter"
                            ? "!border-[#6A7282] !bg-[#F5F6F8] !text-[#364153]"
                            : "!border-slate-200 !text-slate-500"
                        }
                        onClick={() => setActiveDocTab("cover_letter")}
                      >
                        {t("fieldFix.coverLetter")}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className={
                          activeDocTab === "work_order"
                            ? "!border-[#6A7282] !bg-[#F5F6F8] !text-[#364153]"
                            : "!border-slate-200 !text-slate-500"
                        }
                        onClick={() => setActiveDocTab("work_order")}
                      >
                        {t("fieldFix.workOrder")}
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="p-0">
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
                          vehicleModelName: fieldFix.vehicleModelName || t("fieldFix.overviewEmDash"),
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
                    <div className="px-4 pb-4">
                      <Button variant="outline" size="sm" className="border-slate-200" onClick={() => handleDownload(activeDocTab)}>
                        <FileDown className="h-4 w-4 mr-2" />
                        {t("fieldFix.detailDownloadPdf")}
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                {/* QM additional uploads (read-only cascade) */}
                {fieldFix.id && (
                  <Card className="border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                    <CardHeader className="bg-slate-50/50 border-b border-slate-100 py-4">
                      <CardTitle className="text-base font-bold text-slate-900">QM additional documents</CardTitle>
                      <CardDescription className="text-slate-500 text-sm">Documents the QM creator attached to this field fix.</CardDescription>
                    </CardHeader>
                    <CardContent className="p-6">
                      <FieldFixAdditionalDocumentsPanel
                        fieldFixId={fieldFix.id}
                        kind="qm_additional"
                        canUpload={false}
                        canDelete={false}
                        emptyText="No QM documents available."
                      />
                    </CardContent>
                  </Card>
                )}

                {/* Per-region uploads (read-only cascade for this RO's region) */}
                {fieldFix.id && roRegionId && !isGdView && (
                  <Card className="border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                    <CardHeader className="bg-slate-50/50 border-b border-slate-100 py-4">
                      <CardTitle className="text-base font-bold text-slate-900">Region-specific additional documents</CardTitle>
                      <CardDescription className="text-slate-500 text-sm">Documents uploaded by CS-HQ / CS Approver for this region.</CardDescription>
                    </CardHeader>
                    <CardContent className="p-6">
                      <FieldFixAdditionalDocumentsPanel
                        fieldFixId={fieldFix.id}
                        kind="region_additional"
                        regionId={roRegionId}
                        canUpload={false}
                        canDelete={false}
                        emptyText="No additional documents for this region."
                      />
                    </CardContent>
                  </Card>
                )}

                {/* CS-HQ Documents — separate section (region-specific) */}
                <Card className="border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                  <CardHeader className="bg-slate-50/50 border-b border-slate-100 py-4">
                    <CardTitle className="text-base font-bold text-slate-900">
                      {isGdView ? t("fieldFix.roCshqDocumentsTitleGd") : t("fieldFix.roCshqDocumentsTitleRo")}
                    </CardTitle>
                    <CardDescription className="text-slate-500 text-sm">
                      {isGdView ? t("fieldFix.roCshqDocumentsDescGd") : t("fieldFix.roCshqDocumentsDescRo")}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-6">
                    {regionReleases.filter((r) => r.documents_generated_at).length === 0 ? (
                      <div className="py-8 text-center text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                        <FileText className="h-10 w-10 mx-auto mb-2 opacity-50" />
                        <p className="text-sm font-medium">{t("fieldFix.roNoCshqDocsTitle")}</p>
                        <p className="text-xs text-slate-400 mt-1">{t("fieldFix.roNoCshqDocsDesc")}</p>
                      </div>
                    ) : (
                      <ul className="space-y-3">
                        {regionReleases.filter((r) => r.documents_generated_at).map((r) => (
                          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 border-b border-slate-100 last:border-0">
                            <div>
                              <p className="font-medium text-slate-800">{r.region_name}</p>
                              <p className="text-xs text-slate-500">
                                {r.region_code} · {t("fieldFix.roDocsGeneratedPrefix")}{" "}
                                {r.documents_generated_at ? new Date(r.documents_generated_at).toLocaleDateString() : ""}
                                {r.released_to_rc_at ? t("fieldFix.roReleasedToRoSuffix") : ""}
                              </p>
                            </div>
                            <div className="flex gap-2">
                              <Button variant="outline" size="sm" className="border-slate-200" onClick={() => handleDownload("cover_letter")}>
                                <FileDown className="h-4 w-4 mr-1" />
                                {t("fieldFix.coverLetter")}
                              </Button>
                              <Button variant="outline" size="sm" className="border-slate-200" onClick={() => handleDownload("work_order")}>
                                <FileDown className="h-4 w-4 mr-1" />
                                {t("fieldFix.workOrder")}
                              </Button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="progress" className="mt-0">
              <Card className="border border-slate-200 rounded-xl shadow-sm overflow-hidden" data-figma="1695-32894">
                <CardHeader className="bg-slate-50/50 border-b border-slate-100 py-4">
                  <CardTitle className="text-base font-bold text-slate-900">{t("fieldFix.roMarketWiseTitle")}</CardTitle>
                  <CardDescription className="text-slate-500 text-sm">{t("fieldFix.roMarketWiseDesc")}</CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="std-data-table w-full text-sm">
                      <thead>
                        <tr>
                          <th className="text-left font-medium">{t("fieldFix.roThMarket")}</th>
                          <th className="text-right font-medium">{t("fieldFix.roThTotalVehicle")}</th>
                          <th className="text-right font-medium">{t("fieldFix.roThVehicleProcess")}</th>
                          <th className="text-right font-medium">{t("fieldFix.roThVehicleOpen")}</th>
                          <th className="text-right font-medium">{t("fieldFix.roThCompletion")}</th>
                          <th className="text-left font-medium">{t("fieldFix.roThStartDate")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {marketRows.length === 0 ? (
                          <tr>
                            <td className="text-center text-slate-500" colSpan={6}>
                              {t("fieldFix.roMarketWiseEmpty")}
                            </td>
                          </tr>
                        ) : (
                          marketRows.map((row, idx) => (
                            <tr key={`${row.market}-${idx}`}>
                              <td className="font-medium">{row.market || t("fieldFix.overviewEmDash")}</td>
                              <td className="text-right">{row.total}</td>
                              <td className="text-right">{row.processed}</td>
                              <td className="text-right">{row.open}</td>
                              <td className="text-right font-medium">{row.progress}%</td>
                              <td className="text-[#6A7282]">{fieldFix.qmReleaseDate || t("fieldFix.overviewEmDash")}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>

        {/* Figma 1660-58192: canonical 8-step pipeline status sidebar */}
        <aside className="space-y-6" data-figma="1660-58192">
          <Card className="border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <CardHeader className="bg-slate-50/50 border-b border-slate-100 py-4">
              <CardTitle className="text-sm font-bold text-slate-900">{t("fieldFix.detailApprovalStatus")}</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <RoCanonicalPipelineSidebar fieldFix={fieldFix} approvalHistory={approvalHistory} />
            </CardContent>
          </Card>
        </aside>
      </div>
      </div>

      {/* Release to GD modal — Figma 1660-58192 */}
      <Dialog open={showReleaseToGdModal} onOpenChange={setShowReleaseToGdModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("fieldFix.roReleaseToGdModalTitle")}</DialogTitle>
            <CardDescription>{t("fieldFix.roReleaseToGdModalBody")}</CardDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {countriesInScope.length > 0 && (
              <p className="text-xs text-slate-600">
                <span className="font-medium text-slate-700">{t("fieldFix.roMarketsInScopeLabel")} </span>
                {countriesInScope.join(", ")}
              </p>
            )}
            {gdRecipientsHint && (
              <p className="text-sm text-amber-800 bg-amber-50 border border-amber-100 rounded-md px-3 py-2">{gdRecipientsHint}</p>
            )}
            <div className="space-y-2">
              <Label>{t("fieldFix.roCountriesToRelease")}</Label>
              {gdRecipientsLoading ? (
                <div className="h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 flex items-center text-sm text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  {t("fieldFix.roLoadingMarkets")}
                </div>
              ) : countriesInScope.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                  {t("fieldFix.roNoCountriesFound")}
                </div>
              ) : (
                <ul className="rounded-lg border border-slate-200 divide-y divide-slate-100 max-h-48 overflow-y-auto">
                  {countriesInScope.map((country) => {
                    const alreadyReleased = isCountryAlreadyReleased(country);
                    const checked = alreadyReleased || selectedGdCountries.includes(country);
                    return (
                      <li key={country} className="flex items-center gap-3 px-3 py-2.5">
                        <Checkbox
                          id={`gd-country-${country}`}
                          checked={checked}
                          disabled={alreadyReleased}
                          onCheckedChange={() => {
                            if (alreadyReleased) return;
                            setSelectedGdCountries((prev) =>
                              prev.includes(country) ? prev.filter((c) => c !== country) : [...prev, country],
                            );
                          }}
                        />
                        <label
                          htmlFor={`gd-country-${country}`}
                          className={cn(
                            "text-sm flex-1",
                            alreadyReleased ? "text-slate-500 cursor-default" : "text-slate-800 cursor-pointer",
                          )}
                        >
                          {country}
                          {alreadyReleased ? (
                            <span className="ml-2 text-xs text-slate-400">
                              ({t("fieldFix.roAlreadyReleasedToGd", { defaultValue: "Already released" })})
                            </span>
                          ) : null}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
              {!gdRecipientsLoading && countriesInScope.length > 0 && (
                <p className="text-xs text-slate-500">
                  {t("fieldFix.roGdUsersHintPrefix")}{" "}
                  <span className="font-medium text-slate-700">
                    {selectedGdUserCount > 0
                      ? t("fieldFix.roGdUsersCount", { count: selectedGdUserCount })
                      : t("fieldFix.roGdUsersNone")}
                  </span>
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label>{t("fieldFix.roUploadDocumentsLabel")}</Label>
              <div className="h-20 rounded-lg border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center text-sm text-slate-500">
                <Upload className="h-5 w-5 mr-2" />
                {t("fieldFix.roClickOrDragFiles")}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowReleaseToGdModal(false)}>{t("fieldFix.detailCancel")}</Button>
            <Button onClick={handleReleaseToGd} disabled={actionLoading || !canSubmitGdRelease}>
              {actionLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Send className="h-4 w-4 mr-2" />}
              {t("fieldFix.roReleaseToGd")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showHoldModal} onOpenChange={setShowHoldModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("fieldFix.roHoldModalTitle")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-slate-600">{t("fieldFix.roHoldModalBody")}</p>
          <div className="space-y-2 py-4">
            <Label htmlFor="hold-remarks">{t("fieldFix.roHoldRemarksLabel")}</Label>
            <Textarea id="hold-remarks" value={holdRemarks} onChange={(e) => setHoldRemarks(e.target.value)} placeholder={t("fieldFix.roHoldPlaceholder")} rows={4} className="resize-none" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowHoldModal(false)}>{t("fieldFix.detailCancel")}</Button>
            <Button variant="destructive" onClick={handlePutOnHold} disabled={actionLoading}>
              {actionLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              {t("fieldFix.roPutOnHold")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <VersionHistoryDialog
        open={showVersionHistory}
        onOpenChange={setShowVersionHistory}
        fieldFixName={fieldFix.name}
        versions={versionTimeline}
      />
    </div>
  );
}

/**
 * Canonical 8-step pipeline sidebar tuned to the RO visual style (left-border
 * rail, small dots, lighter typography). Drives state and timestamps from
 * `field_fix_approval_history` via `buildPipelineMilestones`.
 */
function RoCanonicalPipelineSidebar({
  fieldFix,
  approvalHistory,
}: {
  fieldFix: FieldFix;
  approvalHistory: ApprovalHistoryEntry[];
}) {
  const { t } = useTranslation();
  /**
   * Render with pending steps at the top so RO users immediately see what's
   * next; completed steps anchor the bottom.
   */
  const milestones = useMemo(
    () => buildPipelineMilestones(fieldFix, approvalHistory).slice().reverse(),
    [fieldFix, approvalHistory],
  );
  return (
    <div className="relative pl-5 border-l-2 border-slate-200 space-y-5">
      {milestones.map((m) => {
        const statusLine = formatPipelineMilestoneStatusLine(m, t);
        const dotClass =
          m.state === "completed"
            ? "bg-green-500"
            : m.state === "in_progress"
              ? "bg-amber-400 animate-pulse"
              : m.state === "returned"
                ? "bg-rose-400"
                : "bg-slate-200";
        return (
          <div key={m.key} className="relative">
            <span
              className={cn(
                "absolute -left-[21px] top-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white",
                dotClass,
              )}
            />
            <p className="text-sm font-medium text-slate-800">{t(m.titleKey)}</p>
            <p className="text-xs text-slate-500">{statusLine}</p>
          </div>
        );
      })}
    </div>
  );
}
