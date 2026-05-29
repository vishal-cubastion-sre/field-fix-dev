import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Filter,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import type { FieldFix } from "../../App";
import { api } from "../../../lib/api";
import {
  useFieldFixPagedQuery,
  type FieldFixPagedScope,
} from "../../../hooks/useFieldFixPagedQuery";
import type { DashboardAppliedFilters } from "../../../lib/dashboardFilters";
import type { FieldFixGetByIdScope } from "../field-fix/FieldFixListRoute";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "../ui/sheet";
import { cn } from "../ui/utils";
import { linkActiveBlueTextClass, tagWscChipClass } from "../tagPalette";
import {
  buildCountryDrilldownRows,
  buildRegionDrilldownRows,
  buildVinDrilldownRows,
  DrilldownMetric,
  DrilldownTable,
  LocationListCell,
  parseWscTokens,
  type DrilldownPanelKey,
} from "../field-fix/releaseDrilldown";

const DASHBOARD_PRIMARY_ACTION_BUTTON_CLASS =
  "h-10 min-w-[72px] gap-2 rounded-[8px] !border !border-[#D80C0C] !bg-white px-5 text-[14px] font-semibold !text-[#D80C0C] shadow-none hover:!bg-[#FEF2F2]";

const DASHBOARD_FF_LIST_COLUMNS: { label: string; width: string }[] = [
  { label: "Falcon Sync Status", width: "w-[150px] min-w-[150px]" },
  { label: "Field Fix Name", width: "w-[220px] min-w-[220px]" },
  { label: "Field Fix Type", width: "w-[130px] min-w-[130px]" },
  { label: "Release Date (QM)", width: "w-[140px] min-w-[140px]" },
  { label: "Release Date (CS)", width: "w-[140px] min-w-[140px]" },
  { label: "CFT No.", width: "w-[130px] min-w-[130px]" },
  { label: "WSC Code", width: "w-[200px] min-w-[200px]" },
  { label: "Country", width: "w-[200px] min-w-[200px]" },
  { label: "Region", width: "w-[150px] min-w-[150px]" },
  { label: "VIN Affected", width: "w-[120px] min-w-[120px]" },
];

const dashboardDrilldownLinkClass =
  "text-xs font-medium text-[#155DFC] leading-snug hover:underline";

function formatBudgetTableDate(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB");
}

function listScopeToGetByIdScope(scope: FieldFixPagedScope): FieldFixGetByIdScope {
  const out: FieldFixGetByIdScope = {};
  const role = scope.portalRole;
  if (role === "ro" || role === "gd") out.portal_role = role;
  if (role === "ro" && scope.roRegionId) out.rc_region_id = String(scope.roRegionId);
  if (role === "gd" && scope.gdCountry) out.gd_country = String(scope.gdCountry);
  return out;
}

function isFalconSynced(ff: FieldFix) {
  if (ff.falconSynced !== undefined) return ff.falconSynced !== false;
  return ff.status === "released";
}

export function DashboardFieldFixList({
  listScope,
  onViewAll,
  dashboardFilters = {},
}: {
  listScope: FieldFixPagedScope;
  onViewAll: () => void;
  dashboardFilters?: DashboardAppliedFilters;
}) {
  const [quickFilter, setQuickFilter] = useState<"all" | "synced" | "pending" | "service" | "recall">("all");
  const pageSize = 10;
  const fieldFixGetByIdScope = useMemo(() => listScopeToGetByIdScope(listScope), [listScope]);

  const [activeDrilldown, setActiveDrilldown] = useState<DrilldownPanelKey | null>(null);
  const [drilldownFieldFix, setDrilldownFieldFix] = useState<FieldFix | null>(null);
  const [drilldownDetails, setDrilldownDetails] = useState<Record<string, Awaited<ReturnType<typeof api.fieldFixes.getById>>>>({});
  const [drilldownLoading, setDrilldownLoading] = useState(false);
  const [countrySegFor, setCountrySegFor] = useState<FieldFix | null>(null);

  const campaignTypeFilter =
    quickFilter === "service" ? "Service" : quickFilter === "recall" ? "Recall" : null;

  const {
    items,
    total,
    currentPage,
    totalPages,
    loading,
    searchQuery,
    setSearchQuery,
    setPage,
    exportCsv,
  } = useFieldFixPagedQuery({
    ...listScope,
    pageSize,
    view: "all",
    campaignType: dashboardFilters.campaignType || campaignTypeFilter,
    dashboardFilters,
  });

  const pageItems = useMemo(() => {
    if (quickFilter === "synced") return items.filter((ff) => isFalconSynced(ff));
    if (quickFilter === "pending") return items.filter((ff) => !isFalconSynced(ff));
    return items;
  }, [items, quickFilter]);

  const selectedDrilldownDetail = drilldownFieldFix ? drilldownDetails[drilldownFieldFix.id] : undefined;

  const vinDrilldownRows = useMemo(
    () => (drilldownFieldFix ? buildVinDrilldownRows(drilldownFieldFix, selectedDrilldownDetail) : []),
    [drilldownFieldFix, selectedDrilldownDetail],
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
      // Keep sheet open with list-row fallback data if detail fetch fails.
    } finally {
      setDrilldownLoading(false);
    }
  };

  const openDrilldownPanel = (panel: DrilldownPanelKey, fieldFix: FieldFix) => {
    setActiveDrilldown(panel);
    void loadDrilldownDetail(fieldFix);
  };

  const closeDrilldown = (open: boolean) => {
    if (!open) setActiveDrilldown(null);
  };

  const activeDrilldownTitle =
    activeDrilldown === "vin"
      ? "VIN Level Segregation"
      : activeDrilldown === "region"
        ? "Region Level Segregation"
        : activeDrilldown === "country"
          ? "Country Level Segregation"
          : "";

  const handleExportFieldFixList = () => {
    void exportCsv();
  };

  const renderSortIcon = () => <SlidersHorizontal className="h-3 w-3 shrink-0 text-[#98A2B3]" />;
  const headerCellClass =
    "min-h-[56px] h-[56px] bg-[#F5F6F8] px-4 py-2 text-left text-xs font-medium leading-5 text-[#6A7282] border-b border-l border-[#E7E7E7] align-middle whitespace-nowrap";
  const bodyCellClass =
    "px-4 py-2 text-xs font-normal leading-5 text-[#364153] border-b border-l border-[#E7E7E7] align-middle whitespace-normal";

  return (
    <>
      <section className="rounded-xl border border-[#E7E7E7] bg-white px-4 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-[#344054]">Field Fix List</h2>
          <button
            type="button"
            className="flex items-center gap-1 text-[14px] font-semibold text-[#FF3B30]"
            onClick={onViewAll}
          >
            View All
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-[12px] border border-[#EAECF0] bg-[#F9FAFB] p-3">
          <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full max-w-[360px]">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 z-[1] h-[14px] w-[14px] -translate-y-1/2 text-[#98A2B3]" />
              <Input
                value={searchQuery}
                onChange={(event) => {
                  setSearchQuery(event.target.value);
                }}
                placeholder="Search by Field Fix Name"
                className="h-10 rounded-[8px] border-[#EAECF0] bg-white !pl-11 pr-3 text-[13px] text-[#344054] placeholder:font-medium placeholder:text-[#98A2B3]"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-10 w-10 rounded-[8px] border-[#D0D5DD] bg-white text-[#667085] hover:bg-[#F9FAFB]"
                    aria-label="Filters"
                  >
                    <Filter className="h-4 w-4" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-[240px] rounded-[12px] border-[#EAECF0] p-3 shadow-[0_12px_28px_rgba(16,24,40,0.12)]">
                  <p className="mb-2 text-[12px] font-semibold text-[#344054]">Quick filters</p>
                  <div className="space-y-1">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-[#98A2B3]">Falcon Sync</p>
                    {(
                      [
                        { value: "all", label: "All" },
                        { value: "synced", label: "Synced only" },
                        { value: "pending", label: "Pending only" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={`fl-${opt.value}`}
                        type="button"
                        onClick={() => {
                          setQuickFilter(opt.value);
                          setPage(1);
                        }}
                        className={cn(
                          "block w-full rounded-[8px] px-2 py-1.5 text-left text-[13px] hover:bg-[#F9FAFB]",
                          quickFilter === opt.value ? "bg-[#F2F4F7] font-semibold text-[#344054]" : "text-[#475467]",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="my-2 h-px bg-[#EAECF0]" />
                  <div className="space-y-1">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-[#98A2B3]">Field Fix Type</p>
                    {(
                      [
                        { value: "service", label: "Service only" },
                        { value: "recall", label: "Recall only" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={`fl-t-${opt.value}`}
                        type="button"
                        onClick={() => {
                          setQuickFilter(opt.value);
                          setPage(1);
                        }}
                        className={cn(
                          "block w-full rounded-[8px] px-2 py-1.5 text-left text-[13px] hover:bg-[#F9FAFB]",
                          quickFilter === opt.value ? "bg-[#F2F4F7] font-semibold text-[#344054]" : "text-[#475467]",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="my-2 h-px bg-[#EAECF0]" />
                  <button
                    type="button"
                    onClick={() => {
                      setQuickFilter("all");
                      setSearchQuery("");
                      setPage(1);
                    }}
                    className="block w-full rounded-[8px] px-2 py-1.5 text-left text-[13px] font-semibold text-[#FF2D20] hover:bg-[#FEF2F2]"
                  >
                    Reset all
                  </button>
                </PopoverContent>
              </Popover>
              <Button
                type="button"
                variant="outline"
                className="h-10 rounded-[8px] border-[#D0D5DD] bg-white px-4 text-[13px] font-semibold text-[#667085] hover:bg-[#F9FAFB]"
                onClick={() => {
                  setSearchQuery("");
                  setQuickFilter("all");
                  setPage(1);
                }}
              >
                Clear
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleExportFieldFixList}
                className={DASHBOARD_PRIMARY_ACTION_BUTTON_CLASS}
              >
                <Download className="h-4 w-4 shrink-0 text-[#D80C0C]" />
                Export
              </Button>
            </div>
          </div>

          <div className="overflow-hidden rounded-[10px] border border-[#EAECF0] bg-white">
            <div className="max-h-[480px] overflow-auto">
              <table className="w-full min-w-[1580px] border-separate border-spacing-0">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-[#F5F6F8]">
                    {DASHBOARD_FF_LIST_COLUMNS.map((col, index) => (
                      <th
                        key={col.label}
                        className={cn(
                          headerCellClass,
                          col.width,
                          index === DASHBOARD_FF_LIST_COLUMNS.length - 1 && "border-r border-[#E7E7E7]",
                        )}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span>{col.label}</span>
                          {renderSortIcon()}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {loading && pageItems.length === 0 ? (
                    <tr className="bg-white">
                      <td
                        colSpan={10}
                        className="border-b border-[#EAECF0] px-3 py-10 text-center text-[12px] text-[#98A2B3]"
                      >
                        Loading field fixes…
                      </td>
                    </tr>
                  ) : pageItems.length ? (
                    pageItems.map((ff, index) => {
                      const syncStatus = isFalconSynced(ff) ? "Synced" : "Pending";
                      const wscCodes = parseWscTokens(ff.wscCode).slice(0, 3);
                      const displayCode = ff.cftNumber ?? ff.qmCode ?? "—";

                      return (
                        <tr
                          key={String(ff.id ?? `ff-list-row-${index}`)}
                          className={cn(index % 2 === 0 ? "bg-white" : "bg-[#FAFAFA]", "hover:bg-[#F5F6F8]")}
                        >
                          <td className={cn(bodyCellClass, DASHBOARD_FF_LIST_COLUMNS[0].width)}>
                            <span className="inline-flex items-center gap-1 rounded-[999px] border border-transparent bg-[#A0F1BD] px-2 py-1 text-[10px] font-medium leading-none text-[#364153]">
                              <span className="h-2 w-2 rounded-full bg-[#364153]/50" />
                              {syncStatus}
                            </span>
                          </td>
                          <td className={cn(bodyCellClass, DASHBOARD_FF_LIST_COLUMNS[1].width)}>
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <p className={cn(linkActiveBlueTextClass, "leading-snug")}>{ff.name ?? "—"}</p>
                                <p className={cn(linkActiveBlueTextClass, "leading-snug")}>{displayCode}</p>
                              </div>
                              <Eye className="h-4 w-4 shrink-0 text-[#155DFC]" />
                            </div>
                          </td>
                          <td className={cn(bodyCellClass, DASHBOARD_FF_LIST_COLUMNS[2].width)}>
                            <span
                              className={cn(
                                "inline-flex rounded-[4px] px-2 py-1 text-[10px] font-semibold leading-none",
                                ff.campaignType === "Recall"
                                  ? "bg-[#449762] text-white"
                                  : ff.campaignType === "Service"
                                    ? "bg-[#C75555] text-white"
                                    : "bg-[#D7DEE8] text-[#364153]",
                              )}
                            >
                              {ff.campaignType ?? "—"}
                            </span>
                          </td>
                          <td className={cn(bodyCellClass, DASHBOARD_FF_LIST_COLUMNS[3].width)}>
                            {formatBudgetTableDate(ff.qmReleaseDate)}
                          </td>
                          <td className={cn(bodyCellClass, DASHBOARD_FF_LIST_COLUMNS[4].width)}>
                            {formatBudgetTableDate(ff.csReleaseDate ?? ff.qmReleaseDate)}
                          </td>
                          <td className={cn(bodyCellClass, DASHBOARD_FF_LIST_COLUMNS[5].width)}>{displayCode}</td>
                          <td className={cn(bodyCellClass, DASHBOARD_FF_LIST_COLUMNS[6].width)}>
                            <div className="flex flex-wrap gap-1">
                              {wscCodes.length ? (
                                wscCodes.map((code) => (
                                  <span key={`${ff.id}-${code}`} className={tagWscChipClass}>
                                    {code}
                                  </span>
                                ))
                              ) : (
                                <span className="text-[#98A2B3]">—</span>
                              )}
                            </div>
                          </td>
                          <td className={cn(bodyCellClass, DASHBOARD_FF_LIST_COLUMNS[7].width)}>
                            <LocationListCell
                              value={ff.countryName}
                              linkClass={dashboardDrilldownLinkClass}
                              onOpenPrimary={(e) => {
                                e.stopPropagation();
                                openDrilldownPanel("country", ff);
                              }}
                              onOpenOverflow={(e) => {
                                e.stopPropagation();
                                setCountrySegFor(ff);
                              }}
                            />
                          </td>
                          <td className={cn(bodyCellClass, DASHBOARD_FF_LIST_COLUMNS[8].width)}>
                            <LocationListCell
                              value={ff.regionCenter || ff.regionCode || undefined}
                              linkClass={dashboardDrilldownLinkClass}
                              onOpenPrimary={(e) => {
                                e.stopPropagation();
                                openDrilldownPanel("region", ff);
                              }}
                              onOpenOverflow={(e) => {
                                e.stopPropagation();
                                openDrilldownPanel("region", ff);
                              }}
                            />
                          </td>
                          <td
                            className={cn(
                              bodyCellClass,
                              DASHBOARD_FF_LIST_COLUMNS[9].width,
                              "border-r border-[#E7E7E7]",
                            )}
                          >
                            <button
                              type="button"
                              className={cn("tabular-nums", dashboardDrilldownLinkClass)}
                              onClick={(e) => {
                                e.stopPropagation();
                                openDrilldownPanel("vin", ff);
                              }}
                            >
                              {Number(ff.totalVINs ?? 0).toLocaleString()}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr className="bg-white">
                      <td
                        colSpan={10}
                        className="border-b border-[#EAECF0] px-3 py-10 text-center text-[12px] text-[#98A2B3]"
                      >
                        No field fixes match the current filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col gap-3 px-4 py-3 text-[12px] text-[#667085] sm:flex-row sm:items-center sm:justify-between">
              <span>
                Showing {total === 0 ? 0 : (currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, total)}{" "}
                of {total}
              </span>

              <div className="flex items-center gap-2">
                <span className="flex h-8 min-w-8 items-center justify-center rounded-[10px] border border-[#D0D5DD] bg-white px-2 text-[12px] font-semibold text-[#344054]">
                  {currentPage}
                </span>
                <span>of {totalPages}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8 rounded-[8px] border-[#D0D5DD] bg-white text-[#667085]"
                  disabled={loading || currentPage <= 1}
                  onClick={() => setPage(Math.max(1, currentPage - 1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8 rounded-[8px] border-[#D0D5DD] bg-white text-[#667085]"
                  disabled={loading || currentPage >= totalPages}
                  onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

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
