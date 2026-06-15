import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { FieldFix } from "../../App";
import { api } from "../../../lib/api";
import type {
  DBFieldFix,
  FieldFixPart,
  ApprovalHistoryEntry,
  RegionReleaseEntry,
  FieldFixGdRecipientUser,
  FieldFixDocument,
  DocumentSharePickItem,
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
  Trash2,
  Car,
  Bell,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "../ui/utils";
import {
  normalizeToStandardVinRow,
  FieldFixPartsPanel,
  FieldFixVehicleDetailPanel,
  FieldFixRegionDocumentCascade,
  RoReleasedDocumentsPanel,
  GdDealerDocumentsPanel,
} from "../field-fix";
import {
  buildPipelineMilestones,
  formatPipelineMilestoneStatusLine,
  type ScopedRoRelease,
} from "../field-fix/buildPipelineMilestones";
import type { WorkProcedure } from "../field-fix";
import { FieldFixOverviewSection } from "../field-fix/FieldFixOverviewSection";
import { mapApiProceduresToWork } from "../field-fix/mapApiProcedures";
import { buildVersionTimeline } from "../field-fix/buildVersionTimeline";
import {
  buildVinDrilldownRows,
  buildCountryDrilldownRows,
  buildCountryMarketProgressRows,
} from "../field-fix/releaseDrilldown";
import { VersionHistoryDialog } from "../VersionHistoryDialog";
import { FieldFixVersionViewerDialog } from "../field-fix/FieldFixVersionViewerDialog";
import type { FieldFixScopeQuery } from "../../../lib/api";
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

/** Matches dashboard "New Field Fix" — red outline primary action */
const RO_PRIMARY_ACTION_BUTTON_CLASS =
  "h-10 min-w-[72px] gap-2 rounded-[8px] !border !border-[#D80C0C] !bg-white px-5 text-[14px] font-semibold !text-[#D80C0C] shadow-none hover:!bg-[#FEF2F2] disabled:!border-[#D80C0C] disabled:!text-[#D80C0C] disabled:opacity-50";

function findScopedRegionRelease(
  releases: RegionReleaseEntry[],
  roRegionId?: string | null,
): RegionReleaseEntry | null {
  const scope = roRegionId?.trim();
  if (!scope) return null;
  const scopeLower = scope.toLowerCase();
  return (
    releases.find(
      (row) =>
        String(row.region_id) === scope ||
        String(row.region_name ?? "").trim().toLowerCase() === scopeLower ||
        String(row.region_code ?? "").trim().toLowerCase() === scopeLower,
    ) ?? null
  );
}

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
  const [activeDocRegionId, setActiveDocRegionId] = useState<string | null>(null);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [viewingVersion, setViewingVersion] = useState<string | null>(null);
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
  const [releaseModalDocs, setReleaseModalDocs] = useState<FieldFixDocument[]>([]);
  const [releaseModalDocsLoading, setReleaseModalDocsLoading] = useState(false);
  const [releaseModalUploading, setReleaseModalUploading] = useState(false);
  const [releaseModalDeletingId, setReleaseModalDeletingId] = useState<string | null>(null);
  const [releaseModalDragging, setReleaseModalDragging] = useState(false);
  const releaseModalFileInputRef = useRef<HTMLInputElement>(null);
  const [cascadePickLoading, setCascadePickLoading] = useState(false);
  const [cascadePickItems, setCascadePickItems] = useState<DocumentSharePickItem[]>([]);
  const [selectedCascadeDocIds, setSelectedCascadeDocIds] = useState<string[]>([]);
  const [gdDealerDocs, setGdDealerDocs] = useState<FieldFixDocument[]>([]);
  const [gdDealerDocsLoading, setGdDealerDocsLoading] = useState(false);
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

  const refreshRegionReleases = useCallback(() => {
    if (!fieldFix?.id) return;
    const opts =
      !isGdView && roRegionId != null && String(roRegionId).trim() !== ""
        ? { rc_region_id: String(roRegionId).trim(), portal_role: "ro" as const }
        : undefined;
    api.fieldFixes.getRegionReleases(fieldFix.id, opts).then(setRegionReleases).catch(() => setRegionReleases([]));
  }, [fieldFix?.id, isGdView, roRegionId]);

  useEffect(() => {
    refreshRegionReleases();
  }, [refreshRegionReleases]);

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

  const refreshReleaseModalDocs = useCallback(async () => {
    if (!fieldFix?.id) return;
    setReleaseModalDocsLoading(true);
    try {
      const rows = await api.fieldFixes.listDocuments(fieldFix.id, {
        rc_region_id: roRegionId ?? undefined,
        portal_role: "ro",
      });
      const dealer = (Array.isArray(rows) ? rows : []).filter((d) => d.document_type === "other");
      setReleaseModalDocs(dealer);
    } catch {
      setReleaseModalDocs([]);
    } finally {
      setReleaseModalDocsLoading(false);
    }
  }, [fieldFix?.id, roRegionId]);

  const refreshCascadePicklist = useCallback(async () => {
    if (!fieldFix?.id) return;
    setCascadePickLoading(true);
    try {
      const pick = await api.fieldFixes.getRcGdCascadePicklist(fieldFix.id, roRegionId);
      const items = pick.items || [];
      setCascadePickItems(items);
      const defaults =
        pick.default_selected_ids?.length > 0
          ? pick.default_selected_ids
          : items.filter((i) => i.selected).map((i) => i.id);
      setSelectedCascadeDocIds(defaults);
    } catch {
      setCascadePickItems([]);
      setSelectedCascadeDocIds([]);
    } finally {
      setCascadePickLoading(false);
    }
  }, [fieldFix?.id, roRegionId]);

  useEffect(() => {
    if (isGdView || !showReleaseToGdModal || !fieldFix?.id) return;
    void refreshReleaseModalDocs();
    void refreshCascadePicklist();
  }, [isGdView, showReleaseToGdModal, fieldFix?.id, refreshReleaseModalDocs, refreshCascadePicklist]);

  const RELEASE_MODAL_ACCEPT =
    ".pdf,.doc,.docx,.xls,.xlsx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  const handleReleaseModalFiles = useCallback(
    async (files: File[]) => {
      if (!fieldFix?.id || files.length === 0) return;
      setReleaseModalUploading(true);
      try {
        const { documents } = await api.fieldFixes.uploadGdDealerDocuments(fieldFix.id, files);
        const added = Array.isArray(documents) ? documents.length : files.length;
        const newIds = (Array.isArray(documents) ? documents : []).map((d) => d.id).filter(Boolean);
        toast.success(added === 1 ? "Document uploaded" : `${added} documents uploaded`);
        await refreshReleaseModalDocs();
        await refreshCascadePicklist();
        if (newIds.length > 0) {
          setSelectedCascadeDocIds((prev) => [...new Set([...prev, ...newIds])]);
        }
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Upload failed";
        toast.error(msg);
      } finally {
        setReleaseModalUploading(false);
        if (releaseModalFileInputRef.current) releaseModalFileInputRef.current.value = "";
      }
    },
    [fieldFix?.id, refreshReleaseModalDocs],
  );

  const handleReleaseModalDelete = useCallback(
    async (doc: FieldFixDocument) => {
      if (!fieldFix?.id) return;
      if (!window.confirm(`Delete "${doc.file_name}"? This cannot be undone.`)) return;
      setReleaseModalDeletingId(doc.id);
      try {
        await api.fieldFixes.deleteDocument(fieldFix.id, doc.id);
        toast.success("Document deleted");
        await refreshReleaseModalDocs();
        await refreshCascadePicklist();
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Delete failed";
        toast.error(msg);
      } finally {
        setReleaseModalDeletingId(null);
      }
    },
    [fieldFix?.id, refreshReleaseModalDocs],
  );

  const procedures: WorkProcedure[] = useMemo(
    () => mapApiProceduresToWork(fieldFix.procedures),
    [fieldFix.procedures]
  );

  const versionScopeQuery: FieldFixScopeQuery = useMemo(() => {
    const scope: FieldFixScopeQuery = { portal_role: isGdView ? "gd" : "ro" };
    if (!isGdView && roRegionId != null && String(roRegionId).trim() !== "") {
      scope.rc_region_id = String(roRegionId).trim();
    }
    if (isGdView && gdCountryFilter != null && String(gdCountryFilter).trim() !== "") {
      scope.gd_country = String(gdCountryFilter).trim();
    }
    return scope;
  }, [isGdView, roRegionId, gdCountryFilter]);

  /**
   * Rows for the Market progress tab. GD: one row per country in scope.
   * RO/RC: one row per country with region label (country-level breakup).
   * Aggregates come from the server-scoped VIN list returned by `getById`.
   */
  const marketRows = useMemo(() => {
    const hasVins = Array.isArray(detail?.vins) && detail.vins.length > 0;
    if (!hasVins) {
      return [] as Array<{
        region?: string;
        country: string;
        total: number;
        processed: number;
        open: number;
        progress: number;
      }>;
    }
    const vinRows = buildVinDrilldownRows(fieldFix, detail);
    const toMetrics = (country: string, vinAffected: number, vinCompleted: number, progress: number, region?: string) => ({
      region,
      country,
      total: vinAffected,
      processed: vinCompleted,
      open: vinAffected - vinCompleted,
      progress,
    });
    if (isGdView) {
      return buildCountryDrilldownRows(fieldFix, vinRows).map((r) =>
        toMetrics(r.country, r.vinAffected, r.vinCompleted, r.progress),
      );
    }
    return buildCountryMarketProgressRows(fieldFix, vinRows).map((r) =>
      toMetrics(r.country, r.vinAffected, r.vinCompleted, r.progress, r.region),
    );
  }, [detail, fieldFix, isGdView]);

  const marketProgressColSpan = isGdView ? 6 : 7;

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

  const releasedToRoReleases = useMemo(
    () => regionReleases.filter((r) => Boolean(r.released_to_rc_at && r.documents_generated_at)),
    [regionReleases],
  );

  const isGdMarketReleased = useMemo(() => {
    if (!isGdView) return false;
    const released = fieldFix.gdReleaseCountries ?? detail?.gd_release_countries ?? [];
    if (!Array.isArray(released) || released.length === 0) return false;
    const market = gdCountryFilter != null ? String(gdCountryFilter).trim().toLowerCase() : "";
    if (!market) return true;
    return released.some((c) => String(c || "").trim().toLowerCase() === market);
  }, [isGdView, fieldFix.gdReleaseCountries, detail?.gd_release_countries, gdCountryFilter]);

  useEffect(() => {
    if (!isGdView || !fieldFix?.id || !isGdMarketReleased) {
      setGdDealerDocs([]);
      return;
    }
    let cancelled = false;
    setGdDealerDocsLoading(true);
    api.fieldFixes
      .listDocuments(fieldFix.id, { portal_role: "gd" })
      .then((rows) => {
        if (!cancelled) setGdDealerDocs(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!cancelled) setGdDealerDocs([]);
      })
      .finally(() => {
        if (!cancelled) setGdDealerDocsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isGdView, fieldFix?.id, isGdMarketReleased]);

  useEffect(() => {
    if (releasedToRoReleases.length === 0) {
      setActiveDocRegionId(null);
      return;
    }
    setActiveDocRegionId((prev) => {
      if (prev && releasedToRoReleases.some((r) => r.region_id === prev)) return prev;
      return releasedToRoReleases[0].region_id;
    });
  }, [releasedToRoReleases]);

  const activeReleasedRegion = useMemo(
    () => releasedToRoReleases.find((r) => r.region_id === activeDocRegionId) ?? null,
    [releasedToRoReleases, activeDocRegionId],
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

  const scopedRegionRelease = useMemo(
    () => findScopedRegionRelease(regionReleases, roRegionId),
    [regionReleases, roRegionId],
  );

  const displayStatus = fieldFix.rcRegionScopedStatus ?? fieldFix.status;

  const scopedRoRelease = useMemo<ScopedRoRelease | null>(() => {
    if (scopedRegionRelease?.released_to_gd_at) {
      return {
        releasedToGdAt: scopedRegionRelease.released_to_gd_at,
        releasedToGdBy: scopedRegionRelease.released_to_gd_by,
      };
    }
    if (fieldFix.rcRegionReleasedToGdAt) {
      return {
        releasedToGdAt: fieldFix.rcRegionReleasedToGdAt,
        releasedToGdBy: fieldFix.rcRegionReleasedToGdBy,
      };
    }
    return { releasedToGdAt: null };
  }, [
    scopedRegionRelease,
    fieldFix.rcRegionReleasedToGdAt,
    fieldFix.rcRegionReleasedToGdBy,
  ]);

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
        document_ids: selectedCascadeDocIds,
      });
      setShowReleaseToGdModal(false);
      setSelectedGdCountries([]);
      fetchApprovalHistory();
      refreshRegionReleases();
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

  const handleDownload = async (
    type: "cover_letter" | "work_order" | "vin_list",
    regionIdOverride?: string | null,
  ) => {
    try {
      const opts: {
        regionId?: string;
        roRegionId?: string;
        gdCountry?: string;
        portalRole?: "ro" | "gd";
      } = {};
      const scopedRegionId = regionIdOverride ?? activeDocRegionId ?? undefined;
      if (scopedRegionId) opts.regionId = scopedRegionId;
      if (!isGdView && roRegionId != null && String(roRegionId).trim() !== "") {
        opts.roRegionId = String(roRegionId).trim();
        opts.portalRole = "ro";
      }
      if (isGdView && gdCountryFilter != null && String(gdCountryFilter).trim() !== "") {
        opts.gdCountry = String(gdCountryFilter).trim();
        opts.portalRole = "gd";
      }
      await api.fieldFixes.downloadDocumentToFile(fieldFix.id, type, opts);
    } catch (err) {
      console.error("Document download failed", err);
    }
  };

  const isReleasedToGd =
    Boolean(scopedRegionRelease?.released_to_gd_at) ||
    fieldFix.rcRegionReleasedToGd === true ||
    displayStatus === "released";
  const isNewFromCshq = displayStatus === "pending_rc";
  const canReleaseToGd = Boolean(scopedRegionRelease?.released_to_rc_at) && !isReleasedToGd;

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
              <Badge variant={getStatusColor(displayStatus)} className="h-6 px-3 text-[11px] font-semibold uppercase tracking-wide">
                {getStatusLabel(displayStatus)}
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
              <Button
                variant="outline"
                size="sm"
                className={RO_PRIMARY_ACTION_BUTTON_CLASS}
                onClick={() => setShowReleaseToGdModal(true)}
                disabled={actionLoading}
              >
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
                {!isGdView && (
                  <FieldFixRegionDocumentCascade
                    releases={regionReleases}
                    highlightRegionId={roRegionId}
                  />
                )}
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
                  onDownload={() => handleDownload("vin_list", activeDocRegionId)}
                  disableVinExport={!isGdView && releasedToRoReleases.length === 0}
                  countryPreviewNames={countryPreviewNamesFromVins}
                  vinListDownloadQuery={
                    !isGdView && roRegionId != null && String(roRegionId).trim() !== ""
                      ? [
                          `rc_region_id=${encodeURIComponent(String(roRegionId).trim())}`,
                          "portal_role=ro",
                          activeDocRegionId
                            ? `region_id=${encodeURIComponent(activeDocRegionId)}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join("&")
                      : isGdView && gdCountryFilter != null && String(gdCountryFilter).trim() !== ""
                        ? `gd_country=${encodeURIComponent(String(gdCountryFilter).trim())}&portal_role=gd`
                        : undefined
                  }
                />
              </div>
            </TabsContent>

            <TabsContent value="documents" className="mt-0">
              <div className="space-y-6">
                {isGdView ? (
                  <Card className="border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                    <CardHeader className="bg-slate-50/50 border-b border-slate-100 py-4">
                      <CardTitle className="text-base font-bold text-slate-900">
                        {t("fieldFix.roCshqDocumentsTitleGd")}
                      </CardTitle>
                      <CardDescription className="text-slate-500 text-sm">
                        {t("fieldFix.roCshqDocumentsDescGd")}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="p-6">
                      {!isGdMarketReleased ? (
                        <div className="py-10 text-center text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                          <FileText className="h-10 w-10 mx-auto mb-3 opacity-50" />
                          <p className="text-sm font-medium text-slate-700">
                            {t("fieldFix.gdDealerDocumentsNotReleasedTitle")}
                          </p>
                          <p className="text-xs text-slate-500 mt-2 max-w-md mx-auto">
                            {t("fieldFix.gdDealerDocumentsNotReleasedDesc")}
                          </p>
                        </div>
                      ) : gdDealerDocsLoading ? (
                        <div className="py-10 flex items-center justify-center text-sm text-slate-500">
                          <Loader2 className="h-5 w-5 animate-spin mr-2" />
                          {t("fieldFix.roLoadingMarkets")}
                        </div>
                      ) : gdDealerDocs.length === 0 ? (
                        <div className="py-10 text-center text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                          <FileText className="h-10 w-10 mx-auto mb-3 opacity-50" />
                          <p className="text-sm font-medium text-slate-700">
                            {t("fieldFix.gdDealerDocumentsEmptyTitle")}
                          </p>
                          <p className="text-xs text-slate-500 mt-2 max-w-md mx-auto">
                            {t("fieldFix.gdDealerDocumentsEmptyDesc")}
                          </p>
                        </div>
                      ) : (
                        <GdDealerDocumentsPanel
                          fieldFixId={fieldFix.id}
                          documents={gdDealerDocs}
                          procedures={procedures}
                          previewData={{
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
                      )}
                    </CardContent>
                  </Card>
                ) : releasedToRoReleases.length === 0 ? (
                  <Card className="border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                    <CardContent className="py-12 text-center">
                      <FileText className="h-10 w-10 mx-auto mb-3 opacity-40 text-slate-400" />
                      <p className="text-sm font-medium text-slate-700">{t("fieldFix.roNoCshqDocsTitle")}</p>
                      <p className="text-xs text-slate-500 mt-2 max-w-md mx-auto">
                        Regional documents will appear here after CS Approver releases this field fix to your region.
                      </p>
                    </CardContent>
                  </Card>
                ) : (
                  <>
                    <Card className="border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                      <CardHeader className="bg-slate-50/50 border-b border-slate-100 py-4 flex flex-row items-center justify-between flex-wrap gap-4">
                        <div>
                          <CardTitle className="text-base font-bold text-slate-900">
                            {t("fieldFix.roCshqDocumentsTitleRo")}
                          </CardTitle>
                          <CardDescription className="text-slate-500 text-sm">
                            {activeReleasedRegion
                              ? `${activeReleasedRegion.region_name || activeReleasedRegion.region_code || "Region"} · released ${activeReleasedRegion.released_to_rc_at ? new Date(activeReleasedRegion.released_to_rc_at).toLocaleDateString() : ""}`
                              : t("fieldFix.roCshqDocumentsDescRo")}
                          </CardDescription>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {releasedToRoReleases.length > 1 &&
                            releasedToRoReleases.map((r) => (
                              <Button
                                key={r.region_id}
                                size="sm"
                                variant="outline"
                                className={
                                  activeDocRegionId === r.region_id
                                    ? "!border-[#6A7282] !bg-[#F5F6F8] !text-[#364153]"
                                    : "!border-slate-200 !text-slate-500"
                                }
                                onClick={() => setActiveDocRegionId(r.region_id)}
                              >
                                {r.region_name || r.region_code || "Region"}
                              </Button>
                            ))}
                        </div>
                      </CardHeader>
                      <CardContent className="p-0">
                        {activeDocRegionId ? (
                          <RoReleasedDocumentsPanel
                            fieldFixId={fieldFix.id}
                            regionId={activeDocRegionId}
                            roRegionId={roRegionId}
                            portalRole="ro"
                            procedures={procedures}
                            previewData={{
                              name: fieldFix.name,
                              wscCode: fieldFix.wscCode,
                              ffQmCodeNumber: fieldFix.qmCode,
                              regionName: activeReleasedRegion?.region_name ?? fieldFix.regionCenter,
                              regionCode: activeReleasedRegion?.region_code ?? fieldFix.regionCode,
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
                        ) : null}
                      </CardContent>
                    </Card>
                  </>
                )}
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
                          {!isGdView && (
                            <th className="text-left font-medium">{t("fieldFix.roThRegion")}</th>
                          )}
                          <th className="text-left font-medium">{t("fieldFix.roThCountry")}</th>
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
                            <td className="text-center text-slate-500" colSpan={marketProgressColSpan}>
                              {t("fieldFix.roMarketWiseEmpty")}
                            </td>
                          </tr>
                        ) : (
                          marketRows.map((row, idx) => (
                            <tr key={`${row.region ?? ""}-${row.country}-${idx}`}>
                              {!isGdView && (
                                <td className="font-medium">{row.region || t("fieldFix.overviewEmDash")}</td>
                              )}
                              <td className="font-medium">{row.country || t("fieldFix.overviewEmDash")}</td>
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
              <RoCanonicalPipelineSidebar
                fieldFix={fieldFix}
                approvalHistory={approvalHistory}
                scopedStatus={!isGdView ? displayStatus : undefined}
                scopedRoRelease={!isGdView ? scopedRoRelease : null}
              />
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
                    const checkboxClassName =
                      "size-[18px] shrink-0 rounded-[4px] border-2 border-solid border-[#D0D5DD] bg-white p-0 text-[#D80C0C] shadow-none data-[state=checked]:border-[#D80C0C] data-[state=checked]:bg-white data-[state=checked]:text-[#D80C0C] focus-visible:ring-0 disabled:opacity-100 [&_svg]:size-3.5";
                    const labelText = (
                      <span
                        className={cn(
                          "text-sm leading-snug flex-1",
                          alreadyReleased ? "text-slate-500" : "text-slate-800",
                        )}
                      >
                        {country}
                        {alreadyReleased ? (
                          <span className="ml-2 text-xs text-slate-400">
                            ({t("fieldFix.roAlreadyReleasedToGd", { defaultValue: "Already released" })})
                          </span>
                        ) : null}
                      </span>
                    );

                    if (alreadyReleased) {
                      return (
                        <li key={country} className="flex items-center gap-4 px-3 py-2.5 opacity-70">
                          <Checkbox className={checkboxClassName} checked={checked} disabled />
                          {labelText}
                        </li>
                      );
                    }

                    return (
                      <li key={country}>
                        <label className="!mb-0 !flex w-full cursor-pointer items-center gap-4 px-3 py-2.5 font-normal hover:bg-slate-50">
                          <Checkbox
                            className={checkboxClassName}
                            checked={checked}
                            onCheckedChange={() => {
                              setSelectedGdCountries((prev) =>
                                prev.includes(country) ? prev.filter((c) => c !== country) : [...prev, country],
                              );
                            }}
                          />
                          {labelText}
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
              <Label>Documents to send to GD</Label>
              {cascadePickLoading ? (
                <div className="flex items-center gap-2 text-xs text-slate-500 py-1">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading document package…
                </div>
              ) : cascadePickItems.length > 0 ? (
                <ul className="rounded-lg border border-slate-200 divide-y divide-slate-100 max-h-40 overflow-y-auto">
                  {cascadePickItems.map((item) => {
                    const checked = selectedCascadeDocIds.includes(item.id);
                    return (
                      <li key={item.id}>
                        <label className="flex cursor-pointer items-start gap-3 px-3 py-2 hover:bg-slate-50">
                          <Checkbox
                            className="mt-0.5"
                            checked={checked}
                            onCheckedChange={() => {
                              setSelectedCascadeDocIds((prev) =>
                                prev.includes(item.id)
                                  ? prev.filter((id) => id !== item.id)
                                  : [...prev, item.id],
                              );
                            }}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm text-slate-800">{item.label}</span>
                            <span className="block truncate text-xs text-slate-500">{item.file_name}</span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">No documents from CS are available to cascade.</p>
              )}
            </div>
            <div className="space-y-2">
              <Label>{t("fieldFix.roUploadDocumentsLabel")}</Label>
              <div
                role="button"
                tabIndex={0}
                aria-disabled={releaseModalUploading}
                onClick={() => {
                  if (!releaseModalUploading) releaseModalFileInputRef.current?.click();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    if (!releaseModalUploading) releaseModalFileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!releaseModalUploading) setReleaseModalDragging(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setReleaseModalDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setReleaseModalDragging(false);
                  if (releaseModalUploading) return;
                  const dropped = e.dataTransfer?.files ? Array.from(e.dataTransfer.files) : [];
                  if (dropped.length > 0) void handleReleaseModalFiles(dropped);
                }}
                className={cn(
                  "flex h-20 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed text-sm transition-colors",
                  releaseModalUploading
                    ? "cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400"
                    : releaseModalDragging
                      ? "border-slate-400 bg-slate-100 text-slate-700"
                      : "border-slate-200 bg-slate-50 text-slate-500 hover:border-slate-400 hover:bg-slate-100",
                )}
              >
                {releaseModalUploading ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span>Uploading…</span>
                  </>
                ) : (
                  <>
                    <Upload className="h-5 w-5" />
                    <span>{t("fieldFix.roClickOrDragFiles")}</span>
                  </>
                )}
                <input
                  ref={releaseModalFileInputRef}
                  type="file"
                  multiple
                  accept={RELEASE_MODAL_ACCEPT}
                  className="hidden"
                  onChange={(e) => {
                    const list = e.target.files ? Array.from(e.target.files) : [];
                    if (list.length > 0) void handleReleaseModalFiles(list);
                  }}
                />
              </div>
              {releaseModalDocsLoading ? (
                <div className="flex items-center gap-2 text-xs text-slate-500 py-1">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading documents…
                </div>
              ) : releaseModalDocs.length > 0 ? (
                <ul className="rounded-lg border border-slate-200 divide-y divide-slate-100 max-h-32 overflow-y-auto">
                  {releaseModalDocs.map((doc) => (
                    <li key={doc.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                      <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                      <span className="min-w-0 flex-1 truncate text-slate-700" title={doc.file_name}>
                        {doc.file_name}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0 text-slate-500 hover:text-red-600"
                        disabled={releaseModalDeletingId === doc.id || releaseModalUploading}
                        onClick={() => void handleReleaseModalDelete(doc)}
                        aria-label={`Delete ${doc.file_name}`}
                      >
                        {releaseModalDeletingId === doc.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Trash2 className="h-4 w-4" />
                        )}
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">
                  PDF, Word, or Excel files (max 10 MB each). GD users see these after you release.
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowReleaseToGdModal(false)}>{t("fieldFix.detailCancel")}</Button>
            <Button
              variant="outline"
              className={RO_PRIMARY_ACTION_BUTTON_CLASS}
              onClick={handleReleaseToGd}
              disabled={actionLoading || !canSubmitGdRelease}
            >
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
        fieldFixId={fieldFix.id}
        fieldFixName={fieldFix.name}
        versions={versionTimeline}
        scopeQuery={versionScopeQuery}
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
        scopeQuery={versionScopeQuery}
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
  scopedStatus,
  scopedRoRelease,
}: {
  fieldFix: FieldFix;
  approvalHistory: ApprovalHistoryEntry[];
  scopedStatus?: string;
  scopedRoRelease?: ScopedRoRelease | null;
}) {
  const { t } = useTranslation();
  /**
   * Render with pending steps at the top so RO users immediately see what's
   * next; completed steps anchor the bottom.
   */
  const milestones = useMemo(
    () =>
      buildPipelineMilestones(fieldFix, approvalHistory, {
        scopedStatus,
        scopedRoRelease,
      }).slice().reverse(),
    [fieldFix, approvalHistory, scopedStatus, scopedRoRelease],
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
