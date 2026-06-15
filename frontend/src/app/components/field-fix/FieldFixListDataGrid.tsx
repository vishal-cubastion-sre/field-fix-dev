import { useState, useMemo, type MouseEvent } from "react";
import { FieldFix } from "../../App";
import { api, type DBFieldFix } from "../../../lib/api";
import { Button } from "../ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui/table";
import { Badge } from "../ui/badge";
import {
  fieldFixTableTagButtonClass,
  fieldFixTableTagClass,
  linkActiveBlueTextClass,
  tagPalette,
  tagWscChipButtonClass,
} from "../tagPalette";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "../ui/sheet";
import { cn } from "../ui/utils";
import { Eye, Search, RotateCcw, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import "../../../modules/user-management/styles/Common.css";
import "../../../modules/user-management/pages/ManageUsers.css";
import "../FieldFixList.css";
import { formatFieldFixCampaignType } from "../../utils/fieldFixListI18n";
import {
  parseWscTokens,
  LocationListCell,
  buildVinDrilldownRows,
  buildWscDrilldownRows,
  buildRegionDrilldownRows,
  buildCountryDrilldownRows,
  DrilldownMetric,
  DrilldownTable,
  type DrilldownPanelKey,
} from "./releaseDrilldown";
import type { FieldFixGetByIdScope } from "./FieldFixListRoute";
import { FieldFixListColumnFilterHeader } from "./FieldFixListColumnFilters";
import type { FieldFixColumnFilters, FieldFixColumnFilterLovs } from "../../../lib/fieldFixColumnFilters";

export type FieldFixListGridLayout = "compact" | "wide";

export interface FieldFixListColumnFilterBundle {
  columnFilterDraft: FieldFixColumnFilters;
  columnFilters: FieldFixColumnFilters;
  patchColumnFilterDraft: (patch: Partial<FieldFixColumnFilters>) => void;
  applyColumnFilters: () => void;
  clearColumnFilter: (columnId: string) => void;
  isColumnFilterActive: (key: keyof FieldFixColumnFilters) => boolean;
  openFilterColumn: string | null;
  setOpenFilterColumn: (id: string | null) => void;
  openColumnFilter: (id: string) => void;
  filterLovs: FieldFixColumnFilterLovs;
  countrySearch: string;
  setCountrySearch: (v: string) => void;
  regionSearch: string;
  setRegionSearch: (v: string) => void;
  modelSearch: string;
  setModelSearch: (v: string) => void;
}

export type FieldFixStatusBadgeVariant = "draft" | "pending" | "released" | "returned" | "onHold" | "default";

export interface FieldFixListDataGridProps {
  layout: FieldFixListGridLayout;
  paginatedList: FieldFix[];
  fieldFixGetByIdScope?: FieldFixGetByIdScope;
  onViewDetail: (fieldFix: FieldFix) => void;
  getStatusBadgeVariant: (status: string) => FieldFixStatusBadgeVariant;
  getStatusLabel: (ff: FieldFix) => string;
  columnFilterBundle?: FieldFixListColumnFilterBundle;
}

function TableColumnHeaderLabel({ label, className }: { label: string; className?: string }) {
  return <span className={cn("leading-snug", className)}>{label}</span>;
}

/** Fixed widths for compact list — keeps headers and cells aligned when scrolling. */
const COMPACT_COL_WIDTHS = [
  220, // Field Fix Name
  100, // Type
  200, // WSC
  180, // Country
  140, // Region
  120, // QM Code
  150, // Status
  115, // Release Date
  115, // Target Date
  130, // Model
  105, // VIN Affected
  105, // VIN Completed
  130, // VIN Completion %
  90, // Version
  72, // Action
] as const;

const COMPACT_TABLE_MIN_WIDTH = COMPACT_COL_WIDTHS.reduce((sum, w) => sum + w, 0);

/** Wide (released / on-hold) layout — must match TableHead widths in render order. */
const WIDE_COL_WIDTHS = [
  150, 80, 114, 117, 117, 110, 220, 110, 100, 113, 123, 101, 100, 106, 130, 106, 144, 170, 110,
] as const;

const WIDE_TABLE_MIN_WIDTH = WIDE_COL_WIDTHS.reduce((sum, w) => sum + w, 0);

/** Blue link text aligned with compact Country/Region column body (`text-sm`). */
const fieldFixListLinkBlueSmClass = "text-sm !font-medium text-[#155DFC] leading-snug";

/** Shared Field Fix name cell (wide + compact tables): blue label, truncate, detail eye. */
function FieldFixNameWithEye({
  name,
  viewDetailLabel,
  onViewDetailClick,
  /** Match Country/Region text size on the compact table (`text-sm`). */
  matchCountryRegionTextSize = false,
}: {
  name: string;
  viewDetailLabel: string;
  onViewDetailClick: (e: MouseEvent<HTMLButtonElement>) => void;
  matchCountryRegionTextSize?: boolean;
}) {
  const linkClass = matchCountryRegionTextSize ? fieldFixListLinkBlueSmClass : linkActiveBlueTextClass;
  return (
    <div className="flex min-w-0 items-center gap-1">
      <span className={cn("truncate", linkClass)}>{name}</span>
      <button
        type="button"
        className="shrink-0 rounded p-0.5 text-[#155DFC] hover:opacity-80"
        aria-label={viewDetailLabel}
        onClick={onViewDetailClick}
      >
        <Eye className="h-4 w-4" />
      </button>
    </div>
  );
}

/** Shared WSC column: CFT-style pills; each chip opens the WSC drilldown sheet. */
function FieldFixWscChips({
  wscCode,
  onOpenWscPanel,
}: {
  wscCode: string | undefined;
  onOpenWscPanel: (e: MouseEvent<HTMLButtonElement>) => void;
}) {
  const tokens = parseWscTokens(wscCode);
  if (tokens.length === 0) return "—";
  return (
    <div className="ff-list-wsc-tag-wrap">
      {tokens.map((code, idx) => (
        <button
          type="button"
          key={`wsc-${idx}-${code}`}
          className={cn(tagWscChipButtonClass, "text-left transition hover:brightness-[0.97]")}
          onClick={onOpenWscPanel}
        >
          {code}
        </button>
      ))}
    </div>
  );
}

function CircularPercent({ pct }: { pct: number }) {
  const r = 14;
  const c = 2 * Math.PI * r;
  const offset = c - (pct / 100) * c;
  return (
    <div className="relative flex h-9 w-9 shrink-0 items-center justify-center">
      <svg width="36" height="36" className="-rotate-90" aria-hidden>
        <circle cx="18" cy="18" r={r} fill="none" className="stroke-slate-200" strokeWidth="2.5" />
        <circle
          cx="18"
          cy="18"
          r={r}
          fill="none"
          className="stroke-[#D80C0C]"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="absolute text-[10px] font-semibold leading-none text-[#364153]">{pct}%</span>
    </div>
  );
}

export function FieldFixListDataGrid({
  layout,
  paginatedList,
  fieldFixGetByIdScope,
  onViewDetail,
  getStatusBadgeVariant,
  getStatusLabel,
  columnFilterBundle,
}: FieldFixListDataGridProps) {
  const [falconSyncingId, setFalconSyncingId] = useState<string | null>(null);
  const [activeDrilldown, setActiveDrilldown] = useState<DrilldownPanelKey | null>(null);
  const [drilldownFieldFix, setDrilldownFieldFix] = useState<FieldFix | null>(null);
  const [drilldownDetails, setDrilldownDetails] = useState<Record<string, DBFieldFix>>({});
  const [drilldownLoading, setDrilldownLoading] = useState(false);
  const [countrySegFor, setCountrySegFor] = useState<FieldFix | null>(null);
  const { t } = useTranslation();

  const wideLayout = layout === "wide";

  const filterHeader = (columnId: string, title: string, className?: string) => {
    if (!columnFilterBundle) {
      return <TableColumnHeaderLabel label={title} className={className} />;
    }
    return (
      <FieldFixListColumnFilterHeader
        columnId={columnId}
        title={title}
        headerClassName={className}
        draft={columnFilterBundle.columnFilterDraft}
        applied={columnFilterBundle.columnFilters}
        patchDraft={columnFilterBundle.patchColumnFilterDraft}
        onApply={columnFilterBundle.applyColumnFilters}
        onClearColumnFilter={columnFilterBundle.clearColumnFilter}
        isActive={columnFilterBundle.isColumnFilterActive}
        openFilterColumn={columnFilterBundle.openFilterColumn}
        onOpenChange={columnFilterBundle.setOpenFilterColumn}
        onOpen={columnFilterBundle.openColumnFilter}
        lovs={columnFilterBundle.filterLovs}
        countrySearch={columnFilterBundle.countrySearch}
        setCountrySearch={columnFilterBundle.setCountrySearch}
        regionSearch={columnFilterBundle.regionSearch}
        setRegionSearch={columnFilterBundle.setRegionSearch}
        modelSearch={columnFilterBundle.modelSearch}
        setModelSearch={columnFilterBundle.setModelSearch}
      />
    );
  };

  const isFalconSyncedFor = (ff: FieldFix) => {
    if (ff.falconSynced === true) return true;
    if (ff.falconSynced === false) return false;
    return false;
  };

  const handleFalconSync = async (ff: FieldFix, e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (falconSyncingId) return;
    setFalconSyncingId(ff.id);
    try {
      const res = await api.fieldFixes.syncFalconById(ff.id);
      toast.success(res.message || t("fieldFix.falconStatusSynced"));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Falcon sync failed";
      toast.error(msg);
    } finally {
      setFalconSyncingId(null);
    }
  };

  const wideHeaderCellClass =
    "min-h-[76px] h-[76px] p-0 px-3 py-2 bg-[#F5F6F8] text-[#6A7282] text-xs font-medium leading-5 border-t border-b border-l border-[#E7E7E7] align-middle";
  const wideBodyCellClass =
    "h-[76px] p-0 px-3 py-2 text-[#364153] text-xs font-normal leading-5 border-b border-l border-[#E7E7E7] align-middle whitespace-normal";

  const selectedDrilldownDetail = drilldownFieldFix ? drilldownDetails[drilldownFieldFix.id] : undefined;

  const vinDrilldownRows = useMemo(
    () => (drilldownFieldFix ? buildVinDrilldownRows(drilldownFieldFix, selectedDrilldownDetail) : []),
    [drilldownFieldFix, selectedDrilldownDetail],
  );

  const wscDrilldownRows = useMemo(
    () => (drilldownFieldFix ? buildWscDrilldownRows(drilldownFieldFix, vinDrilldownRows) : []),
    [drilldownFieldFix, vinDrilldownRows],
  );

  const regionDrilldownRows = useMemo(
    () => (drilldownFieldFix ? buildRegionDrilldownRows(drilldownFieldFix, vinDrilldownRows) : []),
    [drilldownFieldFix, vinDrilldownRows],
  );

  const countryDrilldownRows = useMemo(
    () => (drilldownFieldFix ? buildCountryDrilldownRows(drilldownFieldFix, vinDrilldownRows) : []),
    [drilldownFieldFix, vinDrilldownRows],
  );

  const loadDrilldownDetail = async (fieldFix: FieldFix) => {
    setDrilldownFieldFix(fieldFix);
    if (drilldownDetails[fieldFix.id]) return;

    setDrilldownLoading(true);
    try {
      const detail = await api.fieldFixes.getById(fieldFix.id, fieldFixGetByIdScope);
      setDrilldownDetails((current) => ({ ...current, [fieldFix.id]: detail }));
    } catch {
      // Keep the suite open with fallback list data if detail fetch fails.
    } finally {
      setDrilldownLoading(false);
    }
  };

  const openDrilldownPanel = (panel: DrilldownPanelKey, fieldFix: FieldFix) => {
    setActiveDrilldown(panel);
    void loadDrilldownDetail(fieldFix);
  };

  const closeDrilldown = (open: boolean) => {
    if (!open) {
      setActiveDrilldown(null);
    }
  };

  const activeDrilldownTitle =
    activeDrilldown === "vin"
      ? "VIN Level Segregation"
      : activeDrilldown === "wsc"
        ? "WSC Code Detail"
        : activeDrilldown === "region"
          ? "Region Level Segregation"
          : activeDrilldown === "country"
            ? "Country Level Segregation"
            : "";

  return (
    <>
        <div className="relative users-table-container ff-field-fix-list-scroll">
          <div>
          <Table
            variant={wideLayout ? "default" : "data"}
            withScrollContainer={false}
            data-layout={wideLayout ? "wide" : "compact"}
            className={cn("ff-field-fix-list-table", wideLayout && "ff-field-fix-list-table--wide")}
            style={{ minWidth: wideLayout ? WIDE_TABLE_MIN_WIDTH : COMPACT_TABLE_MIN_WIDTH }}
            data-figma="2070-84271"
          >
            <colgroup>
              {(wideLayout ? WIDE_COL_WIDTHS : COMPACT_COL_WIDTHS).map((w, i) => (
                <col key={i} style={{ width: w, minWidth: w }} />
              ))}
            </colgroup>
              <TableHeader className={wideLayout ? "[&_tr]:border-b-0" : undefined}>
                <TableRow
                  className={
                    wideLayout
                      ? "h-[76px] border-0 bg-[#F5F6F8] hover:bg-[#F5F6F8] data-[state=selected]:bg-[#F5F6F8]"
                      : "border-0 hover:bg-transparent"
                  }
                >
                  {wideLayout ? (
                    <>
                      <TableHead className={`${wideHeaderCellClass} rounded-tl-[8px] w-[150px] min-w-[150px]`}>
                        <TableColumnHeaderLabel label={t("fieldFix.thFieldFixName")} />
                      </TableHead>
                      <TableHead className={`${wideHeaderCellClass} w-[80px] min-w-[80px]`}>
                        {filterHeader("type", t("fieldFix.thFieldFixType"))}
                      </TableHead>
                      <TableHead className={`${wideHeaderCellClass} w-[114px] min-w-[114px]`}>
                        <TableColumnHeaderLabel label={t("fieldFix.thFalconSyncStatus")} />
                      </TableHead>
                      <TableHead className={`${wideHeaderCellClass} w-[117px] min-w-[117px]`}>
                        {filterHeader("releaseDate", t("fieldFix.thReleaseDateQm"))}
                      </TableHead>
                      <TableHead className={`${wideHeaderCellClass} w-[117px] min-w-[117px]`}>
                        <TableColumnHeaderLabel label={t("fieldFix.thReleaseDateCs")} />
                      </TableHead>
                      <TableHead className={`${wideHeaderCellClass} w-[110px] min-w-[110px]`}>
                        {filterHeader("cft", t("fieldFix.thCftNo"))}
                      </TableHead>
                      <TableHead className={`${wideHeaderCellClass} w-[220px] min-w-[220px]`}>
                        {filterHeader("wsc", t("fieldFix.thWscCode"))}
                      </TableHead>
                      <TableHead className={`${wideHeaderCellClass} w-[110px] min-w-[110px]`}>
                        {filterHeader("country", t("fieldFix.thCountry"))}
                      </TableHead>
                      <TableHead className={`${wideHeaderCellClass} w-[100px] min-w-[100px]`}>
                        {filterHeader("region", t("fieldFix.thRegion"))}
                      </TableHead>
                      <TableHead className={`${wideHeaderCellClass} w-[113px] min-w-[113px]`}>
                        <TableColumnHeaderLabel label={t("fieldFix.thVinAffected")} />
                      </TableHead>
                      <TableHead className={`${wideHeaderCellClass} w-[123px] min-w-[123px]`}>
                        <TableColumnHeaderLabel label={t("fieldFix.thVinCompleted")} />
                      </TableHead>
                      <TableHead className={`${wideHeaderCellClass} w-[101px] min-w-[101px]`}>
                        {filterHeader("vinCompletion", t("fieldFix.thCompletePct"))}
                      </TableHead>
                      <TableHead className={`${wideHeaderCellClass} w-[100px] min-w-[100px]`}>
                        <TableColumnHeaderLabel label={t("fieldFix.thPendingVins")} />
                      </TableHead>
                      <TableHead className={`${wideHeaderCellClass} w-[106px] min-w-[106px]`}>
                        <TableColumnHeaderLabel label={t("fieldFix.thOnHoldVins")} />
                      </TableHead>
                      <TableHead className={`${wideHeaderCellClass} w-[130px] min-w-[130px]`}>
                        <TableColumnHeaderLabel label={t("fieldFix.thTargetDate")} />
                      </TableHead>
                      <TableHead className={`${wideHeaderCellClass} w-[106px] min-w-[106px]`}>
                        <TableColumnHeaderLabel label={t("fieldFix.thCurrentStatus")} />
                      </TableHead>
                      <TableHead className={`${wideHeaderCellClass} w-[144px] min-w-[144px]`}>
                        <TableColumnHeaderLabel label={t("fieldFix.thRemarks")} />
                      </TableHead>
                      <TableHead className={`${wideHeaderCellClass} w-[170px] min-w-[170px]`}>
                        <TableColumnHeaderLabel label={t("fieldFix.thVersionHistory")} />
                      </TableHead>
                      <TableHead
                        className={`${wideHeaderCellClass} rounded-tr-[8px] border-r border-[#E7E7E7] w-[110px] min-w-[110px] text-right pr-4`}
                      >
                        {t("fieldFix.thAction")}
                      </TableHead>
                    </>
                  ) : (
                    <>
                      <TableHead className="text-slate-700 font-semibold text-xs uppercase tracking-wider py-3.5 pl-4">
                        <TableColumnHeaderLabel label={t("fieldFix.thFieldFixName")} />
                      </TableHead>
                      <TableHead className="text-slate-700 font-semibold text-xs uppercase tracking-wider py-3.5">
                        {filterHeader("type", t("fieldFix.thType"))}
                      </TableHead>
                      <TableHead className="text-slate-700 font-semibold text-xs uppercase tracking-wider py-3.5">
                        {filterHeader("wsc", t("fieldFix.thWscCode"))}
                      </TableHead>
                      <TableHead className="text-slate-700 font-semibold text-xs uppercase tracking-wider py-3.5">
                        {filterHeader("country", t("fieldFix.thCountry"))}
                      </TableHead>
                      <TableHead className="text-slate-700 font-semibold text-xs uppercase tracking-wider py-3.5">
                        {filterHeader("region", t("fieldFix.thRegion"))}
                      </TableHead>
                      <TableHead className="text-slate-700 font-semibold text-xs uppercase tracking-wider py-3.5">
                        {filterHeader("qm", t("fieldFix.thQmCode"))}
                      </TableHead>
                      <TableHead className="text-slate-700 font-semibold text-xs uppercase tracking-wider py-3.5">
                        {filterHeader("status", t("fieldFix.thStatus"))}
                      </TableHead>
                      <TableHead className="text-slate-700 font-semibold text-xs uppercase tracking-wider py-3.5">
                        {filterHeader("releaseDate", t("fieldFix.thReleaseDate"))}
                      </TableHead>
                      <TableHead className="text-slate-700 font-semibold text-xs uppercase tracking-wider py-3.5">
                        <TableColumnHeaderLabel label={t("fieldFix.thTargetDate")} />
                      </TableHead>
                      <TableHead className="text-slate-700 font-semibold text-xs uppercase tracking-wider py-3.5">
                        {filterHeader("model", t("fieldFix.thModel"))}
                      </TableHead>
                      <TableHead className="text-slate-700 font-semibold text-xs uppercase tracking-wider py-3.5">
                        <TableColumnHeaderLabel label={t("fieldFix.thVinAffected")} />
                      </TableHead>
                      <TableHead className="text-slate-700 font-semibold text-xs uppercase tracking-wider py-3.5">
                        <TableColumnHeaderLabel label={t("fieldFix.thVinCompleted")} />
                      </TableHead>
                      <TableHead className="text-slate-700 font-semibold text-xs uppercase tracking-wider py-3.5">
                        {filterHeader("vinCompletion", t("fieldFix.thVinCompletionPct"))}
                      </TableHead>
                      <TableHead className="text-slate-700 font-semibold text-xs uppercase tracking-wider py-3.5">
                        <TableColumnHeaderLabel label={t("fieldFix.thVersion")} />
                      </TableHead>
                      <TableHead className="text-slate-700 font-semibold text-xs uppercase tracking-wider py-3.5 text-right pr-4">
                        {t("fieldFix.thAction")}
                      </TableHead>
                    </>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedList.length === 0 ? (
                  <TableRow data-figma="2070-86844">
                    <TableCell colSpan={wideLayout ? 19 : 15} className="h-64 text-center">
                      <div className="flex flex-col items-center justify-center text-slate-500 gap-2">
                        <Search className="h-10 w-10 text-slate-300" />
                        <p className="text-base font-medium text-slate-600">{t("fieldFix.noResultsTitle")}</p>
                        <p className="text-sm text-slate-400">{t("fieldFix.noResultsHint")}</p>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedList.map((ff: FieldFix, rowIndex: number) => {
                    const vinPct = ff.totalVINs > 0 ? Math.round((ff.completedVINs / ff.totalVINs) * 100) : 0;
                    return (
                      <TableRow
                        key={ff.id}
                        className={
                          wideLayout
                            ? cn(
                                "group cursor-pointer border-0 align-middle data-[state=selected]:bg-transparent hover:bg-[#F5F6F8]",
                                rowIndex % 2 === 0 ? "bg-white" : "bg-[#FAFAFA]",
                              )
                            : "group border-b border-[#E7E7E7] hover:bg-[#F5F6F8] transition-colors cursor-pointer align-middle"
                        }
                        onClick={() => onViewDetail(ff)}
                        data-figma="2070-86844"
                      >
                        {wideLayout ? (
                          <>
                            <TableCell className={`${wideBodyCellClass} max-w-[150px]`}>
                              <FieldFixNameWithEye
                                name={ff.name}
                                viewDetailLabel={t("fieldFix.viewDetailAria")}
                                onViewDetailClick={(e) => {
                                  e.stopPropagation();
                                  onViewDetail(ff);
                                }}
                              />
                            </TableCell>
                            <TableCell className={wideBodyCellClass}>
                              <Badge
                                className={cn(
                                  "rounded-md border-0 px-2 py-1 text-[11px] font-medium leading-normal",
                                  ff.campaignType === "Recall"
                                    ? tagPalette.campaignRecall
                                    : ff.campaignType === "Service"
                                      ? tagPalette.campaignService
                                      : tagPalette.campaignOther,
                                )}
                              >
                                {formatFieldFixCampaignType(ff.campaignType || "Service", t)}
                              </Badge>
                            </TableCell>
                            <TableCell className={`${wideBodyCellClass}`}>
                              {isFalconSyncedFor(ff) ? (
                                <span className={cn(fieldFixTableTagClass, tagPalette.completed)}>
                                  <Check className="h-3 w-3 shrink-0" strokeWidth={2.5} />
                                  {t("fieldFix.falconStatusSynced")}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className={cn(fieldFixTableTagButtonClass, tagPalette.inProgress)}
                                  disabled={falconSyncingId === ff.id}
                                  onClick={(e) => void handleFalconSync(ff, e)}
                                >
                                  {falconSyncingId === ff.id ? (
                                    <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                                  ) : (
                                    <RotateCcw className="h-3 w-3 shrink-0" />
                                  )}
                                  {t("fieldFix.falconStatusSync")}
                                </button>
                              )}
                            </TableCell>
                            <TableCell className={wideBodyCellClass}>{ff.qmReleaseDate || "—"}</TableCell>
                            <TableCell className={wideBodyCellClass}>{ff.csReleaseDate || "—"}</TableCell>
                            <TableCell className={`${wideBodyCellClass} font-medium`}>{ff.cftNumber || "—"}</TableCell>
                            <TableCell className={`${wideBodyCellClass} !whitespace-normal overflow-hidden`}>
                              <FieldFixWscChips
                                wscCode={ff.wscCode}
                                onOpenWscPanel={(e) => {
                                  e.stopPropagation();
                                  openDrilldownPanel("wsc", ff);
                                }}
                              />
                            </TableCell>
                            <TableCell className={cn(wideBodyCellClass, "!whitespace-normal overflow-hidden")}>
                              <LocationListCell
                                value={ff.countryName}
                                linkClass={linkActiveBlueTextClass}
                                onOpenPrimary={(e) => {
                                  e.stopPropagation();
                                  openDrilldownPanel("country", ff);
                                }}
                                onOpenOverflow={(e) => {
                                  e.stopPropagation();
                                  setCountrySegFor(ff);
                                }}
                              />
                            </TableCell>
                            <TableCell className={cn(wideBodyCellClass, "!whitespace-normal overflow-hidden")}>
                              <LocationListCell
                                value={ff.regionCenter || ff.regionCode || undefined}
                                linkClass={linkActiveBlueTextClass}
                                onOpenPrimary={(e) => {
                                  e.stopPropagation();
                                  openDrilldownPanel("region", ff);
                                }}
                                onOpenOverflow={(e) => {
                                  e.stopPropagation();
                                  openDrilldownPanel("region", ff);
                                }}
                              />
                            </TableCell>
                            <TableCell className={wideBodyCellClass}>
                              <button
                                type="button"
                                className={cn(
                                  "tabular-nums hover:underline",
                                  linkActiveBlueTextClass,
                                )}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openDrilldownPanel("vin", ff);
                                }}
                              >
                                {ff.totalVINs.toLocaleString()}
                              </button>
                            </TableCell>
                            <TableCell className={`${wideBodyCellClass} font-semibold text-slate-900`}>
                              {ff.completedVINs.toLocaleString()}
                            </TableCell>
                            <TableCell className={`${wideBodyCellClass}`}>
                              <div className="flex items-center justify-center">
                                <CircularPercent pct={vinPct} />
                              </div>
                            </TableCell>
                            <TableCell className={`${wideBodyCellClass} font-semibold text-slate-900`}>
                              {Math.max(ff.totalVINs - ff.completedVINs, 0).toLocaleString()}
                            </TableCell>
                            <TableCell className={`${wideBodyCellClass} font-semibold text-slate-900`}>
                              {(
                                (ff as { onHoldVINs?: number }).onHoldVINs ??
                                (ff.status === "hold" ? Math.max(ff.totalVINs - ff.completedVINs, 0) : 0)
                              ).toLocaleString()}
                            </TableCell>
                            <TableCell className={wideBodyCellClass}>{ff.targetDate || "—"}</TableCell>
                             <TableCell className={wideBodyCellClass}>
                               <Badge variant={getStatusBadgeVariant(ff.status)} className="text-[10px] font-semibold rounded-md">
                                 {getStatusLabel(ff)}
                               </Badge>
                             </TableCell>
                            <TableCell className={`${wideBodyCellClass} !whitespace-normal`}>
                              <span className="line-clamp-2">{ff.remarks || "—"}</span>
                            </TableCell>
                            <TableCell className={`${wideBodyCellClass} font-medium`}>{ff.version ?? "—"}</TableCell>
                            <TableCell className={`${wideBodyCellClass} border-r border-[#E7E7E7] text-right pr-4`} onClick={(e) => e.stopPropagation()}>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 rounded-full text-slate-500 hover:text-[#D80C0C] hover:bg-red-50"
                                aria-label={t("fieldFix.viewDetailAria")}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onViewDetail(ff);
                                }}
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </>
                        ) : (
                          <>
                            <TableCell className="py-3 align-middle max-w-[260px] min-w-0 pl-4">
                              <FieldFixNameWithEye
                                name={ff.name}
                                viewDetailLabel={t("fieldFix.viewDetailAria")}
                                matchCountryRegionTextSize
                                onViewDetailClick={(e) => {
                                  e.stopPropagation();
                                  onViewDetail(ff);
                                }}
                              />
                            </TableCell>
                            <TableCell className="py-3 align-middle">
                              <Badge
                                className={cn(
                                  "rounded-md border-0 px-2 py-1 text-[11px] font-medium leading-normal",
                                  ff.campaignType === "Recall"
                                    ? tagPalette.campaignRecall
                                    : ff.campaignType === "Service"
                                      ? tagPalette.campaignService
                                      : tagPalette.campaignOther,
                                )}
                              >
                                {formatFieldFixCampaignType(ff.campaignType || "Service", t)}
                              </Badge>
                            </TableCell>
                            <TableCell className="py-3 align-middle !whitespace-normal overflow-hidden">
                              <FieldFixWscChips
                                wscCode={ff.wscCode}
                                onOpenWscPanel={(e) => {
                                  e.stopPropagation();
                                  openDrilldownPanel("wsc", ff);
                                }}
                              />
                            </TableCell>
                            <TableCell className="py-3 align-middle text-sm ff-list-country-cell">
                              <LocationListCell
                                value={ff.countryName}
                                linkClass={fieldFixListLinkBlueSmClass}
                                onOpenPrimary={(e) => {
                                  e.stopPropagation();
                                  openDrilldownPanel("country", ff);
                                }}
                                onOpenOverflow={(e) => {
                                  e.stopPropagation();
                                  setCountrySegFor(ff);
                                }}
                              />
                            </TableCell>
                            <TableCell className="py-3 align-middle text-sm ff-list-region-cell">
                              <LocationListCell
                                value={ff.regionCenter || ff.regionCode || undefined}
                                linkClass={fieldFixListLinkBlueSmClass}
                                onOpenPrimary={(e) => {
                                  e.stopPropagation();
                                  openDrilldownPanel("region", ff);
                                }}
                                onOpenOverflow={(e) => {
                                  e.stopPropagation();
                                  openDrilldownPanel("region", ff);
                                }}
                              />
                            </TableCell>
                            <TableCell className="py-3 text-slate-600 text-sm align-middle">{ff.qmCode || "—"}</TableCell>
                            <TableCell className="py-3 align-middle">
                               <Badge variant={getStatusBadgeVariant(ff.status)} className="text-[10px] font-semibold rounded-md">
                                 {getStatusLabel(ff)}
                               </Badge>
                             </TableCell>
                            <TableCell className="py-3 text-slate-600 text-sm align-middle">{ff.qmReleaseDate || "—"}</TableCell>
                            <TableCell className="py-3 text-slate-600 text-sm align-middle">{ff.targetDate || "—"}</TableCell>
                            <TableCell className="py-3 text-slate-600 text-sm align-middle">{ff.vehicleModelName || ff.vehicleCategory || "—"}</TableCell>
                            <TableCell className="py-3 font-semibold text-slate-900 align-middle">
                              <button
                                type="button"
                                className={cn("tabular-nums hover:underline", fieldFixListLinkBlueSmClass)}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openDrilldownPanel("vin", ff);
                                }}
                              >
                                {ff.totalVINs.toLocaleString()}
                              </button>
                            </TableCell>
                            <TableCell className="py-3 font-semibold text-slate-900 align-middle">{ff.completedVINs}</TableCell>
                            <TableCell className="py-3 align-middle">
                              <div className="flex items-center gap-2 min-w-[100px]">
                                <span className="text-xs font-semibold text-slate-700 w-8 shrink-0">{vinPct}%</span>
                                <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden max-w-[80px]">
                                  <div className="h-full rounded-full bg-[#D80C0C] transition-all" style={{ width: `${vinPct}%` }} />
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="py-3 text-slate-600 text-sm align-middle font-medium">{ff.version ?? "—"}</TableCell>
                            <TableCell className="py-3 text-right pr-4 align-middle" onClick={(e) => e.stopPropagation()}>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 rounded-full text-slate-500 hover:text-[#D80C0C] hover:bg-red-50"
                                aria-label={t("fieldFix.viewDetailAria")}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onViewDetail(ff);
                                }}
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </>
                        )}
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </div>

      {activeDrilldown && drilldownFieldFix ? (
        <Sheet open={activeDrilldown != null} onOpenChange={closeDrilldown}>
          <SheetContent side="right" className="w-[92vw] border-l border-[#E5E7EB] p-0 sm:max-w-[900px]">
            <SheetHeader className="border-b border-[#EAECF0] px-5 py-4 pr-12">
              <SheetTitle className="text-[16px] font-semibold text-[#111827]">{activeDrilldownTitle}</SheetTitle>
              <SheetDescription className="mt-1 inline-flex w-fit rounded-md bg-[#F2F4F7] px-2 py-1 text-[11px] font-medium text-[#475467]">
                {drilldownFieldFix.name || "Field Fix"}
              </SheetDescription>
            </SheetHeader>

            <div className="flex-1 overflow-auto p-4">
              {activeDrilldown === "vin" ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                    <DrilldownMetric label="Total" value={drilldownFieldFix.totalVINs.toLocaleString()} />
                    <DrilldownMetric label="Completed" value={drilldownFieldFix.completedVINs.toLocaleString()} />
                    <DrilldownMetric
                      label="In Progress"
                      value={Math.max(drilldownFieldFix.totalVINs - drilldownFieldFix.completedVINs, 0).toLocaleString()}
                    />
                    <DrilldownMetric label="Rows" value={vinDrilldownRows.length.toLocaleString()} />
                  </div>
                  {drilldownLoading ? null : (
                    <DrilldownTable
                      headers={["VIN Number", "WSC Code", "Region", "Country", "VIN Status", "Completion Date"]}
                      rows={vinDrilldownRows.map((row) => [
                        row.vin,
                        row.wscCode,
                        row.region,
                        row.country,
                        row.vinStatus,
                        row.completionDate,
                      ])}
                      emptyMessage="No VIN rows available."
                    />
                  )}
                </div>
              ) : null}

              {activeDrilldown === "wsc" ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <DrilldownMetric label="WSC Codes" value={wscDrilldownRows.length} />
                    <DrilldownMetric label="Regions" value={regionDrilldownRows.length} />
                    <DrilldownMetric label="Countries" value={countryDrilldownRows.length} />
                  </div>
                  <DrilldownTable
                    headers={["WSC Code", "Country", "Region"]}
                    rows={wscDrilldownRows.map((row) => [row.wscCode, row.countries, row.regions])}
                    emptyMessage="No WSC details available."
                  />
                </div>
              ) : null}

              {activeDrilldown === "region" ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <DrilldownMetric label="Regions" value={regionDrilldownRows.length} />
                    <DrilldownMetric label="Countries" value={countryDrilldownRows.length} />
                  </div>
                  <DrilldownTable
                    headers={["Regional Office", "Country List", "VINs Affected", "VINs Completed", "Field Fix Progress %"]}
                    rows={regionDrilldownRows.map((row) => [
                      row.region,
                      row.countries,
                      row.vinAffected.toLocaleString(),
                      row.vinCompleted.toLocaleString(),
                      `${row.progress}%`,
                    ])}
                    emptyMessage="No regional details available."
                  />
                </div>
              ) : null}

              {activeDrilldown === "country" ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <DrilldownMetric label="Countries" value={countryDrilldownRows.length} />
                    <DrilldownMetric label="VINs Affected" value={drilldownFieldFix.totalVINs.toLocaleString()} />
                    <DrilldownMetric label="VINs Completed" value={drilldownFieldFix.completedVINs.toLocaleString()} />
                  </div>
                  <DrilldownTable
                    headers={["Country", "VINs Affected", "VINs Completed", "Field Fix Progress %"]}
                    rows={countryDrilldownRows.map((row) => [
                      row.country,
                      row.vinAffected.toLocaleString(),
                      row.vinCompleted.toLocaleString(),
                      `${row.progress}%`,
                    ])}
                    emptyMessage="No country details available."
                  />
                </div>
              ) : null}
            </div>
          </SheetContent>
        </Sheet>
      ) : null}

      {countrySegFor ? (
        <Sheet
          open={countrySegFor != null}
          onOpenChange={(open) => {
            if (!open) setCountrySegFor(null);
          }}
        >
          <SheetContent side="right" className="w-[92vw] border-l border-[#E5E7EB] p-0 sm:max-w-[520px]">
            <SheetHeader className="border-b border-[#EAECF0] px-5 py-4 pr-12">
              <SheetTitle className="text-[16px] font-semibold text-[#111827]">Segregation</SheetTitle>
              <SheetDescription className="mt-1 inline-flex w-fit rounded-md bg-[#F2F4F7] px-2 py-1 text-[11px] font-medium text-[#475467]">
                {countrySegFor.name || "Field Fix"}
              </SheetDescription>
            </SheetHeader>
            <div className="p-5">
              <p className="text-[12px] text-[#667085]">Choose what you want to view.</p>
              <div className="mt-4 grid gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="justify-start"
                  onClick={() => {
                    const ff = countrySegFor;
                    setCountrySegFor(null);
                    openDrilldownPanel("country", ff);
                  }}
                >
                  Country Level Segregation
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="justify-start"
                  onClick={() => {
                    const ff = countrySegFor;
                    setCountrySegFor(null);
                    openDrilldownPanel("region", ff);
                  }}
                >
                  Region Level Segregation
                </Button>
              </div>
            </div>
          </SheetContent>
        </Sheet>
      ) : null}
    </>
  );
}
