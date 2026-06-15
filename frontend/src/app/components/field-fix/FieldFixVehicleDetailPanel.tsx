import { useState, useEffect, useMemo } from "react";
import type { LucideIcon } from "lucide-react";
import type { FieldFix, UserRole } from "../../App";
import { api } from "../../../lib/api";
import { parseUuid } from "../../../utils/parseRouteId";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "../ui/card";
import {
  CheckCircle2,
  FileDown,
  Loader2,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Truck,
  Car,
  Globe,
  Download,
} from "lucide-react";
import { StandardVinTable } from "./StandardVinTable";
import { normalizeToStandardVinRow } from "./standardVinRow";
import { cn } from "../ui/utils";
import { formatCountryListPreview } from "./formatCountryListPreview";
import { FieldFixVinValidationSummaryCards } from "./FieldFixVinValidationSummaryCards";
import { hasVinValidationSummary } from "../../lib/vinValidationSummary";

const QM_APPROVER_ROLES: UserRole[] = ["fa_staff", "pst_l4", "qm_l4", "qm_l3"];

function isQmApproverChainRole(role: UserRole): boolean {
  return QM_APPROVER_ROLES.includes(role);
}

/** RC/GD detail payloads scope `vinRows` by region/country; global `totalVINs` is not used for KPIs. */
function usesScopedVinKpis(role: UserRole): boolean {
  return role === "ro" || role === "gd";
}

function countCompletedVinRows(rows: Record<string, unknown>[]): number {
  return rows.filter((r) => {
    const status = String(r.status ?? "").trim().toLowerCase();
    if (status === "completed") return true;
    const completion = r.completion_date ?? r.completed_at;
    return completion != null && String(completion).trim() !== "";
  }).length;
}

function VehicleDetailSummaryCard({
  label,
  value,
  icon: Icon,
  valueClassName,
  valueTitle,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  /** e.g. tabular-nums for counts */
  valueClassName?: string;
  /** Full text for hover (e.g. full country list) */
  valueTitle?: string;
}) {
  return (
    <div className="relative rounded-xl border border-slate-200 bg-white p-4">
      <Icon className="absolute right-3 top-3 h-5 w-5 text-[#D80C0C]/85" aria-hidden />
      <p
        title={valueTitle}
        className={cn("font-bold text-slate-900 pr-8 break-words", valueClassName ?? "text-2xl tabular-nums")}
      >
        {value}
      </p>
      <p className="text-xs text-slate-500 font-medium mt-1">{label}</p>
    </div>
  );
}

export function FieldFixVehicleDetailPanel({
  fieldFix,
  userRole,
  onDownload,
  countryPreviewNames,
  /** Query string without leading `?` — e.g. `rc_region_id=uuid` or `gd_country=India` for scoped VIN XLSX. */
  vinListDownloadQuery,
  disableVinExport = false,
}: {
  fieldFix: FieldFix;
  userRole: UserRole;
  onDownload?: () => void;
  /** Unique country names from VIN rows — enables truncated multi-country display */
  countryPreviewNames?: string[];
  vinListDownloadQuery?: string;
  /** When true, hides/disables the VIN XLSX export control (e.g. RO before CS release). */
  disableVinExport?: boolean;
}) {
  const rawVinRows = Array.isArray(fieldFix.vinRows) ? fieldFix.vinRows : [];
  const standardVinRows = rawVinRows.map((v: Record<string, unknown>) =>
    normalizeToStandardVinRow(v, { defaultCountry: fieldFix.countryName }),
  );

  const scopedVinKpis = usesScopedVinKpis(userRole);
  const total = scopedVinKpis
    ? standardVinRows.length
    : fieldFix.totalVINs || standardVinRows.length || 0;
  const completed = scopedVinKpis
    ? countCompletedVinRows(rawVinRows)
    : fieldFix.completedVINs || 0;
  const pending = Math.max(0, total - completed);
  const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;
  const totalVinLabel = scopedVinKpis ? "Affected VINs" : "Total VINs";
  const affectedVehiclesSubtitle = scopedVinKpis
    ? `${total.toLocaleString()} affected VINs in your scope`
    : `${total.toLocaleString()} VINs across all regions`;

  const approverSummaryOnly = isQmApproverChainRole(userRole);

  const affectedModelsLabel = useMemo(() => {
    const parts = [fieldFix.vehicleModelName, fieldFix.subAggregate, fieldFix.aggregate]
      .map((s) => (s || "").trim())
      .filter(Boolean);
    const uniq = [...new Set(parts)];
    return uniq.length ? uniq.join(", ") : "—";
  }, [fieldFix.vehicleModelName, fieldFix.subAggregate, fieldFix.aggregate]);

  const countriesLabel = useMemo(() => {
    const c = (fieldFix.countryName || "").trim();
    return c || "—";
  }, [fieldFix.countryName]);

  const countryLine = useMemo(() => {
    if (countryPreviewNames?.length) {
      const { visible, overflow, fullLabel } = formatCountryListPreview(countryPreviewNames);
      const text =
        overflow > 0 ? `${visible.join(", ")} +${overflow}` : visible.join(", ") || "—";
      return { text, title: fullLabel };
    }
    return { text: countriesLabel, title: countriesLabel };
  }, [countryPreviewNames, countriesLabel]);

  const [vinSearch, setVinSearch] = useState("");
  const [approverVinPage, setApproverVinPage] = useState(1);
  const [previewVinPage, setPreviewVinPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  const filteredVinRowsForApprover = useMemo(() => {
    const q = vinSearch.trim().toUpperCase();
    if (!q) return standardVinRows;
    return standardVinRows.filter((r) => r.vin.toUpperCase().includes(q));
  }, [standardVinRows, vinSearch]);

  useEffect(() => {
    setApproverVinPage(1);
    setPreviewVinPage(1);
  }, [vinSearch, fieldFix.id]);

  const APPROVER_VIN_PAGE_SIZE = 10;
  const PREVIEW_VIN_PAGE_SIZE = 20;
  const approverTotalFiltered = filteredVinRowsForApprover.length;
  const approverTotalPages = Math.max(1, Math.ceil(approverTotalFiltered / APPROVER_VIN_PAGE_SIZE) || 1);
  const approverPage = Math.min(Math.max(1, approverVinPage), approverTotalPages);
  const approverPageStart = (approverPage - 1) * APPROVER_VIN_PAGE_SIZE;
  const approverPageRows = filteredVinRowsForApprover.slice(
    approverPageStart,
    approverPageStart + APPROVER_VIN_PAGE_SIZE,
  );
  const approverShowingCount = approverPageRows.length;

  const previewVinTotal = standardVinRows.length;
  const previewTotalPages = Math.max(1, Math.ceil(previewVinTotal / PREVIEW_VIN_PAGE_SIZE) || 1);
  const previewPage = Math.min(Math.max(1, previewVinPage), previewTotalPages);
  const previewPageStart = (previewPage - 1) * PREVIEW_VIN_PAGE_SIZE;
  const previewPageRows = standardVinRows.slice(
    previewPageStart,
    previewPageStart + PREVIEW_VIN_PAGE_SIZE,
  );
  const previewShowingCount = previewPageRows.length;
  const handleExport = async () => {
    if (disableVinExport) return;
    setExporting(true);
    try {
      const safeFieldFixId = parseUuid(fieldFix.id);
      if (!safeFieldFixId) throw new Error("Invalid field fix id");
      const params = new URLSearchParams(
        vinListDownloadQuery != null ? String(vinListDownloadQuery).replace(/^\?/, "") : "",
      );
      await api.fieldFixes.downloadDocumentToFile(safeFieldFixId, "vin_list", {
        regionId: params.get("region_id"),
        roRegionId: params.get("rc_region_id"),
        gdCountry: params.get("gd_country"),
        portalRole: (params.get("portal_role") as "ro" | "gd" | null) || undefined,
      });
    } catch {
      onDownload?.();
    } finally {
      setExporting(false);
    }
  };

  if (approverSummaryOnly) {
    const totalDisplay = (fieldFix.totalVINs ?? standardVinRows.length ?? 0).toLocaleString();
    const vinValidationSummary = fieldFix.vinValidationState?.summary;
    return (
      <div className="space-y-6">
        {hasVinValidationSummary(vinValidationSummary) ? (
          <FieldFixVinValidationSummaryCards summary={vinValidationSummary} />
        ) : null}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <VehicleDetailSummaryCard label="Total VINs" value={totalDisplay} icon={Truck} />
          <VehicleDetailSummaryCard
            label="Affected Models"
            value={affectedModelsLabel}
            icon={Car}
            valueClassName="text-lg sm:text-xl leading-snug"
          />
          <VehicleDetailSummaryCard
            label="Countries"
            value={countryLine.text}
            icon={Globe}
            valueClassName="text-lg sm:text-xl leading-snug"
            valueTitle={countryLine.title}
          />
        </div>

        <Card className="border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <CardHeader className="bg-slate-50/50 border-b border-slate-100 py-4 space-y-0">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="text-base font-bold text-slate-900">VIN List</CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px] sm:flex-initial sm:w-72">
                  <Input
                    type="search"
                    placeholder="Search by VIN Number"
                    value={vinSearch}
                    onChange={(e) => setVinSearch(e.target.value)}
                    className="h-10 pl-3 bg-white border-slate-200"
                    aria-label="Search by VIN number"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-10 w-10 shrink-0 border-[#D80C0C] text-[#D80C0C] hover:bg-red-50"
                  onClick={handleExport}
                  disabled={exporting || disableVinExport}
                  aria-label="Download VIN list"
                >
                  {exporting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <StandardVinTable
              rows={approverPageRows}
              startIndex={approverPageStart}
              emptyMessage={
                vinSearch.trim() ? "No VINs match your search." : "No VINs recorded"
              }
              vinDisplay="link"
            />
            {approverTotalFiltered > 0 ? (
              <div className="flex flex-col gap-3 border-t border-slate-100 bg-slate-50/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between text-sm text-slate-600">
                <p>
                  Showing{" "}
                  <span className="font-semibold text-slate-900">{approverShowingCount}</span> results
                  out of{" "}
                  <span className="font-semibold text-slate-900">
                    {approverTotalFiltered.toLocaleString()}
                  </span>
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    disabled={approverPage <= 1}
                    onClick={() => setApproverVinPage((p) => Math.max(1, p - 1))}
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="min-w-[5.5rem] text-center text-xs font-semibold tabular-nums text-slate-700">
                    {approverPage} of {approverTotalPages}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    disabled={approverPage >= approverTotalPages}
                    onClick={() => setApproverVinPage((p) => Math.min(approverTotalPages, p + 1))}
                    aria-label="Next page"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-2xl font-bold text-slate-900">{total}</p>
          <p className="text-xs text-slate-500 font-medium mt-1">{totalVinLabel}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-2xl font-bold text-green-600">{completed}</p>
          <p className="text-xs text-slate-500 font-medium mt-1">Completed</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-2xl font-bold text-amber-600">{pending}</p>
          <p className="text-xs text-slate-500 font-medium mt-1">Pending</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-2xl font-bold text-slate-900">{completionPct}%</p>
          <p className="text-xs text-slate-500 font-medium mt-1">Completion</p>
        </div>
      </div>

      {countryPreviewNames && countryPreviewNames.length > 0 ? (
        <div
          className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700"
          title={countryLine.title}
        >
          <Globe className="h-4 w-4 shrink-0 text-[#D80C0C]/85" aria-hidden />
          <span className="font-medium text-slate-600">Countries</span>
          <span className="min-w-0 break-words">{countryLine.text}</span>
        </div>
      ) : null}

      <Card className="border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <CardHeader className="bg-slate-50/50 border-b border-slate-100 py-4 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base font-bold text-slate-900">Affected Vehicles</CardTitle>
            <CardDescription className="text-slate-500 text-sm">{affectedVehiclesSubtitle}</CardDescription>
          </div>
          <Button variant="outline" size="sm" className="border-slate-200" onClick={handleExport} disabled={exporting || disableVinExport}>
            {exporting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <FileDown className="h-4 w-4 mr-2" />}
            Export VIN List
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {standardVinRows.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-500 bg-slate-50/30">
              <Truck className="h-10 w-10 mb-3 opacity-40" />
              <p className="text-sm font-medium mb-1">No VINs recorded</p>
            </div>
          ) : (
            <>
              <StandardVinTable rows={previewPageRows} startIndex={previewPageStart} />
              <div className="flex flex-col gap-3 border-t border-slate-100 bg-slate-50/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between text-sm text-slate-600">
                <p>
                  Showing{" "}
                  <span className="font-semibold text-slate-900">{previewShowingCount}</span> VINs
                  {previewTotalPages > 1 ? (
                    <>
                      {" "}
                      (rows {previewPageStart + 1}–{previewPageStart + previewShowingCount} of{" "}
                      <span className="font-semibold text-slate-900">
                        {previewVinTotal.toLocaleString()}
                      </span>
                      )
                    </>
                  ) : null}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    disabled={previewPage <= 1}
                    onClick={() => setPreviewVinPage((p) => Math.max(1, p - 1))}
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="min-w-[5.5rem] text-center text-xs font-semibold tabular-nums text-slate-700">
                    {previewPage} of {previewTotalPages}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    disabled={previewPage >= previewTotalPages}
                    onClick={() => setPreviewVinPage((p) => Math.min(previewTotalPages, p + 1))}
                    aria-label="Next page"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
