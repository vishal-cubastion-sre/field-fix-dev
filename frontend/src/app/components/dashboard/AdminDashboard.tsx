import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowUpRight,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  CircleAlert,
  Download,
  Filter,
  Loader2,
  RefreshCw,
  Plus,
  Search,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { FieldFix } from "../../App";
import { api, type DashboardStats, type Region } from "../../../lib/api";
import {
  applyDashboardFiltersToFieldFixes,
  hasActiveDashboardFilters,
  metricsFromFilteredFieldFixes,
  type DashboardAppliedFilters,
} from "../../../lib/dashboardFilters";
import {
  useFieldFixPagedQuery,
  type FieldFixPagedScope,
} from "../../../hooks/useFieldFixPagedQuery";
import { useDashboardWidgetFieldFixes } from "../../../hooks/useDashboardWidgetFieldFixes";
import { useBudgetOverviewPagedQuery } from "../../../hooks/useBudgetOverviewPagedQuery";
import { usePartsOverviewPagedQuery } from "../../../hooks/usePartsOverviewPagedQuery";
import type {
  BudgetCellSet as BudgetCellSetApi,
  BudgetOverviewRow as BudgetOverviewRowApi,
  Country,
  PartsOverviewKitRow,
  PartsOverviewRow,
  PreparationStatusMonth,
  PreparationStatusResponse,
} from "../../../lib/api";
import { Button } from "../ui/button";
import { Calendar } from "../ui/calendar";
import { Input } from "../ui/input";
import { PageHeader, PagePanel } from "../layout";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { Slider } from "../ui/slider";
import { cn } from "../ui/utils";
import DropdownSelect from "../../../components/common/DropdownSelect";
import { CountryMultiSelect } from "./CountryMultiSelect";
import { DashboardFieldFixList } from "./DashboardFieldFixList";

export interface AdminDashboardProps {
  listScope: FieldFixPagedScope;
  onNavigate: (view: string) => void;
  userDisplayName?: string;
  roleLabel?: string;
}

function normalizeText(value?: string | null) {
  return (value ?? "").trim().toLowerCase();
}

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvEscape(val: unknown) {
  const s = String(val ?? "");
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function csvFromRows(headers: string[], rows: Array<Array<unknown>>) {
  const lines = [headers.map(csvEscape).join(",")];
  for (const r of rows) lines.push(r.map(csvEscape).join(","));
  return lines.join("\n");
}

function todayCsvSuffix() {
  return new Date().toISOString().slice(0, 10);
}

function formatStatus(status?: FieldFix["status"]) {
  if (!status) return "All progress";
  return status
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function qmYear(ff: FieldFix) {
  if (!ff.qmReleaseDate) return "";
  const date = new Date(ff.qmReleaseDate);
  return Number.isNaN(date.getTime()) ? "" : String(date.getFullYear());
}

function displayRoleLabel(roleLabel: string) {
  const normalized = roleLabel.toUpperCase();
  if (normalized.includes("ADMIN")) return "QM User";
  if (normalized.includes("CS")) return "CS User";
  if (normalized.includes("RC")) return "RO User";
  if (normalized.includes("GD")) return "GD User";
  return roleLabel;
}

function formatDateRangeLabel(range: { from?: Date; to?: Date }) {
  if (!range.from && !range.to) return "";
  const formatDate = (date?: Date) =>
    date
      ? date.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" })
      : "";
  const from = formatDate(range.from);
  const to = formatDate(range.to);
  return [from, to].filter(Boolean).join(" - ");
}

const FILTER_DROPDOWN_TRIGGER_CLASS =
  "!h-11 !min-w-0 !w-full !rounded-[12px] !border !border-[#D0D5DD] !px-4 !pr-10 !text-[15px] !font-medium !text-[#475467] !justify-between data-[placeholder]:!text-[#667085] [&_[data-slot=select-value]]:min-w-0 [&_[data-slot=select-value]]:flex-1 [&_[data-slot=select-value]]:truncate [&_[data-slot=select-value]]:text-left";

const FILTER_DROPDOWN_CONTENT_CLASS =
  "!rounded-[16px] !border-[#EAECF0] !p-2 !shadow-[0_12px_28px_rgba(16,24,40,0.12)]";

const FILTER_DROPDOWN_ITEM_CLASS =
  "!min-h-11 !rounded-[12px] !px-3 !py-2.5 !text-[15px] !font-medium !text-[#475467] data-[state=checked]:!bg-[#F2F4F7]";

const FILTER_DROPDOWN_COMMON_PROPS = {
  triggerClassName: FILTER_DROPDOWN_TRIGGER_CLASS,
  contentClassName: FILTER_DROPDOWN_CONTENT_CLASS,
  itemClassName: FILTER_DROPDOWN_ITEM_CLASS,
  searchable: true,
} as const;

/** Matches dashboard header "New Field Fix" — used for Filter / Export parity */
const DASHBOARD_PRIMARY_ACTION_BUTTON_CLASS =
  "h-10 min-w-[72px] gap-2 rounded-[8px] !border !border-[#D80C0C] !bg-white px-5 text-[14px] font-semibold !text-[#D80C0C] shadow-none hover:!bg-[#FEF2F2]";

type AdminMetricCardProps = {
  title: string;
  value: number;
  trendValue: string;
  trendDirection: "up" | "down";
  icon: "released" | "completed" | "progress" | "pending";
};

type AdminFieldFixesProgressProps = {
  listScope: FieldFixPagedScope;
  dashboardFilters?: DashboardAppliedFilters;
};

type AdminCampaignProgressComparisonProps = {
  fieldFixes: FieldFix[];
};

type AdminBudgetMonitoringProps = {
  fieldFixes: FieldFix[];
  roRegionId?: string | null;
};

function vinPct(ff: FieldFix): number {
  const total = Number(ff.totalVINs ?? 0);
  if (!total) return 0;
  return Math.round((Number(ff.completedVINs ?? 0) / total) * 100);
}

function progressBucket(ff: FieldFix): "on_track" | "attention" | "urgent" {
  const percent = vinPct(ff);
  if (percent >= 70) return "on_track";
  if (percent >= 30) return "attention";
  return "urgent";
}

function monthsSinceRelease(qmReleaseDate?: string) {
  if (!qmReleaseDate) return "0 months since release";
  const date = new Date(qmReleaseDate);
  if (Number.isNaN(date.getTime())) return "0 months since release";
  const now = new Date();
  const months = (now.getFullYear() - date.getFullYear()) * 12 + (now.getMonth() - date.getMonth());
  return `${Math.max(0, months)} months since release`;
}

function elapsedMonthsSinceRelease(qmReleaseDate?: string) {
  if (!qmReleaseDate) return 0;
  const date = new Date(qmReleaseDate);
  if (Number.isNaN(date.getTime())) return 0;
  const now = new Date();
  return Math.max(0, (now.getFullYear() - date.getFullYear()) * 12 + (now.getMonth() - date.getMonth()));
}

function AdminFieldFixesProgress({ listScope, dashboardFilters = {} }: AdminFieldFixesProgressProps) {
  const [tab, setTab] = useState<"Service" | "Recall" | "Fix Before Registration">("Service");
  const [statusFilter, setStatusFilter] = useState("");
  const [sortBy, setSortBy] = useState("");
  const [completionRange, setCompletionRange] = useState<[number, number]>([0, 100]);
  const pageSize = 10;

  const progressBucketParam =
    statusFilter && statusFilter !== "all" ? statusFilter : null;

  const {
    items,
    total,
    currentPage,
    totalPages,
    progressSummary,
    searchQuery,
    setSearchQuery,
    setPage,
    exportCsv,
  } = useFieldFixPagedQuery({
    ...listScope,
    pageSize,
    view: "all",
    campaignType: dashboardFilters.campaignType || tab,
    completionMin: dashboardFilters.completionMin ?? completionRange[0],
    completionMax: dashboardFilters.completionMax ?? completionRange[1],
    progressBucket: progressBucketParam,
    includeProgressSummary: true,
    dashboardFilters,
  });

  const statusOptions = [
    { value: "all", label: "All" },
    { value: "on_track", label: "On Track" },
    { value: "attention", label: "Attention" },
    { value: "urgent", label: "Urgent" },
  ];

  const sortOptions = [
    { value: "default", label: "Default" },
    { value: "progress_desc", label: "Completion %" },
    { value: "release_recent", label: "Newest Release" },
  ];

  const tabItems = [
    { id: "Service" as const, label: "Service" },
    { id: "Recall" as const, label: "Recall" },
    { id: "Fix Before Registration" as const, label: "Fix Before Registration" },
  ];

  const summary = {
    on_track: progressSummary?.on_track ?? 0,
    attention: progressSummary?.attention ?? 0,
    urgent: progressSummary?.urgent ?? 0,
  };

  const pageItems = useMemo(() => {
    let list = [...items];
    if (sortBy === "progress_desc") {
      list = [...list].sort((a, b) => vinPct(b) - vinPct(a));
    } else if (sortBy === "release_recent") {
      list = [...list].sort(
        (a, b) => new Date(b.qmReleaseDate || 0).getTime() - new Date(a.qmReleaseDate || 0).getTime(),
      );
    }
    return list;
  }, [items, sortBy]);

  const bucketUi = {
    on_track: {
      label: "On Track",
      dot: "bg-[#86EFAC]",
      text: "text-[#667085]",
      bar: "bg-[#9AE6B4]",
    },
    attention: {
      label: "Attention",
      dot: "bg-[#F4D06F]",
      text: "text-[#667085]",
      bar: "bg-[#EBCB6B]",
    },
    urgent: {
      label: "Urgent",
      dot: "bg-[#FDA4AF]",
      text: "text-[#667085]",
      bar: "bg-[#FCA5A5]",
    },
  } as const;

  const handleDownloadProgress = () => {
    void exportCsv();
  };

  return (
    <section className="rounded-xl border border-[#E7E7E7] bg-white px-4 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-[14px] font-semibold text-[#344054]">Field Fixes Progress</h2>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-4 text-[13px]">
            <span className="flex items-center gap-1.5 text-[#667085]">
              <span className="h-2 w-2 rounded-full bg-[#86EFAC]" />
              On Track ({summary.on_track})
            </span>
            <span className="flex items-center gap-1.5 text-[#667085]">
              <span className="h-2 w-2 rounded-full bg-[#F4D06F]" />
              Attention ({summary.attention})
            </span>
            <span className="flex items-center gap-1.5 text-[#667085]">
              <span className="h-2 w-2 rounded-full bg-[#FDA4AF]" />
              Urgent ({summary.urgent})
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            className="h-9 w-9 rounded-[10px] border-[#D0D5DD] bg-white p-0 text-[#667085] hover:bg-[#F9FAFB]"
            onClick={handleDownloadProgress}
            aria-label="Download Field Fixes Progress CSV"
          >
            <Download className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="border-b border-[#EAECF0]">
        <div className="flex items-center gap-6">
          {tabItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setPage(1);
              }}
              className={cn(
                "relative inline-flex items-center pb-3 text-[14px] font-medium transition-colors after:absolute after:bottom-[-1px] after:left-0 after:right-0 after:h-[2px] after:rounded-full after:content-['']",
                tab === item.id ? "text-[#FF2D20] after:bg-[#FF2D20]" : "text-[#667085] after:bg-transparent",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 rounded-[12px] border border-[#EAECF0] bg-white px-3 py-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative w-full lg:max-w-[260px]">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 z-[1] h-[14px] w-[14px] -translate-y-1/2 text-[#9CA3AF]" />
            <Input
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Search by FF Name..."
              className="h-10 rounded-[8px] border border-[#E5E7EB] bg-[#F9FAFB] !pl-9 pr-3 text-[14px] leading-5 text-[#475467] shadow-none placeholder:font-medium placeholder:leading-5 placeholder:text-[#9CA3AF] focus:border-[#E5E7EB] focus:bg-white focus:ring-0"
            />
          </div>

          <div className="flex min-w-[240px] flex-col gap-1 text-[13px] text-[#667085]">
            <span className="whitespace-nowrap">
              Completion % - ({completionRange[0]}% - {completionRange[1]}%)
            </span>
            <div className="flex h-10 items-center rounded-[6px] border border-transparent px-1">
              <Slider
                value={completionRange}
                min={0}
                max={100}
                step={1}
                onValueChange={(value) => {
                  if (value.length === 2) {
                    setCompletionRange([value[0], value[1]]);
                    setPage(1);
                  }
                }}
                className="w-[180px] [&_[data-slot=slider-track]]:h-[6px] [&_[data-slot=slider-track]]:bg-[#F2F4F7] [&_[data-slot=slider-range]]:bg-[#D92D20] [&_[data-slot=slider-thumb]]:size-4 [&_[data-slot=slider-thumb]]:border-[3px] [&_[data-slot=slider-thumb]]:border-white [&_[data-slot=slider-thumb]]:bg-[#D92D20] [&_[data-slot=slider-thumb]]:shadow-[0_0_0_1px_#D92D20]"
              />
            </div>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <DropdownSelect
              value={statusFilter}
              onValueChange={(value: string) => {
                setStatusFilter(value);
                setPage(1);
              }}
              placeholder="Select Status"
              options={statusOptions}
              triggerClassName="!h-10 !w-[140px] !rounded-[10px] !border-[#D0D5DD] !px-3 !text-[13px] !font-medium !text-[#475467]"
              contentClassName="!rounded-[14px] !border-[#EAECF0] !p-2"
              itemClassName="!min-h-10 !rounded-[10px] !px-3 !text-[13px]"
            />
            <DropdownSelect
              value={sortBy}
              onValueChange={(value: string) => {
                setSortBy(value);
                setPage(1);
              }}
              placeholder="Sort By"
              options={sortOptions}
              triggerClassName="!h-10 !w-[110px] !rounded-[10px] !border-[#D0D5DD] !px-3 !text-[13px] !font-medium !text-[#475467]"
              contentClassName="!rounded-[14px] !border-[#EAECF0] !p-2"
              itemClassName="!min-h-10 !rounded-[10px] !px-3 !text-[13px]"
            />
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 w-10 rounded-[10px] border-[#D0D5DD] bg-white p-0 text-[#667085] hover:bg-[#F9FAFB]"
                  aria-label="More filters"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[240px] rounded-[12px] border-[#EAECF0] p-3 shadow-[0_12px_28px_rgba(16,24,40,0.12)]">
                <p className="mb-2 text-[12px] font-semibold text-[#344054]">Quick filters</p>
                <div className="space-y-1">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-[#98A2B3]">Status</p>
                  {statusOptions.map((opt) => (
                    <button
                      key={`s-${opt.value}`}
                      type="button"
                      onClick={() => { setStatusFilter(opt.value); setPage(1); }}
                      className={cn(
                        "block w-full rounded-[8px] px-2 py-1.5 text-left text-[13px] hover:bg-[#F9FAFB]",
                        statusFilter === opt.value ? "bg-[#F2F4F7] font-semibold text-[#344054]" : "text-[#475467]"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="my-2 h-px bg-[#EAECF0]" />
                <div className="space-y-1">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-[#98A2B3]">Sort</p>
                  {sortOptions.map((opt) => (
                    <button
                      key={`o-${opt.value}`}
                      type="button"
                      onClick={() => { setSortBy(opt.value); setPage(1); }}
                      className={cn(
                        "block w-full rounded-[8px] px-2 py-1.5 text-left text-[13px] hover:bg-[#F9FAFB]",
                        sortBy === opt.value ? "bg-[#F2F4F7] font-semibold text-[#344054]" : "text-[#475467]"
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
                    setStatusFilter("");
                    setSortBy("");
                    setSearchQuery("");
                    setCompletionRange([0, 45]);
                    setPage(1);
                  }}
                  className="block w-full rounded-[8px] px-2 py-1.5 text-left text-[13px] font-semibold text-[#FF2D20] hover:bg-[#FEF2F2]"
                >
                  Reset all
                </button>
              </PopoverContent>
            </Popover>
          </div>
        </div>
      </div>

      <div className="mt-3 max-h-[300px] space-y-3 overflow-y-auto pr-1">
        {pageItems.map((ff, index) => {
          const bucket = progressBucket(ff);
          const ui = bucketUi[bucket];
          const percent = vinPct(ff);
          return (
            <div key={ff.id ?? `${ff.name}-${index}`} className="rounded-[12px] bg-[#F8FAFC] px-3 py-3">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="truncate text-[14px] font-semibold text-[#344054]">{ff.name || "—"}</p>
                <div className="flex items-center gap-4 text-[13px] text-[#667085]">
                  <span className="flex items-center gap-1.5">
                    <span className={cn("h-2 w-2 rounded-full", ui.dot)} />
                    {ui.label}
                  </span>
                  <span>{monthsSinceRelease(ff.qmReleaseDate)}</span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="h-2 flex-1 rounded-full bg-[#EEF2F6]">
                  <div className={cn("h-2 rounded-full", ui.bar)} style={{ width: `${percent}%` }} />
                </div>
                <span className="w-8 text-right text-[13px] font-medium text-[#667085]">{percent}%</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-[#EAECF0] pt-3">
        <span className="text-[13px] text-[#667085]">
          Showing {total === 0 ? 0 : (currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, total)} of {total}
        </span>
        <div className="flex items-center gap-2 text-[13px] text-[#667085]">
          <span className="flex h-9 min-w-9 items-center justify-center rounded-[10px] border border-[#D0D5DD] bg-white px-2 font-medium text-[#344054]">
            {currentPage}
          </span>
          <span>of {totalPages}</span>
          <Button
            type="button"
            variant="outline"
            className="h-9 w-9 rounded-[10px] border-[#D0D5DD] bg-white p-0 text-[#667085] hover:bg-[#F9FAFB]"
            disabled={currentPage <= 1}
            onClick={() => setPage(Math.max(1, currentPage - 1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-9 w-9 rounded-[10px] border-[#D0D5DD] bg-white p-0 text-[#667085] hover:bg-[#F9FAFB]"
            disabled={currentPage >= totalPages}
            onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </section>
  );
}

function AdminCampaignProgressComparison({ fieldFixes }: AdminCampaignProgressComparisonProps) {
  const panels = [
    { key: "Service", title: "Service" },
    { key: "Recall", title: "Recall" },
    { key: "Fix Before Registration", title: "Fixed Before Registration" },
  ] as const;
  const [active, setActive] = useState<{ panel: (typeof panels)[number]["key"]; label: string } | null>(null);

  const fieldFixesByType = useMemo(() => {
    const map = new Map<(typeof panels)[number]["key"], FieldFix[]>();
    for (const p of panels) map.set(p.key, []);
    for (const ff of fieldFixes ?? []) {
      const key = ff.campaignType;
      if (map.has(key)) map.get(key)!.push(ff);
    }
    return map;
  }, [fieldFixes]);

  const buildBars = (list: FieldFix[]) => {
    const total = list.length;
    const yetToStart = list.filter((ff) => vinPct(ff) === 0).length;
    const achieved = list.filter((ff) => {
      const t = Number(ff.totalVINs ?? 0);
      if (!t) return false;
      return Number(ff.completedVINs ?? 0) >= t;
    }).length;
    const onTrack = list.filter((ff) => {
      const p = vinPct(ff);
      return p > 0 && p < 100 && progressBucket(ff) === "on_track";
    }).length;
    const attention = list.filter((ff) => progressBucket(ff) === "attention").length;
    const urgent = list.filter((ff) => progressBucket(ff) === "urgent").length;

    return [
      { label: "Total", value: total, color: "#A995F5" },
      { label: ">Below Trg", value: urgent, color: "#FDA4AF" },
      { label: "<Below Trg", value: attention, color: "#F4D48B" },
      { label: "<Above Trg", value: onTrack, color: "#57C785" },
      { label: "Achieved Trg", value: achieved, color: "#8EE7A9" },
      { label: "Yet to start", value: yetToStart, color: "#CBD5E1" },
    ] as const;
  };

  const niceMax = (n: number) => {
    if (n <= 0) return 5;
    const pow = Math.pow(10, Math.floor(Math.log10(n)));
    const base = Math.ceil(n / pow);
    const rounded = (base <= 2 ? 2 : base <= 5 ? 5 : 10) * pow;
    return Math.max(rounded, 5);
  };

  const buildCampaignChartYTicks = (scaleMax: number, steps = 4) => {
    const max = Math.max(scaleMax, 1);
    const raw = Array.from({ length: steps + 1 }, (_, step) =>
      Math.round((max * (steps - step)) / steps),
    );
    return [...new Set(raw)].sort((a, b) => b - a);
  };

  const handleDownloadCampaignComparison = () => {
    const headers = ["Campaign Type", "Bucket", "Count"];
    const rows: Array<Array<unknown>> = [];
    for (const panel of panels) {
      const list = fieldFixesByType.get(panel.key) ?? [];
      const bars = buildBars(list);
      for (const bar of bars) rows.push([panel.title, bar.label, bar.value]);
    }
    downloadCsv(`campaign-progress-comparison_${todayCsvSuffix()}.csv`, csvFromRows(headers, rows));
  };

  return (
    <section className="rounded-xl border border-[#E7E7E7] bg-white px-4 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-[14px] font-semibold text-[#344054]">Campaign Progress Comparison</h2>
        <Button
          type="button"
          variant="outline"
          className="h-9 w-9 rounded-[10px] border-[#D0D5DD] bg-white p-0 text-[#667085] hover:bg-[#F9FAFB]"
          onClick={handleDownloadCampaignComparison}
          aria-label="Download Campaign Progress Comparison CSV"
        >
          <Download className="h-4 w-4" />
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {panels.map((panel) => {
          const list = fieldFixesByType.get(panel.key) ?? [];
          const bars = buildBars(list);
          const dataMax = Math.max(...bars.map((b) => b.value), 0);
          const maxValue = niceMax(dataMax);
          const yTicks = buildCampaignChartYTicks(maxValue);
          const activeKey = active?.panel === panel.key ? active.label : null;
          const totalCount = bars[0]?.value ?? 0;
          const activeBar = activeKey ? bars.find((b) => b.label === activeKey) : null;
          return (
            <div key={panel.key} className="rounded-[12px] bg-[#F6F7FB] px-4 py-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-[12px] font-semibold text-[#344054]">{panel.title}</h3>
                <span className="text-[11px] text-[#98A2B3]">{totalCount}</span>
              </div>

              {activeBar ? (
                <div className="mb-3 flex items-center justify-between rounded-[10px] border border-[#EAECF0] bg-white px-3 py-2 text-[10px] text-[#475467]">
                  <span className="font-medium text-[#344054]">{activeBar.label}</span>
                  <span className="font-semibold" style={{ color: activeBar.color }}>
                    {activeBar.value}
                  </span>
                </div>
              ) : (
                <div className="mb-3 flex items-center justify-between rounded-[10px] border border-[#EAECF0] bg-white px-3 py-2 text-[10px] text-[#667085]">
                  <span className="font-medium text-[#344054]">Hover a bar</span>
                  <span>to see value</span>
                </div>
              )}

              <div className="relative h-[176px]">
                {/* Y-axis gutter — solid bg so bars never paint over tick labels */}
                <div className="pointer-events-none absolute bottom-11 left-0 top-0 z-20 w-11 bg-[#F6F7FB]">
                  {yTicks.map((tick, tickIndex) => {
                    const topPct = yTicks.length <= 1 ? 0 : (tickIndex / (yTicks.length - 1)) * 100;
                    return (
                      <span
                        key={`${panel.key}-y-tick-${tickIndex}`}
                        className="absolute right-1 -translate-y-1/2 text-right text-[9px] font-medium tabular-nums leading-none text-[#98A2B3]"
                        style={{ top: `${topPct}%` }}
                      >
                        {tick}
                      </span>
                    );
                  })}
                </div>

                {/* Plot area (bars + grid) — inset so it does not cover axes */}
                <div className="absolute bottom-11 left-11 right-1 top-0">
                  {yTicks.map((_, tickIndex) => {
                    const topPct = yTicks.length <= 1 ? 0 : (tickIndex / (yTicks.length - 1)) * 100;
                    return (
                      <div
                        key={`${panel.key}-grid-${tickIndex}`}
                        className="absolute left-0 right-0 border-t border-dashed border-[#DDE3EA]"
                        style={{ top: `${topPct}%` }}
                      />
                    );
                  })}

                  <div className="absolute inset-0 flex items-end justify-between gap-2">
                    {bars.map((bar) => {
                      const heightPct = maxValue ? (bar.value / maxValue) * 100 : 0;
                      const isActive = active?.panel === panel.key && active.label === bar.label;
                      return (
                        <div
                          key={bar.label}
                          className="group flex h-full min-w-0 flex-1 items-end justify-center outline-none"
                          role="button"
                          tabIndex={0}
                          onMouseEnter={() => setActive({ panel: panel.key, label: bar.label })}
                          onFocus={() => setActive({ panel: panel.key, label: bar.label })}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") setActive({ panel: panel.key, label: bar.label });
                          }}
                        >
                          <div className="relative flex h-full w-full max-w-[22px] flex-col items-center justify-end">
                            <span
                              className={cn(
                                "mb-1 text-[9px] font-semibold tabular-nums text-[#475467] opacity-90",
                                isActive ? "opacity-100" : "group-hover:opacity-100",
                              )}
                            >
                              {bar.value}
                            </span>
                            <div
                              className={cn(
                                "w-full rounded-t-[2px] transition-all",
                                isActive ? "ring-2 ring-[#D1E9FF]" : "group-hover:ring-2 group-hover:ring-[#D1E9FF]",
                              )}
                              style={{
                                height: `${Math.max(2, heightPct)}%`,
                                backgroundColor: bar.color,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* X-axis labels */}
                <div className="absolute bottom-0 left-11 right-1 flex h-11 items-end justify-between gap-2">
                  {bars.map((bar) => (
                    <div key={bar.label} className="flex min-w-0 flex-1 justify-center pb-0.5">
                      <span className="inline-block origin-bottom -rotate-[24deg] whitespace-nowrap text-center text-[11px] font-medium leading-tight text-[#98A2B3]">
                        {bar.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function CsFieldFixesProgress({ listScope, dashboardFilters = {} }: AdminFieldFixesProgressProps) {
  const [tab, setTab] = useState<"Service" | "Recall" | "Fix Before Registration">("Service");
  const [statusFilter, setStatusFilter] = useState("");
  const pageSize = 10;

  const progressBucketParam =
    statusFilter && statusFilter !== "all" ? statusFilter : null;

  const {
    items,
    total,
    currentPage,
    totalPages,
    progressSummary,
    searchQuery,
    setSearchQuery,
    setPage,
    exportCsv,
  } = useFieldFixPagedQuery({
    ...listScope,
    pageSize,
    view: "all",
    campaignType: dashboardFilters.campaignType || tab,
    completionMin: dashboardFilters.completionMin,
    completionMax: dashboardFilters.completionMax,
    progressBucket: progressBucketParam,
    includeProgressSummary: true,
    dashboardFilters,
  });

  const statusOptions = [
    { value: "all", label: "All" },
    { value: "on_track", label: "On Track" },
    { value: "attention", label: "Attention" },
    { value: "urgent", label: "Urgent" },
  ];

  const tabItems = [
    { id: "Service" as const, label: "Service" },
    { id: "Recall" as const, label: "Recall" },
    { id: "Fix Before Registration" as const, label: "Fix Before Registration" },
  ];

  const summary = {
    on_track: progressSummary?.on_track ?? 0,
    attention: progressSummary?.attention ?? 0,
    urgent: progressSummary?.urgent ?? 0,
  };

  const pageItems = items;

  const bucketUi = {
    on_track: {
      label: "On Track",
      dot: "bg-[#86EFAC]",
      bar: "bg-[#9AE6B4]",
    },
    attention: {
      label: "Attention",
      dot: "bg-[#F4D06F]",
      bar: "bg-[#EBCB6B]",
    },
    urgent: {
      label: "Urgent",
      dot: "bg-[#FDA4AF]",
      bar: "bg-[#FCA5A5]",
    },
  } as const;

  const handleDownloadCsProgress = () => {
    void exportCsv();
  };

  return (
    <section className="rounded-xl border border-[#E7E7E7] bg-white px-4 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-[14px] font-semibold text-[#344054]">Field Fixes Progress</h2>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-4 text-[12px]">
            <span className="flex items-center gap-1.5 text-[#667085]">
              <span className="h-2 w-2 rounded-full bg-[#86EFAC]" />
              On Track ({summary.on_track})
            </span>
            <span className="flex items-center gap-1.5 text-[#667085]">
              <span className="h-2 w-2 rounded-full bg-[#F4D06F]" />
              Attention ({summary.attention})
            </span>
            <span className="flex items-center gap-1.5 text-[#667085]">
              <span className="h-2 w-2 rounded-full bg-[#FDA4AF]" />
              Urgent ({summary.urgent})
            </span>
          </div>
        </div>
      </div>

      <div className="border-b border-[#EAECF0]">
        <div className="flex items-center gap-6">
          {tabItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setPage(1);
              }}
              className={cn(
                "relative inline-flex items-center pb-3 text-[12px] font-medium transition-colors after:absolute after:bottom-[-1px] after:left-0 after:right-0 after:h-[2px] after:rounded-full after:content-['']",
                tab === item.id ? "text-[#FF2D20] after:bg-[#FF2D20]" : "text-[#667085] after:bg-transparent",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 rounded-[12px] border border-[#EAECF0] bg-white px-3 py-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-[230px]">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 z-[1] h-[14px] w-[14px] -translate-y-1/2 text-[#9CA3AF]" />
            <Input
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Search by FF Name..."
              className="h-10 rounded-[8px] border border-[#E5E7EB] bg-[#F9FAFB] !pl-10 pr-3 text-[12px] leading-5 text-[#475467] shadow-none placeholder:font-medium placeholder:leading-5 placeholder:text-[#9CA3AF] focus:border-[#E5E7EB] focus:bg-white focus:ring-0"
            />
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <DropdownSelect
              value={statusFilter}
              onValueChange={(value: string) => {
                setStatusFilter(value);
                setPage(1);
              }}
              placeholder="Select Status"
              options={statusOptions}
              triggerClassName="!h-10 !w-[130px] !rounded-[8px] !border-[#D0D5DD] !px-3 !text-[12px] !font-medium !text-[#475467]"
              contentClassName="!rounded-[14px] !border-[#EAECF0] !p-2"
              itemClassName="!min-h-10 !rounded-[10px] !px-3 !text-[12px]"
            />
            <Button
              type="button"
              variant="outline"
              className="h-10 w-10 rounded-[8px] border-[#D0D5DD] bg-white p-0 text-[#667085] hover:bg-[#F9FAFB]"
              onClick={handleDownloadCsProgress}
              aria-label="Download Field Fixes Progress CSV"
            >
              <Download className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      <div className="mt-3 max-h-[332px] space-y-3 overflow-y-auto pr-1">
        {pageItems.map((ff, index) => {
          const bucket = progressBucket(ff);
          const ui = bucketUi[bucket];
          const percent = vinPct(ff);
          return (
            <div key={ff.id ?? `${ff.name}-${index}`} className="rounded-[10px] bg-[#F8FAFC] px-3 py-3">
              <div className="mb-2.5 flex items-center justify-between gap-3">
                <p className="truncate text-[13px] font-semibold text-[#344054]">{ff.name || "—"}</p>
                <div className="flex items-center gap-4 text-[12px] text-[#667085]">
                  <span className="flex items-center gap-1.5">
                    <span className={cn("h-2 w-2 rounded-full", ui.dot)} />
                    {ui.label}
                  </span>
                  <span>{monthsSinceRelease(ff.qmReleaseDate)}</span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="h-2 flex-1 rounded-full bg-[#EEF2F6]">
                  <div className={cn("h-2 rounded-full", ui.bar)} style={{ width: `${percent}%` }} />
                </div>
                <span className="w-8 text-right text-[12px] font-medium text-[#667085]">{percent}%</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-[#EAECF0] pt-3">
        <span className="text-[12px] text-[#667085]">
          Showing {total === 0 ? 0 : (currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, total)} of {total}
        </span>
        <div className="flex items-center gap-2 text-[12px] text-[#667085]">
          <span className="flex h-8 min-w-8 items-center justify-center rounded-[10px] border border-[#D0D5DD] bg-white px-2 font-medium text-[#344054]">
            {currentPage}
          </span>
          <span>of {totalPages}</span>
          <Button
            type="button"
            variant="outline"
            className="h-8 w-8 rounded-[10px] border-[#D0D5DD] bg-white p-0 text-[#667085] hover:bg-[#F9FAFB]"
            disabled={currentPage <= 1}
            onClick={() => setPage(Math.max(1, currentPage - 1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-8 w-8 rounded-[10px] border-[#D0D5DD] bg-white p-0 text-[#667085] hover:bg-[#F9FAFB]"
            disabled={currentPage >= totalPages}
            onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </section>
  );
}

const CS_DONUT_CHART_WIDTH = 320;
const CS_DONUT_CHART_HEIGHT = 260;
const CS_DONUT_SIZE = 170;

function computeDonutLabelPositions(
  segments: readonly { percent: number }[],
  width: number,
  height: number,
  donutDiameter: number,
): Array<{ left: number; top: number } | null> {
  const cx = width / 2;
  const cy = height / 2;
  const labelRadius = donutDiameter / 2 + 26;
  const total = segments.reduce((sum, segment) => sum + segment.percent, 0) || 1;

  let cumulative = 0;
  const candidates: { left: number; top: number; index: number }[] = [];

  segments.forEach((segment, index) => {
    if (segment.percent <= 0) return;
    const startDeg = (cumulative / total) * 360;
    const sweepDeg = (segment.percent / total) * 360;
    cumulative += segment.percent;
    const midDeg = startDeg + sweepDeg / 2;
    const rad = (midDeg * Math.PI) / 180;
    const radius = labelRadius + (segment.percent < 8 ? 14 : 0);

    candidates.push({
      left: cx + radius * Math.sin(rad),
      top: cy - radius * Math.cos(rad),
      index,
    });
  });

  const minGap = 26;
  candidates.sort((a, b) => a.top - b.top);
  for (let i = 1; i < candidates.length; i++) {
    if (candidates[i].top - candidates[i - 1].top < minGap) {
      candidates[i].top = candidates[i - 1].top + minGap;
    }
  }
  for (let i = candidates.length - 2; i >= 0; i--) {
    if (candidates[i + 1].top - candidates[i].top < minGap) {
      candidates[i].top = candidates[i + 1].top - minGap;
    }
  }

  const pad = 16;
  for (const candidate of candidates) {
    candidate.left = Math.min(width - pad, Math.max(pad, candidate.left));
    candidate.top = Math.min(height - pad, Math.max(pad, candidate.top));
  }

  const result: Array<{ left: number; top: number } | null> = segments.map(() => null);
  for (const candidate of candidates) {
    result[candidate.index] = { left: candidate.left, top: candidate.top };
  }
  return result;
}

function CsCampaignProgressComparison({ fieldFixes }: { fieldFixes: FieldFix[] }) {
  const panels = [
    { key: "Service", title: "Service" },
    { key: "Recall", title: "Recall" },
    { key: "Fix Before Registration", title: "Fix Before Registration" },
  ] as const;
  const [activePanel, setActivePanel] = useState<(typeof panels)[number]["key"]>("Service");
  const [activeSegment, setActiveSegment] = useState<string | null>(null);

  const donutSegments = useMemo(() => {
    const list = (fieldFixes ?? []).filter((ff) => ff.campaignType === activePanel);
    const total = list.length || 0;
    const yetToStart = list.filter((ff) => vinPct(ff) === 0).length;
    const achieved = list.filter((ff) => {
      const t = Number(ff.totalVINs ?? 0);
      if (!t) return false;
      return vinPct(ff) >= 100 && Number(ff.completedVINs ?? 0) >= t;
    }).length;
    const above = list.filter((ff) => {
      const p = vinPct(ff);
      return p > 0 && p < 100 && progressBucket(ff) === "on_track";
    }).length;
    const below1y = list.filter((ff) => {
      const p = vinPct(ff);
      return p > 0 && p < 100 && progressBucket(ff) === "attention";
    }).length;
    const below3y = list.filter((ff) => {
      const p = vinPct(ff);
      return p > 0 && p < 100 && progressBucket(ff) === "urgent";
    }).length;

    const pct = (count: number) => (total > 0 ? Math.round((count / total) * 100) : 0);

    return [
      { label: "FF Yet to start", percent: pct(yetToStart), count: yetToStart, color: "#D8DEE9" },
      { label: "Achieved TRG", percent: pct(achieved), count: achieved, color: "#8EE7A9" },
      { label: "1 Year Above TRG", percent: pct(above), count: above, color: "#57C785" },
      { label: "1 Year Below TRG", percent: pct(below1y), count: below1y, color: "#F4D48B" },
      { label: "3 Year Below TRG", percent: pct(below3y), count: below3y, color: "#FDA4AF" },
    ] as const;
  }, [activePanel, fieldFixes]);

  const donutGradient = useMemo(() => {
    const total = donutSegments.reduce((sum, segment) => sum + segment.percent, 0) || 1;
    let start = 0;
    return `conic-gradient(${donutSegments
      .map((segment) => {
        const normalizedValue = (segment.percent / total) * 100;
        const end = start + normalizedValue;
        const value = `${segment.color} ${start * 3.6}deg ${end * 3.6}deg`;
        start = end;
        return value;
      })
      .join(", ")})`;
  }, [donutSegments]);

  const donutLabelPositions = useMemo(
    () => computeDonutLabelPositions(donutSegments, CS_DONUT_CHART_WIDTH, CS_DONUT_CHART_HEIGHT, CS_DONUT_SIZE),
    [donutSegments],
  );

  const handleDownloadCsCampaign = () => {
    const total = donutSegments.reduce((sum, s) => sum + s.count, 0);
    const headers = ["Campaign Type", "Segment", "Count", "Percent", "Total"];
    const rows = donutSegments.map((segment) => [activePanel, segment.label, segment.count, segment.percent, total]);
    downloadCsv(`cs-campaign-progress-comparison_${activePanel.replace(/\s+/g, "-").toLowerCase()}_${todayCsvSuffix()}.csv`, csvFromRows(headers, rows));
  };

  return (
    <section className="rounded-xl border border-[#E7E7E7] bg-white px-4 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[14px] font-semibold text-[#344054]">Campaign Progress Comparison</h2>
        <Button
          type="button"
          variant="outline"
          className="h-9 w-9 rounded-[10px] border-[#D0D5DD] bg-white p-0 text-[#667085] hover:bg-[#F9FAFB]"
          onClick={handleDownloadCsCampaign}
          aria-label="Download Campaign Progress Comparison CSV"
        >
          <Download className="h-4 w-4" />
        </Button>
      </div>

      <div className="border-b border-[#EAECF0]">
        <div className="flex items-center gap-6">
          {panels.map((panel) => (
            <button
              key={panel.key}
              type="button"
              onClick={() => setActivePanel(panel.key)}
              className={cn(
                "relative inline-flex items-center pb-3 text-[12px] font-medium transition-colors after:absolute after:bottom-[-1px] after:left-0 after:right-0 after:h-[2px] after:rounded-full after:content-['']",
                activePanel === panel.key ? "text-[#FF2D20] after:bg-[#FF2D20]" : "text-[#667085] after:bg-transparent",
              )}
            >
              {panel.title}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 rounded-[12px] bg-[#F6F7FB] px-4 py-4">
        <div className="flex min-h-[380px] flex-col items-center justify-center">
          {(() => {
            const total = donutSegments.reduce((sum, s) => sum + s.count, 0);
            const active = activeSegment ? donutSegments.find((s) => s.label === activeSegment) : null;
            return (
              <div className="mb-3 w-full max-w-[320px] rounded-[10px] border border-[#EAECF0] bg-white px-3 py-2 text-[10px] text-[#667085]">
                {active ? (
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#344054]">{active.label}</span>
                    <span className="font-semibold text-[#344054]">
                      {active.count} <span className="text-[#98A2B3]">({active.percent}%)</span>{" "}
                      <span className="text-[#98A2B3]">/ {total}</span>
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#344054]">Hover a segment</span>
                    <span>to see details</span>
                  </div>
                )}
              </div>
            );
          })()}
          <div
            className="relative mx-auto overflow-visible"
            style={{ width: CS_DONUT_CHART_WIDTH, height: CS_DONUT_CHART_HEIGHT }}
          >
            <div
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{ width: CS_DONUT_SIZE, height: CS_DONUT_SIZE, background: donutGradient }}
            />
            <div
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#F6F7FB]"
              style={{ width: CS_DONUT_SIZE * 0.635, height: CS_DONUT_SIZE * 0.635 }}
            />

            {donutSegments.map((segment, index) => {
              const position = donutLabelPositions[index];
              if (segment.percent <= 0 || !position) return null;
              return (
                <button
                  key={segment.label}
                  type="button"
                  onMouseEnter={() => setActiveSegment(segment.label)}
                  onFocus={() => setActiveSegment(segment.label)}
                  onMouseLeave={() => setActiveSegment(null)}
                  className={cn(
                    "absolute z-10 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-[6px] px-1.5 py-0.5 text-[12px] font-semibold leading-none outline-none transition-colors",
                    activeSegment === segment.label
                      ? "bg-white text-[#344054] shadow-[0_1px_2px_rgba(16,24,40,0.08)] ring-2 ring-[#D1E9FF]"
                      : "text-[#364153] hover:bg-white/70",
                  )}
                  style={{ left: position.left, top: position.top }}
                >
                  {segment.percent}%
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-3 text-[10px] text-[#667085]">
            {donutSegments.map((segment) => (
              <button
                key={segment.label}
                type="button"
                onMouseEnter={() => setActiveSegment(segment.label)}
                onFocus={() => setActiveSegment(segment.label)}
                onMouseLeave={() => setActiveSegment(null)}
                className={cn(
                  "flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-left outline-none transition-colors hover:bg-white/70",
                  activeSegment === segment.label ? "bg-white ring-2 ring-[#D1E9FF]" : "",
                )}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: segment.color }} />
                {segment.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function CsMiniCompletionGauge({ value, color }: { value: number; color: string }) {
  const boundedValue = Math.max(0, Math.min(100, value));
  return (
    <div className="relative h-7 w-7 rounded-full" style={{ background: `conic-gradient(${color} 0deg ${boundedValue * 3.6}deg, #E5E7EB ${boundedValue * 3.6}deg 360deg)` }}>
      <div className="absolute inset-[3px] rounded-full bg-white" />
      <div className="absolute inset-0 flex items-center justify-center text-[8px] font-semibold text-[#667085]">
        {boundedValue}%
      </div>
    </div>
  );
}

function CsFieldFixProgressTable({ fieldFixes }: AdminFieldFixesProgressProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [progressFilter, setProgressFilter] = useState<"all" | "on_track" | "attention" | "urgent">("all");
  const [sortBy, setSortBy] = useState<"default" | "completion_desc" | "completion_asc">("default");
  const pageSize = 10;

  const rows = useMemo(() => {
    const source = fieldFixes ?? [];
    return source.map((ff, index) => {
      const totalVINs = Number(ff.totalVINs ?? 0);
      const completedVINs = Number(ff.completedVINs ?? 0);
      const completion = totalVINs ? Math.round((completedVINs / totalVINs) * 100) : 0;
      const elapsedMonths = elapsedMonthsSinceRelease(ff.qmReleaseDate);
      const bucket = completion >= 70 ? "on_track" : completion >= 30 ? "attention" : "urgent";
      const ringColor = bucket === "on_track" ? "#22C55E" : bucket === "attention" ? "#F59E0B" : bucket === "urgent" ? "#EF4444" : "#D1D5DB";
      const cftNumber = ff.cftNumber ?? ff.qmCode ?? "—";

      return {
        id: String(ff.id ?? `${ff.cftNumber ?? ff.name ?? "ff"}-${index}`),
        cftNumber,
        name: ff.name || "—",
        releaseDate: ff.qmReleaseDate
          ? new Date(ff.qmReleaseDate).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" })
          : "—",
        elapsedMonths,
        vinAffected: totalVINs,
        vinCompleted: completedVINs,
        completion,
        completionLast3M: Math.max(80, Math.min(100, completion || 80)),
        completionLast6M: Math.max(80, Math.min(100, completion || 80)),
        ringColor,
      };
    });
  }, [fieldFixes]);

  const filteredRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    let list = rows.filter((row) => {
      const matchesQuery =
        !query || [row.cftNumber, row.name].some((value) => String(value).toLowerCase().includes(query));
      const bucket = row.completion >= 70 ? "on_track" : row.completion >= 30 ? "attention" : "urgent";
      const matchesProgress = progressFilter === "all" || bucket === progressFilter;
      return matchesQuery && matchesProgress;
    });
    if (sortBy === "completion_desc") list = [...list].sort((a, b) => b.completion - a.completion);
    else if (sortBy === "completion_asc") list = [...list].sort((a, b) => a.completion - b.completion);
    return list;
  }, [rows, searchQuery, progressFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filteredRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const handleExportCs = () => {
    const headers = [
      "CFT Number",
      "Name",
      "Release Date",
      "Elapsed Months",
      "VIN Affected",
      "VIN Completed",
      "Completion %",
      "Completion % Last 3M",
      "Completion % Last 6M",
    ];
    const csvRows = filteredRows.map((row) => [
      row.cftNumber,
      row.name,
      row.releaseDate,
      row.elapsedMonths,
      row.vinAffected,
      row.vinCompleted,
      row.completion,
      row.completionLast3M,
      row.completionLast6M,
    ]);
    downloadCsv(`cs-field-fix-progress_${todayCsvSuffix()}.csv`, csvFromRows(headers, csvRows));
  };

  return (
    <section className="rounded-xl border border-[#E7E7E7] bg-white px-4 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-[16px] font-semibold text-[#344054]">Field Fix Progress</h2>
      </div>

      <div className="rounded-[12px] border border-[#EAECF0] bg-white px-3 py-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-[300px]">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 z-[1] h-[14px] w-[14px] -translate-y-1/2 text-[#98A2B3]" />
            <Input
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Search by CFT Number..."
              className="h-11 rounded-[10px] border-[#D0D5DD] bg-white !pl-11 pr-3 text-[14px] text-[#344054] placeholder:font-medium placeholder:text-[#98A2B3]"
            />
          </div>

          <div className="flex items-center gap-2">
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 w-10 rounded-[10px] border-[#D0D5DD] bg-white p-0 text-[#667085] hover:bg-[#F9FAFB]"
                  aria-label="Filters"
                >
                  <Filter className="h-4 w-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[240px] rounded-[12px] border-[#EAECF0] p-3 shadow-[0_12px_28px_rgba(16,24,40,0.12)]">
                <p className="mb-2 text-[12px] font-semibold text-[#344054]">Quick filters</p>
                <div className="space-y-1">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-[#98A2B3]">Status</p>
                  {([
                    { value: "all", label: "All" },
                    { value: "on_track", label: "On Track" },
                    { value: "attention", label: "Attention" },
                    { value: "urgent", label: "Urgent" },
                  ] as const).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => { setProgressFilter(opt.value); setPage(1); }}
                      className={cn(
                        "block w-full rounded-[8px] px-2 py-1.5 text-left text-[13px] hover:bg-[#F9FAFB]",
                        progressFilter === opt.value ? "bg-[#F2F4F7] font-semibold text-[#344054]" : "text-[#475467]"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="my-2 h-px bg-[#EAECF0]" />
                <div className="space-y-1">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-[#98A2B3]">Sort</p>
                  {([
                    { value: "default", label: "Default" },
                    { value: "completion_desc", label: "Completion % (high → low)" },
                    { value: "completion_asc", label: "Completion % (low → high)" },
                  ] as const).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => { setSortBy(opt.value); setPage(1); }}
                      className={cn(
                        "block w-full rounded-[8px] px-2 py-1.5 text-left text-[13px] hover:bg-[#F9FAFB]",
                        sortBy === opt.value ? "bg-[#F2F4F7] font-semibold text-[#344054]" : "text-[#475467]"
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
                    setProgressFilter("all");
                    setSortBy("default");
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
              onClick={() => {
                setSearchQuery("");
                setProgressFilter("all");
                setSortBy("default");
                setPage(1);
              }}
              className="h-10 rounded-[10px] border-[#D0D5DD] px-4 text-[14px] font-medium text-[#667085] hover:bg-[#F9FAFB]"
            >
              Clear
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleExportCs}
              className={DASHBOARD_PRIMARY_ACTION_BUTTON_CLASS}
            >
              <Download className="h-4 w-4 shrink-0 text-[#D80C0C]" />
              Export
            </Button>
          </div>
        </div>
      </div>

      <div className="mt-3 overflow-x-auto rounded-[12px] border border-[#EAECF0]">
        <table className="w-full min-w-[1180px] border-separate border-spacing-0">
          <thead>
            <tr className="bg-[#F9FAFB]">
              {[
                "CFT Number",
                "Name",
                "Release Date",
                "Elapsed Months",
                "VIN Affected",
                "VIN Completed",
                "Completion %",
                "Completion % Last 3M",
                "Completion % Last 6M",
              ].map((label, index) => (
                <th
                  key={label}
                  className={cn(
                    "border-b border-r border-[#EAECF0] px-4 py-4 text-left text-[12px] font-medium text-[#667085]",
                    index === 8 && "border-r-0",
                  )}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.length ? (
              pageRows.map((row, index) => (
                <tr key={row.id} className={cn(index % 2 === 0 ? "bg-white" : "bg-[#FCFCFD]")}>
                  <td className="border-b border-r border-[#EAECF0] px-4 py-4 text-[12px] font-medium text-[#475467]">{row.cftNumber}</td>
                  <td className="border-b border-r border-[#EAECF0] px-4 py-4 text-[12px] text-[#475467]">{row.name}</td>
                  <td className="border-b border-r border-[#EAECF0] px-4 py-4 text-[12px] text-[#475467]">{row.releaseDate}</td>
                  <td className="border-b border-r border-[#EAECF0] px-4 py-4 text-[12px] text-[#475467]">{row.elapsedMonths}</td>
                  <td className="border-b border-r border-[#EAECF0] px-4 py-4 text-[12px] text-[#475467]">{row.vinAffected}</td>
                  <td className="border-b border-r border-[#EAECF0] px-4 py-4 text-[12px] text-[#475467]">{row.vinCompleted}</td>
                  <td className="border-b border-r border-[#EAECF0] px-4 py-4">
                    <CsMiniCompletionGauge value={row.completion} color={row.ringColor} />
                  </td>
                  <td className="border-b border-r border-[#EAECF0] px-4 py-4 text-[12px] text-[#475467]">{row.completionLast3M}%</td>
                  <td className="border-b border-[#EAECF0] px-4 py-4 text-[12px] text-[#475467]">{row.completionLast6M}%</td>
                </tr>
              ))
            ) : (
              <tr className="bg-white">
                <td colSpan={9} className="border-b border-[#EAECF0] px-4 py-10 text-center text-[12px] text-[#98A2B3]">
                  No field fixes match the current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex items-center justify-between pt-1">
        <span className="text-[12px] text-[#667085]">Showing {pageRows.length} results out of {filteredRows.length}</span>
        <div className="flex items-center gap-2 text-[12px] text-[#667085]">
          <span className="flex h-8 min-w-8 items-center justify-center rounded-[10px] border border-[#D0D5DD] bg-white px-2 font-medium text-[#344054]">
            {currentPage}
          </span>
          <span>of {totalPages}</span>
          <Button
            type="button"
            variant="outline"
            className="h-8 w-8 rounded-[10px] border-[#D0D5DD] bg-white p-0 text-[#667085] hover:bg-[#F9FAFB]"
            disabled={currentPage <= 1}
            onClick={() => setPage((prev) => Math.max(1, prev - 1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-8 w-8 rounded-[10px] border-[#D0D5DD] bg-white p-0 text-[#667085] hover:bg-[#F9FAFB]"
            disabled={currentPage >= totalPages}
            onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </section>
  );
}

function formatCompactMetric(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)} M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)} K`;
  return value.toLocaleString();
}

function formatBudgetCurrency(value: number) {
  return `¥ ${Math.round(value / 1000)}K`;
}

function formatCompactBudgetValue(value: number) {
  return `¥ ${Math.round(value / 1000)}K`;
}

function SemiCircularGauge({ value, color }: { value: number; color: string }) {
  const boundedValue = Math.max(0, Math.min(100, value));

  return (
    <div className="relative h-[58px] w-[94px]">
      <svg viewBox="0 0 100 60" className="h-full w-full overflow-visible">
        <path
          d="M 12 48 A 36 36 0 0 1 88 48"
          fill="none"
          stroke="#E5E7EB"
          strokeWidth="6"
          strokeLinecap="round"
          pathLength={100}
        />
        <path
          d="M 12 48 A 36 36 0 0 1 88 48"
          fill="none"
          stroke={color}
          strokeWidth="6"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={`${boundedValue} 100`}
        />
      </svg>
      <span className="absolute inset-x-0 bottom-1 text-center text-[18px] font-semibold leading-none text-[#111827]">
        {boundedValue}%
      </span>
    </div>
  );
}

function DonutGauge({
  value,
  color,
  trackColor = "#EEF2F6",
  label,
  sublabel,
  sublabelColor = "#D92D20",
  detailLabel,
  segments,
}: {
  value: number;
  color: string;
  trackColor?: string;
  label: string;
  sublabel: string;
  sublabelColor?: string;
  detailLabel?: string;
  segments?: { value: number; color: string }[];
}) {
  const boundedValue = Math.max(0, Math.min(100, value));
  const gradient = segments?.length
    ? `conic-gradient(${segments
        .map((segment, index) => {
          const start = segments.slice(0, index).reduce((sum, item) => sum + item.value, 0);
          const end = start + segment.value;
          return `${segment.color} ${start * 3.6}deg ${end * 3.6}deg`;
        })
        .join(", ")})`
    : `conic-gradient(${color} 0deg ${boundedValue * 3.6}deg, ${trackColor} ${boundedValue * 3.6}deg 360deg)`;

  return (
    <div className="relative flex h-[112px] w-[112px] items-center justify-center">
      <div
        className="h-full w-full rounded-full"
        style={{
          background: gradient,
          transform: "rotate(-90deg)",
        }}
      />
      <div className="absolute inset-[16px] rounded-full bg-white" />
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[14px] font-semibold leading-none text-[#364153] sm:text-[15px]">{label}</span>
        <span className="mt-1.5 text-[11px] font-semibold" style={{ color: sublabelColor }}>{sublabel}</span>
        {detailLabel ? <span className="mt-1 text-[9px] text-[#667085]">{detailLabel}</span> : null}
      </div>
    </div>
  );
}

function AdminBudgetMonitoring({ fieldFixes, roRegionId }: AdminBudgetMonitoringProps) {
  const [activeTab, setActiveTab] = useState<"budget" | "parts" | "preparation">("budget");
  const [searchQuery, setSearchQuery] = useState("");

  const budgetRows = useMemo(() => {
    return (fieldFixes ?? []).slice(0, 8).map((ff, index) => {
      const vinTotal = Math.max(Number(ff.totalVINs ?? 0), 120);
      const vinCompleted = Math.max(Number(ff.completedVINs ?? 0), 0);
      const totalBudget = Math.max(980_000, Math.round((vinTotal * 4800 + 250_000 + index * 30_000) / 10_000) * 10_000);
      const consumedPct =
        index === 0 ? 110 : index === 1 ? 90 : Math.max(68, Math.min(112, Math.round(vinPct(ff) + 28 - index * 4)));
      const consumedBudget = Math.round(totalBudget * (consumedPct / 100));

      const partsBudget = Math.round(totalBudget * 0.4);
      const laborBudget = Math.round(totalBudget * 0.15);
      const serviceBudget = Math.round(totalBudget * 0.3);
      const adminBudget = totalBudget - partsBudget - laborBudget - serviceBudget;

      const partsConsumed = Math.round(consumedBudget * 0.4);
      const laborConsumed = Math.round(consumedBudget * 0.15);
      const serviceConsumed = Math.round(consumedBudget * 0.3);
      const adminConsumed = consumedBudget - partsConsumed - laborConsumed - serviceConsumed;

      if (index === 0) {
        return {
          id: String(ff.id ?? `${ff.cftNumber ?? ff.qmCode ?? ff.name ?? "ff"}-${index}`),
          ff,
          displayCode: "8000",
          totalBudget: 980_000,
          consumedBudget: 1_050_000,
          consumedPct: 110,
          overBudget: true,
          vinTotal,
          vinCompleted,
          gaugeSegments: [
            { value: 75, color: "#F3C56B" },
            { value: 25, color: "#FB7185" },
          ],
          legendItems: [
            { label: "Total Budget", color: "#F3C56B" },
            { label: "Overflow", color: "#FB7185" },
          ],
          categories: [
            {
              key: "parts",
              label: "Parts",
              color: "#A8E2F1",
              cardAmount: 80_000,
              cardShareLabel: "(5%)",
              progressActual: 375_000,
              progressTarget: 400_000,
              progressPercentLabel: "(120%)",
              progressWidth: 100,
              overflow: true,
            },
            {
              key: "labor",
              label: "Labor",
              color: "#D7B8FF",
              cardAmount: 120_000,
              cardShareLabel: "(15%)",
              progressActual: 250_000,
              progressTarget: 300_000,
              progressPercentLabel: "(95%)",
              progressWidth: 95,
              overflow: false,
            },
            {
              key: "service",
              label: "Service",
              color: "#F6C2DF",
              cardAmount: 260_000,
              cardShareLabel: "(30%)",
              progressActual: 133_000,
              progressTarget: 100_000,
              progressPercentLabel: "(105%)",
              progressWidth: 100,
              overflow: true,
            },
            {
              key: "admin",
              label: "Admin",
              color: "#F5D681",
              cardAmount: 460_000,
              cardShareLabel: "(50%)",
              progressActual: 75_000,
              progressTarget: 100_000,
              progressPercentLabel: "(78%)",
              progressWidth: 78,
              overflow: false,
            },
          ],
        };
      }

      return {
        id: String(ff.id ?? `${ff.cftNumber ?? ff.qmCode ?? ff.name ?? "ff"}-${index}`),
        ff,
        displayCode: ff.cftNumber ?? ff.qmCode ?? `C${10000 + index}`,
        totalBudget,
        consumedBudget,
        consumedPct,
        overBudget: consumedPct > 100,
        vinTotal,
        vinCompleted,
        gaugeSegments: undefined,
        legendItems: [{ label: "Consumed Budget", color: "#86EFAC" }],
        categories: [
          {
            key: "parts",
            label: "Parts",
            color: "#A8E2F1",
            cardAmount: partsConsumed,
            cardShareLabel: `(${Math.round((partsConsumed / consumedBudget) * 100)}%)`,
            progressActual: partsConsumed,
            progressTarget: partsBudget,
            progressPercentLabel: `(${Math.round((partsConsumed / partsBudget) * 100)}%)`,
            progressWidth: Math.min(100, Math.round((partsConsumed / partsBudget) * 100)),
            overflow: partsConsumed > partsBudget,
          },
          {
            key: "labor",
            label: "Labor",
            color: "#D7B8FF",
            cardAmount: laborConsumed,
            cardShareLabel: `(${Math.round((laborConsumed / consumedBudget) * 100)}%)`,
            progressActual: laborConsumed,
            progressTarget: laborBudget,
            progressPercentLabel: `(${Math.round((laborConsumed / laborBudget) * 100)}%)`,
            progressWidth: Math.min(100, Math.round((laborConsumed / laborBudget) * 100)),
            overflow: laborConsumed > laborBudget,
          },
          {
            key: "service",
            label: "Service",
            color: "#F6C2DF",
            cardAmount: serviceConsumed,
            cardShareLabel: `(${Math.round((serviceConsumed / consumedBudget) * 100)}%)`,
            progressActual: serviceConsumed,
            progressTarget: serviceBudget,
            progressPercentLabel: `(${Math.round((serviceConsumed / serviceBudget) * 100)}%)`,
            progressWidth: Math.min(100, Math.round((serviceConsumed / serviceBudget) * 100)),
            overflow: serviceConsumed > serviceBudget,
          },
          {
            key: "admin",
            label: "Admin",
            color: "#F5D681",
            cardAmount: adminConsumed,
            cardShareLabel: `(${Math.round((adminConsumed / consumedBudget) * 100)}%)`,
            progressActual: adminConsumed,
            progressTarget: adminBudget,
            progressPercentLabel: `(${Math.round((adminConsumed / adminBudget) * 100)}%)`,
            progressWidth: Math.min(100, Math.round((adminConsumed / adminBudget) * 100)),
            overflow: adminConsumed > adminBudget,
          },
        ],
      };
    });
  }, [fieldFixes]);

  const filteredRows = useMemo(() => {
    const query = normalizeText(searchQuery);
    return budgetRows.filter((row) =>
      !query
        || [row.displayCode, row.ff.name, row.ff.qmCode, row.ff.cftNumber].some((value) => normalizeText(String(value ?? "")).includes(query)),
    );
  }, [budgetRows, searchQuery]);

  const budgetSummary = useMemo(() => {
    const allocated = filteredRows.reduce((sum, row) => sum + row.totalBudget, 0);
    const consumed = filteredRows.reduce((sum, row) => sum + row.consumedBudget, 0);
    const totalVins = filteredRows.reduce((sum, row) => sum + row.vinTotal, 0);
    const completedVins = filteredRows.reduce((sum, row) => sum + row.vinCompleted, 0);
    const highConsumption = filteredRows.filter((row) => row.consumedPct >= 90).length;
    const depleted = filteredRows.filter((row) => row.consumedPct > 100).length;

    return {
      allocated,
      consumed,
      budgetPct: allocated > 0 ? Math.round((consumed / allocated) * 100) : 0,
      totalVins,
      completedVins,
      vinPct: totalVins > 0 ? Math.round((completedVins / totalVins) * 100) : 0,
      highConsumption,
      depleted,
    };
  }, [filteredRows]);

  const tabs = [
    { id: "budget" as const, label: "Budget Monitoring" },
    { id: "parts" as const, label: "Parts Details" },
    { id: "preparation" as const, label: "Field Fix Preparation Status" },
  ];

  const handleDownloadBudgetConsumption = () => {
    const headers = [
      "CFT / FF Code",
      "FF Name",
      "Total Budget",
      "Consumed Budget",
      "Consumed %",
      "Over Budget",
      "VIN Total",
      "VIN Completed",
      "Parts Allocated",
      "Parts Consumed",
      "Labor Allocated",
      "Labor Consumed",
      "Service Allocated",
      "Service Consumed",
      "Admin Allocated",
      "Admin Consumed",
    ];
    const rows = filteredRows.map((row) => {
      const findCat = (key: string) => row.categories?.find((c) => c.key === key);
      const parts = findCat("parts");
      const labor = findCat("labor");
      const service = findCat("service");
      const admin = findCat("admin");
      return [
        row.displayCode,
        row.ff.name ?? "",
        row.totalBudget,
        row.consumedBudget,
        row.consumedPct,
        row.overBudget ? "Yes" : "No",
        row.vinTotal,
        row.vinCompleted,
        parts?.progressTarget ?? "",
        parts?.progressActual ?? "",
        labor?.progressTarget ?? "",
        labor?.progressActual ?? "",
        service?.progressTarget ?? "",
        service?.progressActual ?? "",
        admin?.progressTarget ?? "",
        admin?.progressActual ?? "",
      ];
    });
    downloadCsv(`budget-consumption-status_${todayCsvSuffix()}.csv`, csvFromRows(headers, rows));
  };

  return (
    <section className="rounded-xl border border-[#E7E7E7] bg-white px-4 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
      <div className="border-b border-[#EAECF0]">
        <div className="flex flex-wrap items-center gap-6">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "relative inline-flex items-center pb-3 text-[14px] font-medium transition-colors after:absolute after:bottom-[-1px] after:left-0 after:right-0 after:h-[2px] after:rounded-full after:content-['']",
                activeTab === tab.id ? "text-[#FF2D20] after:bg-[#FF2D20]" : "text-[#667085] after:bg-transparent",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === "parts" ? (
        <div className="pt-4">
          <AdminPartsDetails fieldFixes={fieldFixes} />
        </div>
      ) : activeTab === "preparation" ? (
        <div className="pt-4">
          <AdminPreparationStatus />
        </div>
      ) : (
        <div className="space-y-4 pt-4">
          <div className="grid gap-3 xl:grid-cols-3">
            <div className="rounded-[14px] bg-[#F5F7FA] px-5 py-4">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[15px] font-medium text-[#667085]">Budget Consumption</p>
                  <div className="mt-4 flex items-center gap-6">
                    <div className="relative pr-6">
                      <p className="text-[31px] font-semibold leading-none text-[#364153]">{formatCompactMetric(budgetSummary.allocated)}</p>
                      <p className="mt-1 text-[14px] text-[#667085]">Allocated</p>
                      <div className="absolute right-0 top-1 h-10 w-px bg-[#D9DEE7]" />
                    </div>
                    <div>
                      <p className="text-[31px] font-semibold leading-none text-[#364153]">{formatCompactMetric(budgetSummary.consumed)}</p>
                      <p className="mt-1 text-[14px] text-[#667085]">Consumed</p>
                    </div>
                  </div>
                </div>
                <SemiCircularGauge value={budgetSummary.budgetPct} color="#DC2626" />
              </div>
            </div>

            <div className="rounded-[14px] bg-[#F5F7FA] px-5 py-4">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[15px] font-medium text-[#667085]">VIN Completion</p>
                  <div className="mt-4 flex items-center gap-6">
                    <div className="relative pr-6">
                      <p className="text-[31px] font-semibold leading-none text-[#364153]">{formatCompactMetric(budgetSummary.totalVins)}</p>
                      <p className="mt-1 text-[14px] text-[#667085]">Total</p>
                      <div className="absolute right-0 top-1 h-10 w-px bg-[#D9DEE7]" />
                    </div>
                    <div>
                      <p className="text-[31px] font-semibold leading-none text-[#364153]">{formatCompactMetric(budgetSummary.completedVins)}</p>
                      <p className="mt-1 text-[14px] text-[#667085]">Completed</p>
                    </div>
                  </div>
                </div>
                <SemiCircularGauge value={budgetSummary.vinPct} color="#16A34A" />
              </div>
            </div>

            <div className="rounded-[14px] bg-[#F5F7FA] px-5 py-4">
              <p className="text-[15px] font-medium text-[#667085]">FF &gt; 90% Budget Consumption</p>
              <div className="mt-5 flex items-center gap-6">
                <div className="relative pr-6">
                  <p className="text-[31px] font-semibold leading-none text-[#364153]">{budgetSummary.highConsumption}</p>
                  <p className="mt-1 text-[14px] text-[#667085]">Total</p>
                  <div className="absolute right-0 top-1 h-10 w-px bg-[#D9DEE7]" />
                </div>
                <div>
                  <p className="text-[31px] font-semibold leading-none text-[#364153]">{budgetSummary.depleted}</p>
                  <p className="mt-1 text-[14px] text-[#667085]">Depleted</p>
                </div>
              </div>
              <div className="mt-5 h-[4px] rounded-full bg-[#F8CACA]">
                <div
                  className="h-[4px] rounded-full bg-[#FF2D20]"
                  style={{
                    width: `${budgetSummary.highConsumption > 0 ? Math.min(100, Math.round((budgetSummary.depleted / budgetSummary.highConsumption) * 100)) : 0}%`,
                  }}
                />
              </div>
            </div>
          </div>

          <div className="rounded-[14px] border border-[#E7E7E7] bg-white">
            <div className="flex flex-col gap-3 border-b border-[#EAECF0] px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
              <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-[#344054]">Budget Consumption Status</h2>
              <div className="flex items-center gap-3">
                <div className="relative w-full lg:w-[270px]">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 z-[1] h-[14px] w-[14px] -translate-y-1/2 text-[#98A2B3]" />
                  <Input
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Search by CFT Number..."
                    className="h-11 rounded-[10px] border-[#D0D5DD] bg-white !pl-11 pr-3 text-[14px] text-[#344054] placeholder:font-medium placeholder:text-[#98A2B3]"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-11 rounded-[10px] border-[#D0D5DD] bg-white p-0 text-[#667085] hover:bg-[#F9FAFB]"
                  onClick={handleDownloadBudgetConsumption}
                  aria-label="Download Budget Consumption Status CSV"
                >
                  <Download className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="space-y-0">
              {filteredRows.slice(0, 2).map((row, index) => (
                <div key={row.id} className={cn("px-4 py-4", index > 0 && "border-t border-[#EAECF0]")}>
                  <div className="rounded-[14px] bg-[#F5F6F8] px-4 py-4">
                    <div className="mb-4 border-b border-[#E5E7EB] pb-3">
                      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                        <div className="flex items-center gap-2">
                        <span className="text-[18px] font-semibold text-[#344054]">{row.displayCode}</span>
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[11px] font-medium",
                            row.overBudget ? "bg-[#FEE4E2] text-[#D92D20]" : "bg-[#DCFCE7] text-[#15803D]",
                          )}
                        >
                          {row.overBudget ? "Over Budget" : "Under Budget"}
                        </span>
                        </div>
                        <span className="inline-flex rounded-full bg-[#F9E3E2] px-3 py-1 text-[12px] font-medium text-[#7A271A]">
                          {formatBudgetCurrency(row.consumedBudget)} ({row.consumedPct}%) Consumed
                        </span>
                      </div>
                    </div>

                    <div className="grid gap-3 xl:grid-cols-[162px_minmax(0,1fr)]">
                      <div className="mr-1 flex flex-col items-center justify-center rounded-[14px] border-r border-[#E5E7EB] bg-[#F5F6F8] px-1 pr-8 py-4">
                      <DonutGauge
                        value={Math.min(100, row.consumedPct)}
                        color={row.overBudget ? "#F3C56B" : "#86EFAC"}
                        trackColor="#E2E8F0"
                        label={`${Math.round(row.consumedBudget / 1000)} K`}
                        sublabel={`${row.consumedPct}%`}
                        sublabelColor={row.overBudget ? "#D92D20" : "#16A34A"}
                        detailLabel={`of ${Math.round(row.totalBudget / 1000)}K`}
                        segments={row.gaugeSegments}
                      />
                        {row.legendItems?.length ? (
                          <div className="mt-4 flex w-full items-center justify-between gap-2 px-1">
                            {row.legendItems.map((item) => (
                              <span key={item.label} className="flex items-center gap-1 whitespace-nowrap text-[10px] text-[#667085]">
                                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
                                {item.label}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>

                      <div className="space-y-4">
                        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-5">
                          <div className="rounded-[10px] border border-[#EAECF0] bg-white px-3 py-2.5 shadow-[0_2px_8px_rgba(16,24,40,0.06)]">
                            <p className="text-[12px] text-[#98A2B3]">Total Budget</p>
                            <p className="mt-1.5 text-[18px] font-semibold leading-none text-[#344054]">{formatBudgetCurrency(row.totalBudget)}</p>
                          </div>
                          {row.categories.map((category) => (
                            <div
                              key={category.key}
                              className="rounded-[10px] border border-[#EAECF0] bg-white px-3 py-2.5 shadow-[0_2px_8px_rgba(16,24,40,0.06)]"
                            >
                              <p className="text-[12px] text-[#98A2B3]">{category.label} Cost</p>
                              <div className="mt-1.5 flex items-baseline gap-1">
                                <p className="text-[18px] font-semibold leading-none text-[#344054]">{formatCompactBudgetValue(category.cardAmount)}</p>
                                <p className="text-[12px] text-[#667085]">{category.cardShareLabel}</p>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="space-y-3">
                          {row.categories.map((category) => {
                            return (
                              <div key={category.key} className="grid grid-cols-[64px_minmax(0,1fr)_160px] items-center gap-3">
                                <span className="text-[13px] text-[#667085]">{category.label}</span>
                                <div className="relative h-[6px] rounded-full bg-[#EEF2F6]">
                                  <div
                                    className="h-[6px] rounded-full"
                                    style={{
                                      width: `${category.progressWidth}%`,
                                      backgroundColor: category.color,
                                    }}
                                  />
                                  {category.overflow ? (
                                    <div
                                      className="absolute right-0 top-0 h-[6px] w-12 rounded-r-full"
                                      style={{
                                        backgroundImage:
                                          "repeating-linear-gradient(-45deg, #D92D20 0 4px, #FECACA 4px 8px)",
                                      }}
                                    />
                                  ) : null}
                                </div>
                                <span className="text-right text-[12px] text-[#667085]">
                                  {formatBudgetCurrency(category.progressActual)} / {formatBudgetCurrency(category.progressTarget)}{" "}
                                  <span className={category.overflow ? "font-semibold text-[#D92D20]" : "text-[#667085]"}>
                                    {category.progressPercentLabel}
                                  </span>
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              {filteredRows.length === 0 && (
                <div className="px-4 py-10 text-center text-[14px] text-[#667085]">No budget entries match this search.</div>
              )}
            </div>
          </div>

          <AdminMarketBudgetConsumption />
          <AdminBudgetOverviewList roRegionId={roRegionId} />
        </div>
      )}
    </section>
  );
}

function AdminMarketBudgetConsumption() {
  const legend = [
    { label: "<30%", color: "#5DC687" },
    { label: "30-60%", color: "#9FECC0" },
    { label: "60-90%", color: "#F7DA96" },
    { label: ">90%", color: "#F9A3A8" },
  ] as const;

  const marketTiles: Array<{ region: string; value: string; risk: string }> = [
    { region: "APAC", value: "¥ 3.0K", risk: "<30%" },
    { region: "EMEA", value: "¥ 2.9K", risk: "30-60%" },
    { region: "Americas", value: "¥ 2.1K", risk: "60-90%" },
    { region: "SEA", value: "¥ 1.4K", risk: "<30%" },
    { region: "MENA", value: "¥ 1.0K", risk: "30-60%" },
    { region: "Oceania", value: "¥ 0.6K", risk: "30-60%" },
    { region: "Japan", value: "¥ 1.1K", risk: "<30%" },
    { region: "Korea", value: "¥ 0.8K", risk: "<30%" },
    { region: "China", value: "¥ 2.6K", risk: ">90%" },
    { region: "Mexico", value: "¥ 0.3K", risk: "30-60%" },
    { region: "Germany", value: "¥ 0.8K", risk: "<30%" },
    { region: "UK", value: "¥ 0.8K", risk: "<30%" },
    { region: "France", value: "¥ 0K", risk: ">90%" },
    { region: "USA", value: "¥ 0.6K", risk: "30-60%" },
    { region: "India", value: "¥ 0.5K", risk: ">90%" },
    { region: "Nordics", value: "¥ 1.4K", risk: ">90%" },
  ];

  const handleDownloadMarketBudget = () => {
    const headers = ["Region / Country", "Consumption Value", "Risk Level"];
    const rows = marketTiles.map((tile) => [tile.region, tile.value, tile.risk]);
    downloadCsv(`market-budget-consumption_${todayCsvSuffix()}.csv`, csvFromRows(headers, rows));
  };

  const MarketTile = ({
    name,
    value,
    bg,
    text,
    className = "",
    style,
  }: {
    name: string;
    value: string;
    bg: string;
    text: string;
    className?: string;
    style?: React.CSSProperties;
  }) => (
    <div
      className={cn(
        "min-h-0 rounded-[8px] border border-white/80 px-2.5 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.24)]",
        className,
      )}
      style={{ backgroundColor: bg, color: text, ...style }}
    >
      <p className="text-[10px] font-semibold leading-none">{name}</p>
      <p className="mt-1 text-[9px] font-medium leading-none">{value}</p>
    </div>
  );

  return (
    <section className="rounded-xl border border-[#E7E7E7] bg-white px-4 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-[14px] font-semibold text-[#344054]">Market Budget Consumption</h2>
        <Button
          type="button"
          variant="outline"
          className="h-9 w-9 rounded-[10px] border-[#D0D5DD] bg-white p-0 text-[#667085] hover:bg-[#F9FAFB]"
          onClick={handleDownloadMarketBudget}
          aria-label="Download Market Budget Consumption CSV"
        >
          <Download className="h-4 w-4" />
        </Button>
      </div>

      <div className="rounded-[12px] border border-[#EAECF0] bg-white p-3">
        <div className="flex h-[304px] gap-1.5 overflow-hidden rounded-[12px] bg-[#F8FAFC]">
          <div className="flex h-full flex-col gap-1.5" style={{ width: "33.5%" }}>
            <MarketTile name="APAC" value="¥ 3.0K" bg="#5DC687" text="#F8FFFB" className="flex-[1.22]" />
            <MarketTile name="EMEA" value="¥ 2.9K" bg="#9FECC0" text="#24553A" className="flex-1" />
          </div>

          <div className="flex h-full flex-col gap-1.5" style={{ width: "20.5%" }}>
            <MarketTile name="Americas" value="¥ 2.1K" bg="#F7DA96" text="#6A4D00" className="flex-[1.03]" />
            <MarketTile name="SEA" value="¥ 1.4K" bg="#5DC687" text="#F8FFFB" className="flex-[0.72]" />
            <MarketTile name="MENA" value="¥ 1.0K" bg="#9FECC0" text="#24553A" className="flex-[0.58]" />
          </div>

          <div className="flex h-full flex-col gap-1.5" style={{ width: "10.5%" }}>
            <MarketTile name="Oceania" value="¥ 0.6K" bg="#9AE8B1" text="#24553A" className="flex-[0.5]" />
            <MarketTile name="Japan" value="¥ 1.1K" bg="#5DC687" text="#F8FFFB" className="flex-[1.04]" />
            <MarketTile name="Korea" value="¥ 0.8K" bg="#5DC687" text="#F8FFFB" className="flex-[0.7]" />
          </div>

          <div className="flex h-full flex-col gap-1.5" style={{ width: "28%" }}>
            <MarketTile name="China" value="¥ 2.6K" bg="#F497A0" text="#6A2E39" className="flex-[1.08]" />

            <div className="flex flex-[0.34] gap-1.5">
              <MarketTile name="Mexico" value="¥ 0.3K" bg="#9FECC0" text="#24553A" className="flex-[0.43]" />
              <MarketTile name="Germany" value="¥ 0.8K" bg="#5DC687" text="#F8FFFB" className="flex-1" />
            </div>

            <div className="flex flex-[0.52] gap-1.5">
              <MarketTile name="UK" value="¥ 0.8K" bg="#5DC687" text="#F8FFFB" className="flex-[0.38]" />
              <MarketTile name="France" value="¥ 0K" bg="#F8A6AB" text="#6A2E39" className="flex-[0.62]" />
            </div>
          </div>

          <div className="flex h-full flex-col gap-1.5" style={{ width: "7.5%" }}>
            <MarketTile name="USA" value="¥ 0.6K" bg="#9AE8B1" text="#24553A" className="flex-[0.42]" />
            <MarketTile name="India" value="¥ 0.5K" bg="#F8A6AB" text="#6A2E39" className="flex-[0.64]" />
            <MarketTile name="Nordics" value="¥ 1.4K" bg="#F497A0" text="#6A2E39" className="flex-[0.73]" />
            <MarketTile name="Nordics" value="¥ 0K" bg="#F59CA3" text="#6A2E39" className="flex-[0.47]" />
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2 text-[12px] text-[#667085] md:flex-row md:items-center md:justify-between">
          <span>Block size = consumption value : Color = risk level</span>
          <div className="flex flex-wrap items-center gap-4">
            {legend.map((item) => (
              <span key={item.label} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: item.color }} />
                {item.label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

type PartsCellQuantities = {
  totalPossibleQty: number;
  ordersCreatedQty: number;
  allocatedQty: number;
  totalShipment: number;
  partsConsumed: number;
};

const EMPTY_PARTS_CELL: PartsCellQuantities = {
  totalPossibleQty: 0,
  ordersCreatedQty: 0,
  allocatedQty: 0,
  totalShipment: 0,
  partsConsumed: 0,
};

function buildPartsCell(allocation: PartsOverviewRow["allocation"], partConsumed: number): PartsCellQuantities {
  return {
    totalPossibleQty: Number(allocation?.totalPossibleQty ?? 0),
    ordersCreatedQty: Number(allocation?.ordersCreatedQty ?? 0),
    allocatedQty: Number(allocation?.allocatedQty ?? 0),
    totalShipment: Number(allocation?.totalShipment ?? 0),
    partsConsumed: Number(partConsumed ?? 0),
  };
}

function formatD2sBlobLabel(path: string | undefined | null): string {
  if (!path) return "";
  const base = path.split("/").pop() || path;
  return base.replace(/^FFP_KPI_Data_/i, "").replace(/\.xlsx$/i, "");
}

function partsOverviewEmptyMessage(row: PartsOverviewRow) {
  if (row.hasFieldFixParts) {
    return "Parts are on file but no D2S allocation data was found for these part numbers.";
  }
  return "No parts recorded for this field fix.";
}

function buildPartsAppliedFiltersFromDraft(input: {
  search: string;
  status: string;
  campaignType: string;
  region: string;
  year: string;
  dateRange: { from?: Date; to?: Date };
}): DashboardAppliedFilters {
  const filters: DashboardAppliedFilters = {};
  if (input.search.trim()) filters.search = input.search.trim();
  if (input.status.trim()) filters.status = input.status.trim();
  if (input.campaignType.trim()) filters.campaignType = input.campaignType.trim();
  if (input.region.trim()) filters.regionId = input.region.trim();
  if (input.year.trim()) filters.year = input.year.trim();
  const from = toIsoDateOnly(input.dateRange.from);
  const to = toIsoDateOnly(input.dateRange.to);
  if (from) filters.releaseDateFrom = from;
  if (to) filters.releaseDateTo = to;
  return filters;
}

function AdminPartsDetails({ fieldFixes }: { fieldFixes: FieldFix[] }) {
  const pageSize = 10;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftSearch, setDraftSearch] = useState("");
  const [draftStatus, setDraftStatus] = useState("");
  const [draftCampaignType, setDraftCampaignType] = useState("");
  const [draftRegion, setDraftRegion] = useState("");
  const [draftYear, setDraftYear] = useState("");
  const [draftDateRange, setDraftDateRange] = useState<{ from?: Date; to?: Date }>({});
  const [isDatePopoverOpen, setIsDatePopoverOpen] = useState(false);
  const [appliedFilters, setAppliedFilters] = useState<DashboardAppliedFilters>({});
  const [dbRegions, setDbRegions] = useState<Region[]>([]);

  const {
    rows,
    total,
    totals,
    totalsLoading,
    currentPage,
    totalPages,
    loading,
    paging,
    error,
    setPage,
    reload: loadPartsOverview,
    exportAllRows,
  } = usePartsOverviewPagedQuery({ pageSize, filters: appliedFilters });

  const [d2sStatus, setD2sStatus] = useState<Awaited<ReturnType<typeof api.dashboard.getD2sKpiIngestStatus>> | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void api.master
      .getRegions()
      .then((rows) => {
        if (!cancelled) setDbRegions(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!cancelled) setDbRegions([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const partsStatusOptions = useMemo(
    () => dashboardOptionsWithClear(
      DASHBOARD_STATUS_OPTIONS.map((option) => ({ value: option, label: formatStatus(option) })),
      "All statuses",
    ),
    [],
  );

  const partsCampaignTypeOptions = useMemo(
    () => dashboardOptionsWithClear(
      DASHBOARD_CAMPAIGN_TYPES.map((option) => ({ value: option, label: option })),
      "All types",
    ),
    [],
  );

  const partsRegionOptions = useMemo(
    () => dashboardOptionsWithClear(
      dbRegions
        .map((r) => ({
          value: String(r.id || "").trim(),
          label: String(r.name || r.code || "").trim() || String(r.id),
        }))
        .filter((opt) => opt.value && opt.label)
        .sort((a, b) => a.label.localeCompare(b.label)),
      "All regions",
    ),
    [dbRegions],
  );

  const partsYearOptions = useMemo(
    () => dashboardOptionsWithClear(
      dashboardYearOptions().map((option) => ({ value: option, label: option })),
      "All years",
    ),
    [],
  );

  const handleApplyPartsFilters = () => {
    setIsDatePopoverOpen(false);
    setAppliedFilters(
      buildPartsAppliedFiltersFromDraft({
        search: draftSearch,
        status: draftStatus,
        campaignType: draftCampaignType,
        region: draftRegion,
        year: draftYear,
        dateRange: draftDateRange,
      }),
    );
  };

  const clearPartsFilters = () => {
    setDraftSearch("");
    setDraftStatus("");
    setDraftCampaignType("");
    setDraftRegion("");
    setDraftYear("");
    setDraftDateRange({});
    setAppliedFilters({});
  };

  const hasAppliedPartsFilters = hasActiveDashboardFilters(appliedFilters);

  const loadD2sStatus = () =>
    api.dashboard
      .getD2sKpiIngestStatus()
      .then(setD2sStatus)
      .catch(() => setD2sStatus(null));

  useEffect(() => {
    loadD2sStatus();
  }, []);

  const handleFetchLatestD2s = async () => {
    setSyncing(true);
    setSyncNotice(null);
    try {
      const result = await api.dashboard.ingestD2sKpiBlob({ force: true });
      await loadD2sStatus();
      await loadPartsOverview();
      if (result.skipped) {
        setSyncNotice("Azure file unchanged — dashboard data is already up to date.");
      } else {
        setSyncNotice(
          `Synced ${result.rowsInserted.toLocaleString()} rows from ${formatD2sBlobLabel(result.blobPath) || result.blobPath}.`,
        );
      }
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : "Failed to sync from Azure blob");
    } finally {
      setSyncing(false);
    }
  };

  const [expandedId, setExpandedId] = useState<string>("");
  const [expandedKit, setExpandedKit] = useState<{ rowId: string; kit: string } | null>(null);

  useEffect(() => {
    setExpandedId("");
    setExpandedKit(null);
  }, [currentPage]);

  // Open the first row by default once data has loaded.
  useEffect(() => {
    if (!expandedId && rows.length > 0) {
      setExpandedId(rows[0].fieldFixId);
    }
  }, [rows, expandedId]);

  const summary = useMemo(() => {
    const totalVinBase = fieldFixes.reduce((sum, ff) => sum + Number(ff.totalVINs ?? 0), 0);
    const completedVinBase = fieldFixes.reduce((sum, ff) => sum + Number(ff.completedVINs ?? 0), 0);
    const allocatedQty = Number(totals.allocatedQty ?? 0);
    const partsConsumed = Number(totals.partsConsumed ?? 0);
    const totalShipment = Number(totals.totalShipment ?? 0);
    const ordersCreatedQty = Number(totals.ordersCreatedQty ?? 0);

    return {
      partsAllocated: allocatedQty,
      partsConsumed,
      partsConsumptionPct:
        allocatedQty > 0 ? Math.round((partsConsumed / allocatedQty) * 100) : 0,
      partsShipment: totalShipment,
      partsShipmentPct:
        ordersCreatedQty > 0
          ? Math.round((totalShipment / ordersCreatedQty) * 100)
          : 0,
      totalVins: totalVinBase,
      completedVins: completedVinBase,
      vinPct: totalVinBase > 0 ? Math.round((completedVinBase / totalVinBase) * 100) : 0,
    };
  }, [fieldFixes, totals]);

  const formatPartsMetric = (value: number, loadingTotals: boolean): string | number => {
    if (loadingTotals) return "—";
    return value;
  };

  const handleDownloadPartsOverview = async () => {
    const exportRows = await exportAllRows();
    const headers = [
      "Level",
      "CFT / Field Fix",
      "Kit Part Number",
      "Country Code",
      "Country Name",
      "Total Possible Qty",
      "Orders Created Qty",
      "Allocated Qty",
      "Total Shipment",
      "Parts Consumed",
      "Balance",
    ];
    const csvRows: Array<Array<unknown>> = [];
    for (const row of exportRows) {
      const ffLabel = row.cftNumber || row.name || row.fieldFixId || "";
      csvRows.push([
        "CFT",
        ffLabel,
        "",
        "",
        "",
        row.allocation?.totalPossibleQty ?? 0,
        row.allocation?.ordersCreatedQty ?? 0,
        row.allocation?.allocatedQty ?? 0,
        row.allocation?.totalShipment ?? 0,
        row.partConsumed ?? 0,
        row.balance ?? "",
      ]);
      for (const kit of row.kits ?? []) {
        csvRows.push([
          "Kit",
          ffLabel,
          kit.kitPartNumber ?? "",
          "",
          "",
          kit.allocation?.totalPossibleQty ?? 0,
          kit.allocation?.ordersCreatedQty ?? 0,
          kit.allocation?.allocatedQty ?? 0,
          kit.allocation?.totalShipment ?? 0,
          kit.partConsumed ?? 0,
          kit.balance ?? "",
        ]);
        for (const country of kit.countries ?? []) {
          csvRows.push([
            "Country",
            ffLabel,
            kit.kitPartNumber ?? "",
            country.countryCode ?? "",
            country.countryName ?? "",
            country.allocation?.totalPossibleQty ?? 0,
            country.allocation?.ordersCreatedQty ?? 0,
            country.allocation?.allocatedQty ?? 0,
            country.allocation?.totalShipment ?? 0,
            country.partConsumed ?? 0,
            country.balance ?? "",
          ]);
        }
      }
    }
    downloadCsv(`parts-overview-list_${todayCsvSuffix()}.csv`, csvFromRows(headers, csvRows));
  };

  const renderQuantityCells = (quantities: PartsCellQuantities, backgroundClass = "bg-white", compact = false) => {
    const cellPadding = compact ? "px-2.5 py-3" : "px-3 py-4";
    const partsConsumedDisplay = quantities.partsConsumed > 0 ? quantities.partsConsumed : "—";
    return (
      <>
        <td className={cn("border-b border-r border-[#EAECF0] text-[12px] font-normal text-[#475467]", cellPadding, backgroundClass)}>
          {quantities.totalPossibleQty}
        </td>
        <td className={cn("border-b border-r border-[#EAECF0] text-[12px] font-normal text-[#475467]", cellPadding, backgroundClass)}>
          {quantities.ordersCreatedQty}
        </td>
        <td className={cn("border-b border-r border-[#EAECF0] text-[12px] font-normal text-[#475467]", cellPadding, backgroundClass)}>
          {quantities.allocatedQty}
        </td>
        <td className={cn("border-b border-r border-[#EAECF0] text-[12px] font-normal text-[#475467]", cellPadding, backgroundClass)}>
          {quantities.totalShipment}
        </td>
        <td className={cn("border-b text-[12px] font-normal text-[#475467]", cellPadding, backgroundClass)}>
          {partsConsumedDisplay}
        </td>
      </>
    );
  };

  const renderKitCountriesTable = (kit: PartsOverviewKitRow, rowId: string) => (
    <div className="overflow-hidden rounded-[8px] border border-[#EAECF0] bg-white">
      <table className="w-full border-separate border-spacing-0">
        <thead>
          <tr className="bg-[#FAFBFC]">
            <th className="w-10 border-b border-r border-[#EAECF0] px-3 py-3" />
            <th className="min-w-[140px] border-b border-r border-[#EAECF0] px-3 py-3 text-left text-[12px] font-medium text-[#667085]">Country</th>
            <th className="min-w-[120px] border-b border-r border-[#EAECF0] px-3 py-3 text-left text-[12px] font-medium text-[#667085]">Possible Qty</th>
            <th className="min-w-[120px] border-b border-r border-[#EAECF0] px-3 py-3 text-left text-[12px] font-medium text-[#667085]">Orders</th>
            <th className="min-w-[120px] border-b border-r border-[#EAECF0] px-3 py-3 text-left text-[12px] font-medium text-[#667085]">Allocated</th>
            <th className="min-w-[120px] border-b border-r border-[#EAECF0] px-3 py-3 text-left text-[12px] font-medium text-[#667085]">Shipment</th>
            <th className="min-w-[110px] border-b border-r border-[#EAECF0] px-3 py-3 text-left text-[12px] font-medium text-[#667085]">Consumed</th>
            <th className="min-w-[100px] border-b px-3 py-3 text-left text-[12px] font-medium text-[#667085]">Balance</th>
          </tr>
        </thead>
        <tbody>
          {kit.countries.length === 0 ? (
            <tr>
              <td colSpan={8} className="border-b border-[#EAECF0] px-3 py-5 text-center text-[12px] font-normal text-[#98A2B3]">
                No country breakdown available for this kit.
              </td>
            </tr>
          ) : (
            kit.countries.map((country) => (
              <tr key={`${rowId}-${kit.kitPartNumber}-${country.countryId ?? "unassigned"}`} className="bg-white">
                <td className="w-10 border-b border-r border-[#EAECF0] px-3 py-3" />
                <td className="border-b border-r border-[#EAECF0] px-3 py-3 text-[12px] font-medium text-[#475467]">
                  {country.countryCode ? `${country.countryCode} - ${country.countryName}` : country.countryName}
                </td>
                <td className="border-b border-r border-[#EAECF0] px-3 py-3 text-[12px] text-[#475467]">{country.allocation.totalPossibleQty}</td>
                <td className="border-b border-r border-[#EAECF0] px-3 py-3 text-[12px] text-[#475467]">{country.allocation.ordersCreatedQty}</td>
                <td className="border-b border-r border-[#EAECF0] px-3 py-3 text-[12px] text-[#475467]">{country.allocation.allocatedQty}</td>
                <td className="border-b border-r border-[#EAECF0] px-3 py-3 text-[12px] text-[#475467]">{country.allocation.totalShipment}</td>
                <td className="border-b border-r border-[#EAECF0] px-3 py-3 text-[12px] text-[#475467]">
                  {country.partConsumed > 0 ? country.partConsumed : "—"}
                </td>
                <td className="border-b px-3 py-3 text-[12px] text-[#475467]">{country.balance}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 xl:grid-cols-3">
        <div className="rounded-[14px] bg-[#F5F7FA] px-5 py-4">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[15px] font-medium text-[#667085]">Parts Consumption</p>
              <div className="mt-4 flex items-center gap-6">
                <div className="relative pr-6">
                  <p className="text-[31px] font-semibold leading-none text-[#364153]">{formatPartsMetric(summary.partsAllocated, totalsLoading)}</p>
                  <p className="mt-1 text-[14px] text-[#667085]">Allocated</p>
                  <div className="absolute right-0 top-1 h-10 w-px bg-[#D9DEE7]" />
                </div>
                <div>
                  <p className="text-[31px] font-semibold leading-none text-[#364153]">
                    {totalsLoading ? "—" : summary.partsConsumed > 0 ? summary.partsConsumed : "—"}
                  </p>
                  <p className="mt-1 text-[14px] text-[#667085]">Consumed</p>
                </div>
              </div>
            </div>
            <SemiCircularGauge value={totalsLoading ? 0 : summary.partsConsumptionPct} color="#DC2626" />
          </div>
        </div>

        <div className="rounded-[14px] bg-[#F5F7FA] px-5 py-4">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[15px] font-medium text-[#667085]">Parts Shipment</p>
              <div className="mt-4 flex items-center gap-6">
                <div>
                  <p className="text-[31px] font-semibold leading-none text-[#364153]">{formatPartsMetric(summary.partsShipment, totalsLoading)}</p>
                  <p className="mt-1 text-[14px] text-[#667085]">Shipment</p>
                </div>
              </div>
            </div>
            <SemiCircularGauge value={totalsLoading ? 0 : summary.partsShipmentPct} color="#F97316" />
          </div>
        </div>

        <div className="rounded-[14px] bg-[#F5F7FA] px-5 py-4">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[15px] font-medium text-[#667085]">VIN Completion</p>
              <div className="mt-4 flex items-center gap-6">
                <div className="relative pr-6">
                  <p className="text-[31px] font-semibold leading-none text-[#364153]">{formatCompactMetric(summary.totalVins)}</p>
                  <p className="mt-1 text-[14px] text-[#667085]">Total</p>
                  <div className="absolute right-0 top-1 h-10 w-px bg-[#D9DEE7]" />
                </div>
                <div>
                  <p className="text-[31px] font-semibold leading-none text-[#364153]">{formatCompactMetric(summary.completedVins)}</p>
                  <p className="mt-1 text-[14px] text-[#667085]">Completed</p>
                </div>
              </div>
            </div>
            <SemiCircularGauge value={summary.vinPct} color="#16A34A" />
          </div>
        </div>
      </div>

      <section className="rounded-xl border border-[#E7E7E7] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAECF0] px-4 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-[14px] font-semibold text-[#344054]">Parts Overview List</h2>
            <p className="mt-1 text-[12px] text-[#667085]">
              Allocation quantities from the latest Azure D2S KPI file
              {d2sStatus?.lastSuccess?.blob_path
                ? ` (${formatD2sBlobLabel(d2sStatus.lastSuccess.blob_path) || d2sStatus.lastSuccess.blob_path})`
                : ""}
              {d2sStatus?.lastSuccess?.finished_at
                ? ` · last synced ${new Date(d2sStatus.lastSuccess.finished_at).toLocaleString()}`
                : ""}
              {d2sStatus?.lastSuccess?.rows_inserted != null
                ? ` · ${d2sStatus.lastSuccess.rows_inserted.toLocaleString()} rows`
                : ""}
            </p>
            {syncNotice ? <p className="mt-1 text-[12px] text-[#475467]">{syncNotice}</p> : null}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className={cn(
                "h-9 gap-2 rounded-[10px] border-[#D0D5DD] bg-white px-3 text-[13px] hover:bg-[#F9FAFB]",
                filtersOpen || hasAppliedPartsFilters ? "text-[#FF2D20]" : "text-[#344054]",
              )}
              onClick={() => setFiltersOpen((open) => !open)}
            >
              <Filter className="h-4 w-4" />
              Filters
              {hasAppliedPartsFilters ? (
                <span className="rounded-full bg-[#FF2D20] px-1.5 py-0.5 text-[10px] font-semibold text-white">On</span>
              ) : null}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-9 gap-2 rounded-[10px] border-[#D0D5DD] bg-white px-3 text-[13px] text-[#344054] hover:bg-[#F9FAFB]"
              onClick={handleFetchLatestD2s}
              disabled={syncing || loading || d2sStatus?.configured === false}
              title={
                d2sStatus?.configured === false
                  ? "Azure D2S blob is not configured on the server"
                  : "Download the latest FFP_KPI_Data file from Azure and refresh parts allocation"
              }
            >
              {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Fetch latest
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-9 w-9 rounded-[10px] border-[#D0D5DD] bg-white p-0 text-[#667085] hover:bg-[#F9FAFB]"
              onClick={handleDownloadPartsOverview}
              aria-label="Download Parts Overview List CSV"
            >
              <Download className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {filtersOpen ? (
          <div className="border-b border-[#EAECF0] px-4 py-3">
            <div className="rounded-[12px] border border-[#EAECF0] bg-white px-3 py-3">
              <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
                <div className="relative w-full lg:max-w-[260px]">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 z-[1] h-[14px] w-[14px] -translate-y-1/2 text-[#9CA3AF]" />
                  <Input
                    value={draftSearch}
                    onChange={(event) => setDraftSearch(event.target.value)}
                    placeholder="Search by CFT Number or Name..."
                    className="h-10 rounded-[8px] border border-[#E5E7EB] bg-[#F9FAFB] !pl-9 pr-3 text-[14px] leading-5 text-[#475467] shadow-none placeholder:font-medium placeholder:leading-5 placeholder:text-[#9CA3AF] focus:border-[#E5E7EB] focus:bg-white focus:ring-0"
                  />
                </div>

                <DropdownSelect
                  value={toDashboardFilterSelectValue(draftStatus)}
                  onValueChange={(value: string) => setDraftStatus(fromDashboardFilterSelectValue(value))}
                  placeholder="Status"
                  options={partsStatusOptions}
                  triggerClassName="!h-10 !min-w-[150px] !rounded-[10px] !border-[#D0D5DD] !px-3 !text-[13px] !font-medium !text-[#475467]"
                  contentClassName="!rounded-[14px] !border-[#EAECF0] !p-2"
                  itemClassName="!min-h-10 !rounded-[10px] !px-3 !text-[13px]"
                  searchable
                />

                <DropdownSelect
                  value={toDashboardFilterSelectValue(draftCampaignType)}
                  onValueChange={(value: string) => setDraftCampaignType(fromDashboardFilterSelectValue(value))}
                  placeholder="Field Fix Type"
                  options={partsCampaignTypeOptions}
                  triggerClassName="!h-10 !min-w-[170px] !rounded-[10px] !border-[#D0D5DD] !px-3 !text-[13px] !font-medium !text-[#475467]"
                  contentClassName="!rounded-[14px] !border-[#EAECF0] !p-2"
                  itemClassName="!min-h-10 !rounded-[10px] !px-3 !text-[13px]"
                  searchable
                />

                <DropdownSelect
                  value={toDashboardFilterSelectValue(draftRegion)}
                  onValueChange={(value: string) => setDraftRegion(fromDashboardFilterSelectValue(value))}
                  placeholder="Region"
                  options={partsRegionOptions}
                  triggerClassName="!h-10 !min-w-[150px] !rounded-[10px] !border-[#D0D5DD] !px-3 !text-[13px] !font-medium !text-[#475467]"
                  contentClassName="!rounded-[14px] !border-[#EAECF0] !p-2"
                  itemClassName="!min-h-10 !rounded-[10px] !px-3 !text-[13px]"
                  searchable
                />

                <DropdownSelect
                  value={toDashboardFilterSelectValue(draftYear)}
                  onValueChange={(value: string) => setDraftYear(fromDashboardFilterSelectValue(value))}
                  placeholder="Year"
                  options={partsYearOptions}
                  triggerClassName="!h-10 !min-w-[120px] !rounded-[10px] !border-[#D0D5DD] !px-3 !text-[13px] !font-medium !text-[#475467]"
                  contentClassName="!rounded-[14px] !border-[#EAECF0] !p-2"
                  itemClassName="!min-h-10 !rounded-[10px] !px-3 !text-[13px]"
                  searchable
                />

                <Popover open={isDatePopoverOpen} onOpenChange={setIsDatePopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className={cn(
                        "h-10 min-w-[200px] justify-start gap-2 rounded-[10px] border-[#D0D5DD] bg-white px-3 text-[13px] font-medium text-[#475467] hover:bg-[#F9FAFB]",
                        !draftDateRange.from && !draftDateRange.to && "text-[#667085]",
                      )}
                    >
                      <CalendarIcon className="h-4 w-4 shrink-0 text-[#667085]" />
                      {formatDateRangeLabel(draftDateRange) || "Release Date"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-auto rounded-[12px] border-[#EAECF0] p-0 shadow-[0_12px_28px_rgba(16,24,40,0.12)]">
                    <Calendar
                      mode="range"
                      selected={draftDateRange.from || draftDateRange.to ? { from: draftDateRange.from, to: draftDateRange.to } : undefined}
                      onSelect={(range) => setDraftDateRange({ from: range?.from, to: range?.to })}
                      numberOfMonths={2}
                    />
                  </PopoverContent>
                </Popover>

                <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={clearPartsFilters}
                    className="h-10 rounded-[10px] border-[#D0D5DD] px-4 text-[14px] font-medium text-[#667085] hover:bg-[#F9FAFB]"
                  >
                    Clear
                  </Button>
                  <Button
                    type="button"
                    onClick={handleApplyPartsFilters}
                    className={DASHBOARD_PRIMARY_ACTION_BUTTON_CLASS}
                  >
                    <Filter className="h-4 w-4 shrink-0 text-[#D80C0C]" />
                    Apply
                  </Button>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        <div className="overflow-x-auto rounded-b-xl">
          <table className="w-full min-w-[1180px] border-separate border-spacing-0">
            <thead>
              <tr className="bg-[#F5F6F8]">
                <th rowSpan={2} className="w-10 border-b border-r border-[#EAECF0] px-3 py-5 text-left text-[12px] font-medium text-[#667085]" />
                <th rowSpan={2} className="min-w-[120px] border-b border-r border-[#EAECF0] px-3 py-5 text-left text-[12px] font-medium text-[#667085]">CFT Number</th>
                <th rowSpan={2} className="min-w-[180px] border-b border-r border-[#EAECF0] px-3 py-5 text-left text-[12px] font-medium text-[#667085]">Name</th>
                <th rowSpan={2} className="min-w-[120px] border-b border-r border-[#EAECF0] px-3 py-5 text-left text-[12px] font-medium text-[#667085]">Release Date</th>
                <th rowSpan={2} className="min-w-[110px] border-b border-r border-[#EAECF0] px-3 py-5 text-left text-[12px] font-medium text-[#667085]">Elapsed Months</th>
                <th colSpan={4} className="border-b border-r border-[#EAECF0] px-4 py-2 text-center text-[12px] font-medium text-[#667085]">Parts Allocated</th>
                <th rowSpan={2} className="min-w-[110px] border-b px-3 py-5 text-left text-[12px] font-medium text-[#667085]">Parts Consumed</th>
              </tr>
              <tr className="bg-[#F5F6F8]">
                {["Total Possible Qty", "Orders Created Qty", "Allocated Qty", "Total Shipment"].map((label, index) => (
                  <th
                    key={label}
                    className={cn(
                      "border-b border-r border-[#EAECF0] px-3 py-3 text-left text-[12px] font-medium text-[#667085]",
                      index === 3 && "border-r border-[#EAECF0]",
                    )}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {!loading && error && (
                <tr className="bg-white">
                  <td colSpan={10} className="border-b border-[#EAECF0] px-3 py-6 text-center text-[12px] text-[#B42318]">
                    {error}
                  </td>
                </tr>
              )}
              {!loading && !error && rows.length === 0 && (
                <tr className="bg-white">
                  <td colSpan={10} className="border-b border-[#EAECF0] px-3 py-6 text-center text-[12px] text-[#98A2B3]">
                    No parts data available.
                  </td>
                </tr>
              )}
              {!loading && !error && rows.map((row) => {
                const rowKey = row.fieldFixId || `${row.cftNumber}-${row.name}`;
                const isExpanded = expandedId === rowKey;
                const parentRowBgClass = isExpanded ? "bg-[#FFF3F3]" : "bg-white";
                const parentCells = buildPartsCell(row.allocation, row.partConsumed);

                return (
                  <Fragment key={rowKey}>
                    <tr className={parentRowBgClass}>
                      <td className={cn("w-10 border-b border-r border-[#EAECF0] px-3 py-4", parentRowBgClass)}>
                        <button
                          type="button"
                          className="flex h-5 w-5 items-center justify-center rounded-full text-[#667085]"
                          onClick={() => {
                            setExpandedId(isExpanded ? "" : rowKey);
                            if (isExpanded) setExpandedKit(null);
                          }}
                          aria-label={isExpanded ? "Collapse row" : "Expand row"}
                        >
                          <ChevronRight className={cn("h-4 w-4 shrink-0 stroke-[2.2] text-[#667085] transition-transform", isExpanded && "rotate-90")} />
                        </button>
                      </td>
                      <td className={cn("border-b border-r border-[#EAECF0] px-3 py-4 text-[12px] font-medium text-[#475467]", parentRowBgClass)}>{row.cftNumber || "—"}</td>
                      <td className={cn("border-b border-r border-[#EAECF0] px-3 py-4 text-[12px] font-medium text-[#475467]", parentRowBgClass)}>{row.name}</td>
                      <td className={cn("border-b border-r border-[#EAECF0] px-3 py-4 text-[12px] font-medium text-[#475467]", parentRowBgClass)}>{row.releaseDate || "—"}</td>
                      <td className={cn("border-b border-r border-[#EAECF0] px-3 py-4 text-[12px] font-medium text-[#475467]", parentRowBgClass)}>{row.elapsedMonths || "—"}</td>
                      {renderQuantityCells(parentCells, parentRowBgClass)}
                    </tr>

                    {isExpanded && (
                      <tr className="bg-white">
                        <td colSpan={10} className="border-b border-[#EAECF0] bg-white px-5 py-3">
                          <div className="overflow-hidden rounded-[10px] border border-[#EAECF0] bg-white">
                            <table className="w-full border-separate border-spacing-0">
                              <thead>
                                <tr className="bg-[#F5F6F8]">
                                  <th rowSpan={2} className="w-10 border-b border-r border-[#EAECF0] bg-[#F5F6F8] px-3 py-4 text-left text-[12px] font-medium text-[#667085]" />
                                  <th rowSpan={2} className="min-w-[140px] border-b border-r border-[#EAECF0] bg-[#F5F6F8] px-3 py-4 text-left text-[12px] font-medium text-[#667085]">Kit Part No.</th>
                                  <th rowSpan={2} className="min-w-[110px] border-b border-r border-[#EAECF0] bg-[#F5F6F8] px-3 py-4 text-left text-[12px] font-medium text-[#667085]">Balance</th>
                                  <th colSpan={4} className="border-b border-r border-[#EAECF0] bg-[#F5F6F8] px-4 py-2 text-center text-[12px] font-medium text-[#667085]">Parts Allocated</th>
                                  <th rowSpan={2} className="min-w-[110px] border-b bg-[#F5F6F8] px-3 py-4 text-left text-[12px] font-medium text-[#667085]">Parts Consumed</th>
                                </tr>
                                <tr className="bg-[#F5F6F8]">
                                  {["Total Possible Qty", "Orders Created Qty", "Allocated Qty", "Total Shipment"].map((label) => (
                                    <th key={`${rowKey}-${label}`} className="border-b border-r border-[#EAECF0] bg-[#F5F6F8] px-3 py-3 text-left text-[12px] font-medium text-[#667085]">
                                      {label}
                                    </th>
                                  ))}
                                </tr>
                              </thead>

                              <tbody>
                                {row.kits.length === 0 ? (
                                  <tr className="bg-white">
                                    <td colSpan={8} className="border-b border-[#EAECF0] px-3 py-6 text-center text-[12px] font-normal text-[#98A2B3]">
                                      {partsOverviewEmptyMessage(row)}
                                    </td>
                                  </tr>
                                ) : (
                                  row.kits.map((kit) => {
                                    const kitOpen = expandedKit?.rowId === rowKey && expandedKit?.kit === kit.kitPartNumber;
                                    const kitCells = buildPartsCell(kit.allocation, kit.partConsumed);
                                    return (
                                      <Fragment key={`${rowKey}-${kit.kitPartNumber}`}>
                                        <tr className="bg-white">
                                          <td className="w-10 border-b border-r border-[#EAECF0] px-3 py-3">
                                            <button
                                              type="button"
                                              className="flex h-5 w-5 items-center justify-center rounded-full text-[#667085]"
                                              onClick={() =>
                                                setExpandedKit(kitOpen ? null : { rowId: rowKey, kit: kit.kitPartNumber })
                                              }
                                              aria-label={kitOpen ? "Collapse kit" : "Expand kit"}
                                            >
                                              <ChevronRight className={cn("h-4 w-4 shrink-0 stroke-[2.2] text-[#667085] transition-transform", kitOpen && "rotate-90")} />
                                            </button>
                                          </td>
                                          <td className="border-b border-r border-[#EAECF0] px-3 py-3 text-[12px] font-medium text-[#475467]">{kit.kitPartNumber}</td>
                                          <td className="border-b border-r border-[#EAECF0] px-3 py-3 text-[12px] font-medium text-[#475467]">{kit.balance}</td>
                                          {renderQuantityCells({ ...EMPTY_PARTS_CELL, ...kitCells }, "bg-white", true)}
                                        </tr>
                                        {kitOpen && (
                                          <tr className="bg-white">
                                            <td colSpan={8} className="border-b border-[#EAECF0] bg-white px-3 py-3">
                                              {renderKitCountriesTable(kit, rowKey)}
                                            </td>
                                          </tr>
                                        )}
                                      </Fragment>
                                    );
                                  })
                                )}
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

        <div className="flex flex-col gap-3 border-t border-[#EAECF0] px-4 py-3 text-[12px] text-[#667085] sm:flex-row sm:items-center sm:justify-between">
          <span>
            {paging
              ? "Please wait..."
              : `Showing ${total === 0 ? 0 : (currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, total)} of ${total}`}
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
              disabled={loading || paging || currentPage <= 1}
              onClick={() => setPage(Math.max(1, currentPage - 1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8 rounded-[8px] border-[#D0D5DD] bg-white text-[#667085]"
              disabled={loading || paging || currentPage >= totalPages}
              onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

type PreparationPeriod = "monthly";

function PreparationPanelHeader({
  title,
  period,
  onPeriodChange,
  onDownload,
}: {
  title: string;
  period: PreparationPeriod;
  onPeriodChange: (period: PreparationPeriod) => void;
  onDownload: () => void;
}) {
  return (
    <div className="mb-4 flex items-center justify-between">
      <h3 className="text-[14px] font-semibold text-[#344054]">{title}</h3>
      <div className="flex items-center gap-2">
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-[#EAECF0] bg-white px-2.5 text-[12px] font-medium text-[#667085] hover:bg-[#F9FAFB]"
            >
              {period === "monthly" ? "Monthly" : "Monthly"}
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-[140px] rounded-[12px] border border-[#EAECF0] p-1" align="end">
            <button
              type="button"
              className={cn(
                "flex w-full items-center justify-between rounded-[10px] px-3 py-2 text-[12px] font-medium text-[#344054] hover:bg-[#F2F4F7]",
                period === "monthly" ? "bg-[#F2F4F7]" : ""
              )}
              onClick={() => onPeriodChange("monthly")}
            >
              Monthly
              {period === "monthly" ? <span className="text-[12px] text-[#667085]">✓</span> : null}
            </button>
          </PopoverContent>
        </Popover>
        <Button
          type="button"
          variant="outline"
          className="h-8 w-8 rounded-[8px] border-[#D0D5DD] bg-white p-0 text-[#667085] hover:bg-[#F9FAFB]"
          onClick={onDownload}
        >
          <Download className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

function PreparationSummaryCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: string | number;
  accent?: string;
}) {
  return (
    <div className="rounded-[8px] border border-[#F2F4F7] bg-white px-3 py-2.5">
      <p className="text-[10px] font-medium leading-4 text-[#98A2B3]">{label}</p>
      <p className="mt-1 text-[20px] font-semibold leading-none" style={{ color: accent ?? "#364153" }}>
        {value}
      </p>
    </div>
  );
}

function AdminPreparationStatus() {
  const [data, setData] = useState<PreparationStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeMonthKey, setActiveMonthKey] = useState<string | null>(null);
  const [period, setPeriod] = useState<PreparationPeriod>("monthly");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api.dashboard
      .getPreparationStatus({ months: 12 })
      .then((resp) => {
        if (cancelled) return;
        setData(resp);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load Preparation Status");
        setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const monthsData: PreparationStatusMonth[] = data?.months ?? [];
  const summary = data?.summary;
  const targetLeadTime = summary?.targetLeadTimeDays ?? 90;
  const completedTotal = summary?.completed ?? 0;
  const pendingTotal = summary?.pending ?? 0;
  const newTopicsTotal = summary?.newTopics ?? 0;
  const totalFieldFix = summary?.totalFieldFix ?? completedTotal + pendingTotal;
  const avgLeadTime = summary?.avgLeadTimeDays ?? 0;
  const belowTarget = summary?.belowTargetCount ?? 0;
  const aboveTarget = summary?.aboveTargetCount ?? 0;

  const maxBarValue = useMemo(
    () => Math.max(...monthsData.map((item) => item.completed + item.pending + item.newTopics), 1),
    [monthsData],
  );
  const maxLeadTime = useMemo(() => {
    if (!monthsData.length) return 180;
    const dataMax = Math.max(...monthsData.map((item) => item.leadTimeDays), targetLeadTime);
    return Math.max(180, Math.ceil((dataMax + 20) / 30) * 30);
  }, [monthsData, targetLeadTime]);
  const leadChartTicks = useMemo(() => {
    const step = maxLeadTime / 4;
    return Array.from({ length: 5 }, (_, index) => Math.round(index * step));
  }, [maxLeadTime]);
  const leadChartLayout = {
    left: 10,
    right: 4,
    top: 8,
    bottom: 20,
  };
  const leadPlotWidth = 100 - leadChartLayout.left - leadChartLayout.right;
  const leadPlotHeight = 100 - leadChartLayout.top - leadChartLayout.bottom;
  const leadPointCoords = monthsData.map((item, index) => {
    const x = leadChartLayout.left + ((index + 0.5) / Math.max(1, monthsData.length)) * leadPlotWidth;
    const y = leadChartLayout.top + (1 - (item.leadTimeDays || 0) / maxLeadTime) * leadPlotHeight;
    return { ...item, x, y };
  });
  const activeLeadPoint = useMemo(() => {
    const fallbackKey = monthsData.length ? monthsData[monthsData.length - 1]?.monthKey : null;
    const key = activeMonthKey ?? fallbackKey;
    if (!key) return null;
    const pt = leadPointCoords.find((p) => p.monthKey === key && p.leadTimeDays > 0) ?? null;
    return pt;
  }, [leadPointCoords, activeMonthKey, monthsData]);
  const visibleLeadPoints = leadPointCoords.filter((point) => point.leadTimeDays > 0);
  const linePoints = visibleLeadPoints.map((point) => `${point.x},${point.y}`).join(" ");
  // A single non-zero data-point degenerates the SVG polyline (no segment is
  // drawn). Fall back to a short horizontal stub centered on that point so the
  // "Lead Time" series is still visible to the user.
  const soloLeadPoint = visibleLeadPoints.length === 1 ? visibleLeadPoints[0] : null;
  const targetLineY = leadChartLayout.top + (1 - targetLeadTime / maxLeadTime) * leadPlotHeight;

  const activeMonth = useMemo(() => {
    if (!monthsData.length) return null;
    if (activeMonthKey) return monthsData.find((m) => m.monthKey === activeMonthKey) ?? monthsData[monthsData.length - 1];
    return monthsData[monthsData.length - 1];
  }, [monthsData, activeMonthKey]);

  const preparationCsv = useMemo(() => {
    const rows = monthsData.map((m) => ({
      monthKey: m.monthKey,
      monthLabel: m.monthLabel,
      completed: m.completed,
      pending: m.pending,
      newTopics: m.newTopics,
      leadTimeDays: m.leadTimeDays,
    }));
    const header = ["monthKey", "monthLabel", "completed", "pending", "newTopics", "leadTimeDays"];
    const lines = [header.join(",")];
    for (const r of rows) {
      lines.push([r.monthKey, r.monthLabel, r.completed, r.pending, r.newTopics, r.leadTimeDays].join(","));
    }
    return lines.join("\n");
  }, [monthsData]);

  if (loading) return null;

  if (error) {
    return (
      <div className="rounded-[14px] border border-[#FEE4E2] bg-[#FEF3F2] p-6 text-[12px] text-[#B42318]">
        {error}
      </div>
    );
  }

  if (!monthsData.length) {
    return (
      <div className="rounded-[14px] border border-[#EAECF0] bg-[#F9FAFB] p-6 text-[12px] text-[#667085]">
        No preparation status data available yet.
      </div>
    );
  }

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <section className="rounded-[14px] border border-[#EAECF0] bg-[#F9FAFB] p-4 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
        <PreparationPanelHeader
          title="Completed Field Fixes Overview"
          period={period}
          onPeriodChange={setPeriod}
          onDownload={() => {
            const d = new Date();
            downloadCsv(`preparation-status-overview_${d.toISOString().slice(0, 10)}.csv`, preparationCsv);
          }}
        />

        <div className="mb-4 grid gap-2 sm:grid-cols-4">
          <PreparationSummaryCard label="Total Field Fix" value={totalFieldFix} />
          <PreparationSummaryCard label="Completed" value={completedTotal} accent="#22C55E" />
          <PreparationSummaryCard label="Pending" value={pendingTotal} />
          <PreparationSummaryCard label="New Topics" value={newTopicsTotal} accent="#F59E0B" />
        </div>

        <div className="rounded-[10px] bg-white px-4 py-4">
          {activeMonth ? (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#EAECF0] bg-[#F9FAFB] px-3 py-2 text-[10px] text-[#475467]">
              <span className="font-medium text-[#344054]">{activeMonth.monthLabel}</span>
              <span className="flex flex-wrap items-center gap-3">
                <span><span className="font-medium text-[#16A34A]">Completed</span>: {activeMonth.completed}</span>
                <span><span className="font-medium text-[#B45309]">Pending</span>: {activeMonth.pending}</span>
                <span><span className="font-medium text-[#6D28D9]">New topics</span>: {activeMonth.newTopics}</span>
              </span>
            </div>
          ) : null}
          <div
            className="grid h-[240px] gap-3"
            style={{ gridTemplateColumns: `repeat(${Math.max(1, monthsData.length)}, minmax(0, 1fr))` }}
          >
            {monthsData.map((item) => {
              const completedHeight = Math.max(item.completed > 0 ? 10 : 0, (item.completed / maxBarValue) * 150);
              const pendingHeight = Math.max(item.pending > 0 ? 8 : 0, (item.pending / maxBarValue) * 150);
              const topicOffset = Math.max(18, ((item.completed + item.pending + item.newTopics) / maxBarValue) * 150);
              const isActive = (activeMonthKey ?? activeMonth?.monthKey) === item.monthKey;

              return (
                <div
                  key={item.monthKey}
                  className={cn(
                    "flex flex-col items-center justify-end gap-2 rounded-[10px] px-1 py-1 outline-none transition-colors",
                    isActive ? "bg-[#F9FAFB]" : "hover:bg-[#F9FAFB]"
                  )}
                  role="button"
                  tabIndex={0}
                  onMouseEnter={() => setActiveMonthKey(item.monthKey)}
                  onFocus={() => setActiveMonthKey(item.monthKey)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") setActiveMonthKey(item.monthKey);
                  }}
                >
                  <div className="relative flex h-[190px] items-end">
                    <div className="flex items-end">
                      <div className="w-3 rounded-t-[3px] bg-[#86EFAC]" style={{ height: `${completedHeight}px` }} />
                      <div className="w-3 rounded-t-[3px] bg-[#F7D78A]" style={{ height: `${pendingHeight}px` }} />
                    </div>
                    {isActive ? (
                      <div className="absolute -inset-x-2 bottom-0 top-0 rounded-[10px] ring-2 ring-[#D1E9FF]" />
                    ) : null}
                    {item.completed > 0 ? (
                      <span
                        className="absolute left-[2px] -translate-x-full text-[9px] font-medium text-[#16A34A]"
                        style={{ bottom: `${completedHeight + 6}px` }}
                      >
                        {item.completed}
                      </span>
                    ) : null}
                    {item.pending > 0 ? (
                      <span
                        className="absolute right-[2px] translate-x-full text-[9px] font-medium text-[#B45309]"
                        style={{ bottom: `${pendingHeight + 6}px` }}
                      >
                        {item.pending}
                      </span>
                    ) : null}
                    {item.newTopics > 0 ? (
                      <>
                        <div
                          className="absolute left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 bg-[#B8AEFF]"
                          style={{ bottom: `${topicOffset}px` }}
                        />
                        <span className="absolute left-1/2 -translate-x-1/2 text-[9px] font-medium text-[#667085]" style={{ bottom: `${topicOffset + 12}px` }}>
                          {item.newTopics}
                        </span>
                      </>
                    ) : null}
                  </div>
                  <span className="text-[10px] font-medium text-[#667085]">{item.monthLabel}</span>
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-4 text-[10px] text-[#667085]">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#86EFAC]" />Completed FF</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#F7D78A]" />Pending FF</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rotate-45 bg-[#B8AEFF]" />New Topics</span>
          </div>
        </div>
      </section>

      <section className="rounded-[14px] border border-[#EAECF0] bg-[#F9FAFB] p-4 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
        <PreparationPanelHeader
          title="Lead Time Status"
          period={period}
          onPeriodChange={setPeriod}
          onDownload={() => {
            const d = new Date();
            downloadCsv(`preparation-status-lead-time_${d.toISOString().slice(0, 10)}.csv`, preparationCsv);
          }}
        />

        <div className="mb-4 grid gap-2 sm:grid-cols-3">
          <PreparationSummaryCard label="Avg Lead Time" value={`${avgLeadTime} Days`} />
          <PreparationSummaryCard label="Below Target" value={belowTarget} accent="#22C55E" />
          <PreparationSummaryCard label="Above Target" value={aboveTarget} accent="#EF4444" />
        </div>

        <div className="rounded-[10px] bg-white px-4 py-4">
          {activeMonth ? (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#EAECF0] bg-[#F9FAFB] px-3 py-2 text-[10px] text-[#475467]">
              <span className="font-medium text-[#344054]">{activeMonth.monthLabel}</span>
              <span>
                <span className="font-medium text-[#2563EB]">Lead time</span>:{" "}
                {activeMonth.leadTimeDays > 0 ? `${activeMonth.leadTimeDays} days` : "—"}
              </span>
            </div>
          ) : null}
          <div className="relative h-[240px]">
            {activeLeadPoint ? (
              <div
                className="pointer-events-none absolute z-[2]"
                style={{
                  left: `calc(${activeLeadPoint.x}% )`,
                  top: `calc(${activeLeadPoint.y}% )`,
                  transform: "translate(-50%, -110%)",
                }}
              >
                <div className="relative rounded-[10px] border border-[#D1E9FF] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1D4ED8] shadow-[0_8px_20px_rgba(16,24,40,0.12)]">
                  {activeLeadPoint.leadTimeDays} days
                  <div className="absolute left-1/2 top-full h-2 w-2 -translate-x-1/2 -translate-y-1 rotate-45 border-b border-r border-[#D1E9FF] bg-white" />
                </div>
              </div>
            ) : null}
            {leadChartTicks.map((tick) => (
              <div
                key={tick}
                className="absolute border-t border-dashed border-[#EAECF0]"
                style={{
                  left: `${leadChartLayout.left}%`,
                  right: `${leadChartLayout.right}%`,
                  top: `${leadChartLayout.top + (1 - tick / maxLeadTime) * leadPlotHeight}%`,
                }}
              >
                <span className="absolute -left-2 -translate-x-full -translate-y-1/2 text-[10px] text-[#98A2B3]">{tick}</span>
              </div>
            ))}

            <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
              {soloLeadPoint ? (
                <line
                  x1={Math.max(leadChartLayout.left, soloLeadPoint.x - 3)}
                  x2={Math.min(100 - leadChartLayout.right, soloLeadPoint.x + 3)}
                  y1={soloLeadPoint.y}
                  y2={soloLeadPoint.y}
                  stroke="#3B82F6"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              ) : (
                <polyline
                  fill="none"
                  stroke="#3B82F6"
                  strokeWidth="1.6"
                  points={linePoints}
                  vectorEffect="non-scaling-stroke"
                />
              )}
              <line
                x1={leadChartLayout.left}
                x2={100 - leadChartLayout.right}
                y1={targetLineY}
                y2={targetLineY}
                stroke="#F97316"
                strokeWidth="1.2"
                strokeDasharray="3 2"
                vectorEffect="non-scaling-stroke"
              />
              {leadPointCoords
                .filter((item) => item.leadTimeDays > 0)
                .map((item) => {
                  const isActive = (activeMonthKey ?? activeMonth?.monthKey) === item.monthKey;
                  const pointColor =
                    item.leadTimeDays < 80
                      ? "#22C55E"
                      : item.leadTimeDays <= targetLeadTime
                      ? "#F59E0B"
                      : "#EF4444";

                  return (
                    <g
                      key={`${item.monthKey}-point`}
                      onMouseEnter={() => setActiveMonthKey(item.monthKey)}
                      onFocus={() => setActiveMonthKey(item.monthKey)}
                      tabIndex={0}
                      role="button"
                    >
                      {isActive ? (
                        <circle
                          cx={item.x}
                          cy={item.y}
                          r="2.4"
                          fill="#D1E9FF"
                          stroke="#60A5FA"
                          strokeWidth="0.6"
                          vectorEffect="non-scaling-stroke"
                        />
                      ) : null}
                      <circle
                        cx={item.x}
                        cy={item.y}
                        r={isActive ? "2.4" : soloLeadPoint ? "2.2" : "1.55"}
                        fill={pointColor}
                        stroke="#FFFFFF"
                        strokeWidth="0.6"
                        vectorEffect="non-scaling-stroke"
                      />
                      {isActive ? (
                        null
                      ) : null}
                    </g>
                  );
                })}
            </svg>

            <div
              className="absolute text-[10px] font-medium text-[#F97316]"
              style={{
                right: "18px",
                top: `calc(${targetLineY}% - 10px)`,
              }}
            >
              Target: {targetLeadTime} days
            </div>

            <div
              className="absolute grid pt-3"
              style={{
                left: `${leadChartLayout.left}%`,
                right: `${leadChartLayout.right}%`,
                bottom: 0,
                gridTemplateColumns: `repeat(${Math.max(1, monthsData.length)}, minmax(0, 1fr))`,
              }}
            >
              {monthsData.map((item) => (
                <div key={`${item.monthKey}-label`} className="text-center text-[10px] font-medium text-[#667085]">
                  {item.monthLabel}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-[10px] text-[#667085]">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#3B82F6]" />Lead Time</span>
            <span className="flex items-center gap-1.5"><span className="h-[2px] w-4 bg-[#F97316]" style={{ backgroundImage: "repeating-linear-gradient(to right, #F97316 0 4px, transparent 4px 6px)" }} />Target days</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#22C55E]" />Below Target</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />Near Target</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#EF4444]" />Above Target</span>
          </div>
        </div>
      </section>
    </div>
  );
}

function formatBudgetTableDate(value?: string) {
  if (!value) return "29/08/2025";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "29/08/2025";
  return date.toLocaleDateString("en-GB");
}

function fmtPct(v: number) {
  if (!Number.isFinite(v) || v <= 0) return "0%";
  return `${Math.round(v * 100)}%`;
}

function fmtMoney(v: number) {
  if (!Number.isFinite(v)) return "0";
  if (Math.abs(v) >= 1000) return v.toLocaleString();
  return String(Math.round(v));
}

function AdminBudgetOverviewList({ roRegionId }: { roRegionId?: string | null }) {
  const pageSize = 10;
  const {
    rows,
    total,
    currentPage,
    totalPages,
    loading,
    paging,
    error,
    setPage,
    exportAllRows,
  } = useBudgetOverviewPagedQuery({ roRegionId, pageSize });

  const [expandedId, setExpandedId] = useState("");

  useEffect(() => {
    setExpandedId("");
  }, [currentPage, roRegionId]);

  const buildBudgetOverviewCsvRows = (exportRows: BudgetOverviewRowApi[]) => {
    const headers = [
      "Level",
      "CFT Number",
      "Name",
      "Country Code",
      "Country Name",
      "Release Date",
      "Elapsed Months",
      "Allocated Part",
      "Allocated Labor",
      "Allocated Non-OE",
      "Allocated Service",
      "Allocated Total",
      "Expense Part",
      "Expense Labor",
      "Expense Non-OE",
      "Expense Service",
      "Expense Total",
      "Balance Part",
      "Balance Labor",
      "Balance Non-OE",
      "Balance Service",
      "Balance Total",
      "Affected VINs",
      "Completed VINs",
      "% Completion",
      "% in last 3M",
      "% in last 2M",
      "% in last 1M",
    ];
    const cellsTriple = (a: BudgetCellSetApi, e: BudgetCellSetApi, b: BudgetCellSetApi) => [
      a.part, a.labor, a.nonOe, a.services, a.total,
      e.part, e.labor, e.nonOe, e.services, e.total,
      b.part, b.labor, b.nonOe, b.services, b.total,
    ];
    const csvRows: Array<Array<unknown>> = [];
    for (const row of exportRows) {
      csvRows.push([
        "CFT",
        row.cftNumber ?? "",
        row.name ?? "",
        "",
        "",
        row.releaseDate ?? "",
        row.elapsedMonths ?? "",
        ...cellsTriple(row.allocated, row.expense, row.balance),
        row.affectedVins ?? 0,
        row.completedVins ?? 0,
        row.pctCompletion ?? 0,
        row.pctLast90 ?? 0,
        row.pctLast60 ?? 0,
        row.pctLast30 ?? 0,
      ]);
      for (const country of row.countries ?? []) {
        csvRows.push([
          "Country",
          row.cftNumber ?? "",
          row.name ?? "",
          country.countryCode ?? "",
          country.countryName ?? "",
          country.releaseDate ?? "",
          country.elapsedMonths ?? "",
          ...cellsTriple(country.allocated, country.expense, country.balance),
          "",
          "",
          "",
          "",
          "",
          "",
        ]);
      }
    }
    return csvFromRows(headers, csvRows);
  };

  const handleDownloadBudgetOverview = () => {
    void exportAllRows()
      .then((exportRows) => {
        downloadCsv(`budget-overview-list_${todayCsvSuffix()}.csv`, buildBudgetOverviewCsvRows(exportRows));
      })
      .catch(() => {
        downloadCsv(`budget-overview-list_${todayCsvSuffix()}.csv`, buildBudgetOverviewCsvRows(rows));
      });
  };

  const renderBudgetCells = (cells: BudgetCellSetApi, compact = false, backgroundClass = "bg-white") => {
    const cellClass = compact
      ? `border-l border-[#EAECF0] px-3 py-3 text-[12px] font-normal text-[#475467] ${backgroundClass}`
      : `border-l border-[#EAECF0] px-3 py-4 text-[12px] font-normal text-[#475467] ${backgroundClass}`;

    return (
      <>
        <td className={cellClass}>{fmtMoney(cells.part)}</td>
        <td className={`border-l border-[#EAECF0] px-3 py-3 text-[12px] font-normal text-[#475467] ${backgroundClass}`}>{fmtMoney(cells.labor)}</td>
        <td className={`border-l border-[#EAECF0] px-3 py-3 text-[12px] font-normal text-[#475467] ${backgroundClass}`}>{fmtMoney(cells.nonOe)}</td>
        <td className={`border-l border-[#EAECF0] px-3 py-3 text-[12px] font-normal text-[#475467] ${backgroundClass}`}>{fmtMoney(cells.services)}</td>
        <td className={`border-l border-[#EAECF0] px-3 py-3 text-[12px] font-normal text-[#475467] ${backgroundClass}`}>{fmtMoney(cells.total)}</td>
      </>
    );
  };

  return (
    <section className="rounded-xl border border-[#E7E7E7] bg-white px-4 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-[14px] font-semibold text-[#344054]">Budget Overview List</h2>
        <Button
          type="button"
          variant="outline"
          className="h-9 w-9 rounded-[10px] border-[#D0D5DD] bg-white p-0 text-[#667085] hover:bg-[#F9FAFB]"
          onClick={handleDownloadBudgetOverview}
          aria-label="Download Budget Overview List CSV"
        >
          <Download className="h-4 w-4" />
        </Button>
      </div>

      <div className="relative overflow-x-auto rounded-[12px] border border-[#EAECF0]">
        {(loading || paging) ? (
          <div
            className="absolute inset-0 z-10 flex items-center justify-center rounded-[12px] bg-white/75 backdrop-blur-[1px]"
            aria-live="polite"
            aria-busy="true"
          >
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white/95 px-5 py-4 shadow-xl">
              <Loader2 className="h-5 w-5 animate-spin text-[#D80C0C]" />
              <span className="text-sm font-medium text-slate-700">Please wait...</span>
            </div>
          </div>
        ) : null}
        <table
          className={cn(
            "w-full min-w-[1620px] border-separate border-spacing-0",
            (loading || paging) && rows.length > 0 && "pointer-events-none opacity-40",
          )}
        >
          <thead>
            <tr className="bg-[#F9FAFB]">
              <th rowSpan={2} className="w-10 border-b border-r border-[#EAECF0] px-3 py-5 text-left text-[12px] font-medium text-[#667085]" />
              <th rowSpan={2} className="min-w-[120px] border-b border-r border-[#EAECF0] px-4 py-5 text-left text-[12px] font-medium text-[#667085]">
                CFT Number
              </th>
              <th rowSpan={2} className="min-w-[180px] border-b border-r border-[#EAECF0] px-4 py-5 text-left text-[12px] font-medium text-[#667085]">
                Name
              </th>
              <th rowSpan={2} className="min-w-[110px] border-b border-r border-[#EAECF0] px-3 py-5 text-left text-[12px] font-medium text-[#667085]">
                Release Date
              </th>
              <th rowSpan={2} className="min-w-[100px] border-b border-r border-[#EAECF0] px-3 py-5 text-left text-[12px] font-medium text-[#667085]">
                Elapsed Months
              </th>
              <th colSpan={5} className="border-b border-r border-[#EAECF0] px-4 py-2 text-center text-[12px] font-medium text-[#667085]">
                Budget Allocated
              </th>
              <th colSpan={5} className="border-b border-r border-[#EAECF0] px-4 py-2 text-center text-[12px] font-medium text-[#667085]">
                Expense
              </th>
              <th colSpan={5} className="border-b border-r border-[#EAECF0] px-4 py-2 text-center text-[12px] font-medium text-[#667085]">
                Balance
              </th>
              <th rowSpan={2} className="min-w-[100px] border-b border-r border-[#EAECF0] px-3 py-5 text-left text-[12px] font-medium text-[#667085]">
                Affected VINs
              </th>
              <th rowSpan={2} className="min-w-[100px] border-b border-r border-[#EAECF0] px-3 py-5 text-left text-[12px] font-medium text-[#667085]">
                Completed VINs
              </th>
              <th rowSpan={2} className="min-w-[100px] border-b border-r border-[#EAECF0] px-3 py-5 text-left text-[12px] font-medium text-[#667085]">
                % Completion
              </th>
              <th rowSpan={2} className="min-w-[110px] border-b border-r border-[#EAECF0] px-3 py-5 text-left text-[12px] font-medium text-[#667085]">
                % in last 3M
              </th>
              <th rowSpan={2} className="min-w-[110px] border-b border-r border-[#EAECF0] px-3 py-5 text-left text-[12px] font-medium text-[#667085]">
                % in last 2M
              </th>
              <th rowSpan={2} className="min-w-[110px] border-b px-3 py-5 text-left text-[12px] font-medium text-[#667085]">
                % in last 1M
              </th>
            </tr>
            <tr className="bg-[#F9FAFB]">
              {(["Part", "Labor", "Non-OE", "Service", "Total"] as const).flatMap((_, groupIdx) =>
                ["Part", "Labor", "Non-OE", "Service", "Total"].map((label, idx) => (
                  <th
                    key={`bud-h2-${groupIdx}-${idx}-${label}`}
                    className="border-b border-r border-[#EAECF0] px-3 py-3 text-left text-[12px] font-medium text-[#667085]"
                  >
                    {label}
                  </th>
                ))
              )}
            </tr>
          </thead>

          <tbody>
            {loading && rows.length === 0 && !paging ? (
              <tr className="bg-white">
                <td colSpan={26} className="border-b border-[#EAECF0] px-3 py-10 text-center text-[12px] text-[#98A2B3]">
                  Loading budget overview…
                </td>
              </tr>
            ) : null}
            {!loading && error ? (
              <tr className="bg-white">
                <td colSpan={26} className="border-b border-[#EAECF0] px-3 py-6 text-center text-[12px] text-[#B42318]">
                  {error}
                </td>
              </tr>
            ) : null}
            {!loading && !error && rows.length === 0 ? (
              <tr className="bg-white">
                <td colSpan={26} className="border-b border-[#EAECF0] px-3 py-6 text-center text-[12px] text-[#98A2B3]">
                  No budget data available.
                </td>
              </tr>
            ) : null}
            {!loading && !error
              ? rows.map((row) => {
              const rowKey = row.fieldFixId || `${row.cftNumber}-${row.name}`;
              const isExpanded = expandedId === rowKey;
              const parentRowBgClass = isExpanded ? "bg-[#FFF3F3]" : "bg-white";

              return (
                <Fragment key={rowKey}>
                  <tr className={parentRowBgClass}>
                    <td className={cn("w-10 border-b border-r border-[#EAECF0] px-3 py-4", parentRowBgClass)}>
                      <button
                        type="button"
                        className="flex h-5 w-5 items-center justify-center rounded-full text-[#667085]"
                        onClick={() => setExpandedId(isExpanded ? "" : rowKey)}
                        aria-label={isExpanded ? "Collapse row" : "Expand row"}
                      >
                        <ChevronRight className={cn("h-4 w-4 shrink-0 stroke-[2.2] text-[#667085] transition-transform", isExpanded && "rotate-90")} />
                      </button>
                    </td>
                    <td className={cn("border-b border-r border-[#EAECF0] px-3 py-4 text-[12px] font-medium text-[#475467]", parentRowBgClass)}>{row.cftNumber || "—"}</td>
                    <td className={cn("border-b border-r border-[#EAECF0] px-3 py-4 text-[12px] font-medium text-[#475467]", parentRowBgClass)}>{row.name}</td>
                    <td className={cn("border-b border-r border-[#EAECF0] px-3 py-4 text-[12px] font-medium text-[#475467]", parentRowBgClass)}>{row.releaseDate || "—"}</td>
                    <td className={cn("border-b border-r border-[#EAECF0] px-3 py-4 text-[12px] font-medium text-[#475467]", parentRowBgClass)}>{row.elapsedMonths || "—"}</td>
                    {renderBudgetCells(row.allocated, false, parentRowBgClass)}
                    {renderBudgetCells(row.expense, false, parentRowBgClass)}
                    {renderBudgetCells(row.balance, false, parentRowBgClass)}
                    <td className={cn("border-l border-[#EAECF0] px-3 py-4 text-[12px] font-medium text-[#475467]", parentRowBgClass)}>{row.affectedVins}</td>
                    <td className={cn("border-l border-[#EAECF0] px-3 py-4 text-[12px] font-medium text-[#475467]", parentRowBgClass)}>{row.completedVins}</td>
                    <td className={cn("border-l border-[#EAECF0] px-3 py-4 text-[12px] font-medium text-[#475467]", parentRowBgClass)}>{fmtPct(row.pctCompletion)}</td>
                    <td className={cn("border-l border-[#EAECF0] px-3 py-4 text-[12px] font-medium text-[#475467]", parentRowBgClass)}>{fmtPct(row.pctLast90)}</td>
                    <td className={cn("border-l border-[#EAECF0] px-3 py-4 text-[12px] font-medium text-[#475467]", parentRowBgClass)}>{fmtPct(row.pctLast60)}</td>
                    <td className={cn("border-l border-[#EAECF0] px-3 py-4 text-[12px] font-medium text-[#475467]", parentRowBgClass)}>{fmtPct(row.pctLast30)}</td>
                  </tr>

                  {isExpanded && (
                    <tr key={`${rowKey}-expanded`} className="bg-white">
                      <td colSpan={26} className="border-b border-[#EAECF0] bg-white px-5 py-3">
                        <div className="overflow-hidden rounded-[10px] border border-[#EAECF0] bg-white">
                          <table className="w-full border-separate border-spacing-0">
                            <thead>
                              <tr className="bg-[#F5F6F8]">
                                <th rowSpan={2} className="w-10 border-b border-r border-[#EAECF0] bg-[#F5F6F8] px-3 py-4 text-left text-[12px] font-medium text-[#667085]" />
                                <th rowSpan={2} className="min-w-[160px] border-b border-r border-[#EAECF0] bg-[#F5F6F8] px-3 py-4 text-left text-[12px] font-medium text-[#667085]">
                                  Country
                                </th>
                                <th rowSpan={2} className="min-w-[110px] border-b border-r border-[#EAECF0] bg-[#F5F6F8] px-3 py-4 text-left text-[12px] font-medium text-[#667085]">
                                  Release Date
                                </th>
                                <th rowSpan={2} className="min-w-[100px] border-b border-r border-[#EAECF0] bg-[#F5F6F8] px-3 py-4 text-left text-[12px] font-medium text-[#667085]">
                                  Elapsed Months
                                </th>
                                <th colSpan={5} className="border-b border-r border-[#EAECF0] bg-[#F5F6F8] px-4 py-2 text-center text-[12px] font-medium text-[#667085]">
                                  Budget Allocated
                                </th>
                                <th colSpan={5} className="border-b border-r border-[#EAECF0] bg-[#F5F6F8] px-4 py-2 text-center text-[12px] font-medium text-[#667085]">
                                  Expense
                                </th>
                                <th colSpan={5} className="border-b border-[#EAECF0] bg-[#F5F6F8] px-4 py-2 text-center text-[12px] font-medium text-[#667085]">
                                  Balance
                                </th>
                              </tr>
                              <tr className="bg-[#F5F6F8]">
                                {(["alloc", "exp", "bal"] as const).flatMap((group) =>
                                  ["Part", "Labor", "Non-OE", "Service", "Total"].map((label) => (
                                    <th
                                      key={`${rowKey}-${group}-${label}`}
                                      className="border-b border-r border-[#EAECF0] bg-[#F5F6F8] px-3 py-3 text-left text-[12px] font-medium text-[#667085]"
                                    >
                                      {label}
                                    </th>
                                  ))
                                )}
                              </tr>
                            </thead>

                            <tbody>
                              {row.countries.length === 0 ? (
                                <tr className="bg-white">
                                  <td colSpan={19} className="border-b border-[#EAECF0] px-3 py-6 text-center text-[12px] font-normal text-[#98A2B3]">
                                    No country breakdown available for this CFT.
                                  </td>
                                </tr>
                              ) : (
                                row.countries.map((child, childIndex) => (
                                  <tr key={`${rowKey}-country-${child.countryId ?? childIndex}`} className="bg-white">
                                    <td className="w-10 border-b border-r border-[#EAECF0] px-3 py-3" />
                                    <td className="border-b border-r border-[#EAECF0] px-3 py-3 text-[12px] font-medium text-[#475467]">
                                      {child.countryCode ? `${child.countryCode} - ${child.countryName}` : child.countryName}
                                    </td>
                                    <td className="border-b border-r border-[#EAECF0] px-3 py-3 text-[12px] font-medium text-[#475467]">{child.releaseDate || "—"}</td>
                                    <td className="border-b border-r border-[#EAECF0] px-3 py-3 text-[12px] font-medium text-[#475467]">{child.elapsedMonths || "—"}</td>
                                    {renderBudgetCells(child.allocated, true)}
                                    {renderBudgetCells(child.expense, true)}
                                    {renderBudgetCells(child.balance, true)}
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })
              : null}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-col gap-3 px-1 text-[12px] text-[#667085] sm:flex-row sm:items-center sm:justify-between">
        <span>
          {paging
            ? "Please wait..."
            : `Showing ${total === 0 ? 0 : (currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, total)} of ${total}`}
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
            disabled={loading || paging || currentPage <= 1}
            onClick={() => setPage(Math.max(1, currentPage - 1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8 rounded-[8px] border-[#D0D5DD] bg-white text-[#667085]"
            disabled={loading || paging || currentPage >= totalPages}
            onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </section>
  );
}

function AdminMetricCard({ title, value, trendValue, trendDirection, icon }: AdminMetricCardProps) {
  const renderIcon = () => {
    switch (icon) {
      case "released":
        return <ArrowUpRight className="h-4 w-4 text-[#FF3B30]" />;
      case "completed":
        return <CheckCircle2 className="h-4 w-4 text-[#FF3B30]" />;
      case "progress":
        return <Clock3 className="h-4 w-4 text-[#FF3B30]" />;
      default:
        return <CircleAlert className="h-4 w-4 text-[#FF3B30]" />;
    }
  };

  return (
    <div className="rounded-[14px] bg-[#F5F7FA] px-4 py-4 shadow-none">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[14px] font-medium text-[#667085]">{title}</p>
          <p className="mt-2 text-[22px] font-bold leading-none text-[#344054]">{value.toLocaleString()}</p>
        </div>
        <div className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.06)]">
          {renderIcon()}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-1.5 text-[12px]">
        {trendDirection === "up" ? (
          <TrendingUp className="h-3 w-3 text-[#16A34A]" />
        ) : (
          <TrendingDown className="h-3 w-3 text-[#FF3B30]" />
        )}
        <span className={trendDirection === "up" ? "font-semibold text-[#16A34A]" : "font-semibold text-[#FF3B30]"}>
          {trendValue}
        </span>
        <span className="font-medium text-[#667085]">vs last month</span>
      </div>
    </div>
  );
}

/**
 * Admin workspace aligned to the design reference.
 * Uses existing field-fix data already loaded by the app shell.
 */
const DASHBOARD_STATUS_OPTIONS = [
  "draft",
  "pending_fa_staff",
  "pending_pst_l4",
  "pending_qm_l4",
  "pending_qm_l3",
  "pending_cshq",
  "pending_cs_approval",
  "pending_rc",
  "pending_gd",
  "released",
  "hold",
  "archived",
  "returned_to_creator",
  "returned",
] as const;

const DASHBOARD_CAMPAIGN_TYPES = ["Service", "Recall", "Fix Before Registration"] as const;

function dashboardYearOptions() {
  const current = new Date().getFullYear();
  return Array.from({ length: 10 }, (_, index) => String(current - index));
}

function toIsoDateOnly(value?: Date): string | undefined {
  if (!value) return undefined;
  const y = value.getFullYear();
  const m = String(value.getMonth() + 1).padStart(2, "0");
  const d = String(value.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function buildAppliedFiltersFromForm(input: {
  search: string;
  status: string;
  cftNumber: string;
  campaignType: string;
  model: string;
  region: string;
  countries: string[];
  year: string;
  dateRange: { from?: Date; to?: Date };
  completionRange: [number, number];
}): DashboardAppliedFilters {
  const filters: DashboardAppliedFilters = {};
  if (input.search.trim()) filters.search = input.search.trim();
  if (input.status.trim()) filters.status = input.status.trim();
  if (input.cftNumber.trim()) filters.cftNumber = input.cftNumber.trim();
  if (input.campaignType.trim()) filters.campaignType = input.campaignType.trim();
  if (input.model.trim()) filters.vehicleModelId = input.model.trim();
  if (input.region.trim()) filters.regionId = input.region.trim();
  if (input.countries.length > 0) filters.countries = [...input.countries];
  if (input.year.trim()) filters.year = input.year.trim();
  const from = toIsoDateOnly(input.dateRange.from);
  const to = toIsoDateOnly(input.dateRange.to);
  if (from) filters.releaseDateFrom = from;
  if (to) filters.releaseDateTo = to;
  if (input.completionRange[0] > 0 || input.completionRange[1] < 100) {
    filters.completionMin = input.completionRange[0];
    filters.completionMax = input.completionRange[1];
  }
  return filters;
}

const DASHBOARD_FILTER_EMPTY_VALUE = "__none__";

type DashboardFilterOption = { value: string; label: string };

function dashboardOptionsWithClear(options: DashboardFilterOption[], clearLabel: string): DashboardFilterOption[] {
  return [{ value: DASHBOARD_FILTER_EMPTY_VALUE, label: clearLabel }, ...options];
}

function toDashboardFilterSelectValue(value: string): string {
  return value === "" ? DASHBOARD_FILTER_EMPTY_VALUE : value;
}

function fromDashboardFilterSelectValue(value: string): string {
  return value === DASHBOARD_FILTER_EMPTY_VALUE ? "" : value;
}

export function AdminDashboard({
  listScope,
  onNavigate,
  userDisplayName = "User",
  roleLabel = "Admin",
}: AdminDashboardProps) {
  const { t } = useTranslation();
  const normalizedRoleLabel = roleLabel.toUpperCase();
  const isOperationalWorkspace =
    normalizedRoleLabel.includes("CS") || normalizedRoleLabel.includes("RC") || normalizedRoleLabel.includes("GD");
  const [search, setSearch] = useState("");
  const [dateRange, setDateRange] = useState<{ from?: Date; to?: Date }>({});
  const [isDatePopoverOpen, setIsDatePopoverOpen] = useState(false);
  const [status, setStatus] = useState("");
  const [cftNumber, setCftNumber] = useState("");
  const [campaignType, setCampaignType] = useState("");
  const [model, setModel] = useState("");
  const [region, setRegion] = useState("");
  const [countries, setCountries] = useState<string[]>([]);
  const [dbCountries, setDbCountries] = useState<Country[]>([]);
  const [year, setYear] = useState("");
  const [completionRange, setCompletionRange] = useState<[number, number]>([0, 100]);
  const metricsSectionRef = useRef<HTMLDivElement>(null);
  const [filtersAppliedAt, setFiltersAppliedAt] = useState<number | null>(null);
  const [appliedFilters, setAppliedFilters] = useState<DashboardAppliedFilters>({});
  const [dashboardStats, setDashboardStats] = useState<DashboardStats | null>(null);
  const [dbRegions, setDbRegions] = useState<Region[]>([]);
  const { fieldFixes: widgetFieldFixes } = useDashboardWidgetFieldFixes(listScope);

  const filteredWidgetFieldFixes = useMemo(
    () => applyDashboardFiltersToFieldFixes(widgetFieldFixes, appliedFilters),
    [widgetFieldFixes, appliedFilters],
  );

  useEffect(() => {
    let cancelled = false;
    const roRegion =
      listScope.portalRole === "ro" ? listScope.roRegionId || undefined : undefined;
    void api.dashboard
      .getStats(roRegion)
      .then((stats) => {
        if (!cancelled) setDashboardStats(stats);
      })
      .catch(() => {
        if (!cancelled) setDashboardStats(null);
      });
    return () => {
      cancelled = true;
    };
  }, [listScope.portalRole, listScope.roRegionId]);

  useEffect(() => {
    if (filtersAppliedAt === null) return;
    const id = window.setTimeout(() => setFiltersAppliedAt(null), 3000);
    return () => window.clearTimeout(id);
  }, [filtersAppliedAt]);

  const handleApplyFilters = () => {
    setIsDatePopoverOpen(false);
    setAppliedFilters(
      buildAppliedFiltersFromForm({
        search,
        status,
        cftNumber,
        campaignType,
        model,
        region,
        countries,
        year,
        dateRange,
        completionRange,
      }),
    );
    setFiltersAppliedAt(Date.now());
    requestAnimationFrame(() => {
      metricsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  useEffect(() => {
    let cancelled = false;
    void api.master
      .getRegions()
      .then((rows) => {
        if (!cancelled) setDbRegions(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!cancelled) setDbRegions([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void api.master
      .getCountries()
      .then((rows) => {
        if (!cancelled) setDbCountries(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!cancelled) setDbCountries([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const statusDropdownOptions = useMemo(
    () => DASHBOARD_STATUS_OPTIONS.map((option) => ({ value: option, label: formatStatus(option) })),
    [],
  );

  const cftNumberDropdownOptions = useMemo(() => {
    const byValue = new Map<string, DashboardFilterOption>();
    for (const ff of widgetFieldFixes) {
      if (ff.cftNumber?.trim()) {
        const value = ff.cftNumber.trim();
        byValue.set(value, { value, label: value });
      }
      if (ff.qmCode?.trim()) {
        const value = ff.qmCode.trim();
        byValue.set(value, { value, label: value });
      }
    }
    if (cftNumber.trim() && !byValue.has(cftNumber.trim())) {
      const value = cftNumber.trim();
      byValue.set(value, { value, label: value });
    }
    return [...byValue.values()].sort((a, b) => a.label.localeCompare(b.label));
  }, [cftNumber, widgetFieldFixes]);

  const regionDropdownOptions = useMemo(
    () =>
      dbRegions
        .map((r) => ({
          value: String(r.id || "").trim(),
          label: String(r.name || r.code || "").trim() || String(r.id),
        }))
        .filter((opt) => opt.value && opt.label)
        .sort((a, b) => a.label.localeCompare(b.label)),
    [dbRegions],
  );

  const yearDropdownOptions = useMemo(
    () => dashboardYearOptions().map((option) => ({ value: option, label: option })),
    [],
  );

  const campaignTypeDropdownOptions = useMemo(
    () => DASHBOARD_CAMPAIGN_TYPES.map((option) => ({ value: option, label: option })),
    [],
  );

  const modelDropdownOptions = useMemo(() => {
    const byId = new Map<string, string>();
    for (const ff of widgetFieldFixes) {
      if (ff.vehicleModelId) {
        byId.set(
          ff.vehicleModelId,
          ff.vehicleModelName?.trim() || ff.vehicleModelId,
        );
      }
    }
    return [...byId.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [widgetFieldFixes]);

  const countryDropdownOptions = useMemo(
    () =>
      dbCountries
        .map((c) => ({
          value: String(c.name || "").trim().toLowerCase(),
          label: String(c.name || "").trim(),
        }))
        .filter((opt) => opt.value && opt.label)
        .sort((a, b) => a.label.localeCompare(b.label)),
    [dbCountries],
  );

  const metrics = useMemo(() => {
    if (hasActiveDashboardFilters(appliedFilters)) {
      return metricsFromFilteredFieldFixes(filteredWidgetFieldFixes);
    }
    const s = dashboardStats;
    const total = s?.total ?? 0;
    const releasedToMarket = s?.releasedToMarket ?? s?.completed ?? 0;
    const vinTargetsComplete = s?.vinTargetsMet ?? 0;
    const inProgress = s?.inProgress ?? 0;
    const yetToStart = s?.yetToStart ?? 0;
    return {
      total,
      releasedToMarket,
      vinTargetsComplete,
      inProgress,
      yetToStart,
      totalRepairs: 0,
      pendingRepairs: 0,
      totalVehicles: total,
      completedRepairCampaigns: vinTargetsComplete,
      completionPct: total > 0 ? Math.round((vinTargetsComplete / total) * 100) : 0,
    };
  }, [dashboardStats, appliedFilters, filteredWidgetFieldFixes]);

  const adminMetricCards = useMemo(() => {
    if (isOperationalWorkspace) {
      return [
        {
          title: "No. Of Campaigns",
          value: metrics.total,
          trendValue: "11.2%",
          trendDirection: "up" as const,
          icon: "released" as const,
        },
        {
          title: "Completion %",
          value: metrics.completionPct,
          trendValue: "4.2%",
          trendDirection: "down" as const,
          icon: "completed" as const,
        },
        {
          title: "Total Repairs",
          value: metrics.totalRepairs,
          trendValue: "4.2%",
          trendDirection: "down" as const,
          icon: "progress" as const,
        },
        {
          title: "Completed Repair",
          value: metrics.completedRepairCampaigns,
          trendValue: "11.2%",
          trendDirection: "up" as const,
          icon: "pending" as const,
        },
        {
          title: "Pending Repair",
          value: metrics.pendingRepairs,
          trendValue: "11.2%",
          trendDirection: "up" as const,
          icon: "pending" as const,
        },
        {
          title: "Registered Vehicle Pending",
          value: metrics.totalVehicles,
          trendValue: "11.2%",
          trendDirection: "up" as const,
          icon: "pending" as const,
        },
      ];
    }

    return [
      {
        title: "Released to Market",
        value: metrics.releasedToMarket,
        trendValue: "11.2%",
        trendDirection: "up" as const,
        icon: "released" as const,
      },
      {
        title: "Completed",
        value: metrics.vinTargetsComplete,
        trendValue: "4.2%",
        trendDirection: "down" as const,
        icon: "completed" as const,
      },
      {
        title: "In Progress",
        value: metrics.inProgress,
        trendValue: "4.2%",
        trendDirection: "down" as const,
        icon: "progress" as const,
      },
      {
        title: "Yet to Start",
        value: metrics.yetToStart,
        trendValue: "11.2%",
        trendDirection: "up" as const,
        icon: "pending" as const,
      },
    ];
  }, [isOperationalWorkspace, metrics]);

  const resetFilters = () => {
    setSearch("");
    setDateRange({});
    setIsDatePopoverOpen(false);
    setStatus("");
    setCftNumber("");
    setCampaignType("");
    setModel("");
    setRegion("");
    setCountries([]);
    setYear("");
    setCompletionRange([0, 100]);
    setAppliedFilters({});
    setFiltersAppliedAt(null);
  };

  return (
    <PagePanel className="border-0 shadow-none bg-transparent p-0">
      <div className="w-full space-y-6 pb-12">
        <PageHeader title="">
          <div className="space-y-3">
            <section className="rounded-xl border border-[#F4DADB] bg-[#FFF9F9] px-5 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[26px] font-semibold tracking-[-0.02em] text-[#364153]">
                    {t("dashboard.welcomeUser", { name: userDisplayName })}
                  </h1>
                  <span className="rounded-full bg-[#FCEEBB] px-2 py-0.5 text-[11px] font-medium text-[#7A5D00]">
                    {displayRoleLabel(roleLabel)}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className={DASHBOARD_PRIMARY_ACTION_BUTTON_CLASS}
                  onClick={() => onNavigate("create-field-fix")}
                >
                  <Plus className="h-4 w-4 shrink-0 text-[#D80C0C]" />
                  {t("dashboard.newFieldFix")}
                </Button>
              </div>
            </section>

            <section className="rounded-xl border border-[#E7E7E7] bg-white px-4 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
              <div className="mb-3 flex items-center gap-2 text-[#6A7282]">
                <Filter className="h-3.5 w-3.5" />
                <span className="text-[13px] font-medium">{t("dashboard.filters")}</span>
              </div>

              {isOperationalWorkspace ? (
                <div className="space-y-4">
                  <div className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
                    <div className="min-w-0 space-y-1.5">
                      <label className="block text-[12px] font-normal text-[#364153]">CFT Number</label>
                      <DropdownSelect
                        {...FILTER_DROPDOWN_COMMON_PROPS}
                        value={toDashboardFilterSelectValue(cftNumber)}
                        onValueChange={(value) => setCftNumber(fromDashboardFilterSelectValue(value))}
                        placeholder="Select CFT Number"
                        searchPlaceholder="Search CFT number…"
                        pagination
                        pageSize={20}
                        emptyValue={DASHBOARD_FILTER_EMPTY_VALUE}
                        options={dashboardOptionsWithClear(cftNumberDropdownOptions, "Select CFT Number")}
                      />
                    </div>

                    <div className="min-w-0 space-y-1.5">
                      <label className="block text-[12px] font-normal text-[#364153]">{t("dashboard.fieldFixType")}</label>
                      <DropdownSelect
                        {...FILTER_DROPDOWN_COMMON_PROPS}
                        value={toDashboardFilterSelectValue(campaignType)}
                        onValueChange={(value) => setCampaignType(fromDashboardFilterSelectValue(value))}
                        placeholder="Select FF Type"
                        searchPlaceholder="Search FF type…"
                        options={dashboardOptionsWithClear(campaignTypeDropdownOptions, "Select FF Type")}
                      />
                    </div>

                    <div className="min-w-0 space-y-1.5">
                      <label className="block text-[12px] font-normal text-[#364153]">Model</label>
                      <DropdownSelect
                        {...FILTER_DROPDOWN_COMMON_PROPS}
                        value={toDashboardFilterSelectValue(model)}
                        onValueChange={(value) => setModel(fromDashboardFilterSelectValue(value))}
                        placeholder="Select Model"
                        searchPlaceholder="Search model…"
                        options={dashboardOptionsWithClear(modelDropdownOptions, "Select Model")}
                      />
                    </div>

                    <div className="min-w-0 space-y-1.5">
                      <label className="block text-[12px] font-normal text-[#364153]">{t("dashboard.country")}</label>
                      <CountryMultiSelect
                        value={countries}
                        onChange={setCountries}
                        options={countryDropdownOptions}
                        placeholder="Select Country"
                        triggerClassName={FILTER_DROPDOWN_TRIGGER_CLASS}
                      />
                    </div>
                  </div>

                  <div className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)_auto]">
                    <div className="min-w-0 space-y-1.5">
                      <label className="block text-[12px] font-normal text-[#364153]">{t("dashboard.regionCenter")}</label>
                      <DropdownSelect
                        {...FILTER_DROPDOWN_COMMON_PROPS}
                        value={toDashboardFilterSelectValue(region)}
                        onValueChange={(value) => setRegion(fromDashboardFilterSelectValue(value))}
                        placeholder="Select region"
                        searchPlaceholder="Search region…"
                        options={dashboardOptionsWithClear(regionDropdownOptions, "Select region")}
                      />
                    </div>

                    <div className="min-w-0 space-y-1.5">
                      <label className="block text-[12px] font-normal text-[#364153]">{t("dashboard.year")}</label>
                      <DropdownSelect
                        {...FILTER_DROPDOWN_COMMON_PROPS}
                        value={toDashboardFilterSelectValue(year)}
                        onValueChange={(value) => setYear(fromDashboardFilterSelectValue(value))}
                        placeholder="Select Year"
                        searchPlaceholder="Search year…"
                        options={dashboardOptionsWithClear(yearDropdownOptions, "Select Year")}
                      />
                    </div>

                    <div className="min-w-0 space-y-1.5 sm:col-span-2 xl:col-span-1">
                      <label className="block text-[12px] font-normal text-[#364153]">
                        Completion % ({completionRange[0]}% – {completionRange[1]}%)
                      </label>
                      <div className="flex h-11 items-center rounded-[6px] border border-transparent px-1">
                        <Slider
                          value={completionRange}
                          min={0}
                          max={100}
                          step={1}
                          onValueChange={(value) => {
                            if (value.length === 2) {
                              setCompletionRange([value[0], value[1]]);
                            }
                          }}
                          className="[&_[data-slot=slider-track]]:h-[6px] [&_[data-slot=slider-track]]:bg-[#F2F4F7] [&_[data-slot=slider-range]]:bg-[#D80C0C] [&_[data-slot=slider-thumb]]:size-4 [&_[data-slot=slider-thumb]]:border-[3px] [&_[data-slot=slider-thumb]]:border-white [&_[data-slot=slider-thumb]]:bg-[#D80C0C] [&_[data-slot=slider-thumb]]:shadow-[0_0_0_1px_#D80C0C]"
                        />
                      </div>
                    </div>

                    <div className="flex min-w-0 flex-wrap items-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleApplyFilters}
                        className={DASHBOARD_PRIMARY_ACTION_BUTTON_CLASS}
                      >
                        <Filter className="h-4 w-4 shrink-0 text-[#D80C0C]" />
                        {t("dashboard.filter")}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={resetFilters}
                        className="h-9 rounded-[10px] border-[#D0D5DD] bg-white px-4 text-[13px] font-semibold text-[#6A7282] hover:bg-[#F9FAFB]"
                      >
                        {t("dashboard.clear")}
                      </Button>
                      {filtersAppliedAt ? (
                        <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-[#ECFDF3] px-3 py-1 text-[12px] font-medium text-[#067647]">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Filters applied
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="min-w-0 space-y-1.5">
                      <label className="block text-[12px] font-normal text-[#364153]">{t("dashboard.fieldFixProgress")}</label>
                      <DropdownSelect
                        {...FILTER_DROPDOWN_COMMON_PROPS}
                        value={toDashboardFilterSelectValue(status)}
                        onValueChange={(value) => setStatus(fromDashboardFilterSelectValue(value))}
                        placeholder="Select progress"
                        searchPlaceholder="Search status…"
                        options={dashboardOptionsWithClear(statusDropdownOptions, "Select progress")}
                      />
                    </div>

                    <div className="min-w-0 space-y-1.5">
                      <label className="block text-[12px] font-normal text-[#364153]">{t("dashboard.regionCenter")}</label>
                      <DropdownSelect
                        {...FILTER_DROPDOWN_COMMON_PROPS}
                        value={toDashboardFilterSelectValue(region)}
                        onValueChange={(value) => setRegion(fromDashboardFilterSelectValue(value))}
                        placeholder="Select region"
                        searchPlaceholder="Search region…"
                        options={dashboardOptionsWithClear(regionDropdownOptions, "Select region")}
                      />
                    </div>

                    <div className="min-w-0 space-y-1.5">
                      <label className="block text-[12px] font-normal text-[#364153]">{t("dashboard.year")}</label>
                      <DropdownSelect
                        {...FILTER_DROPDOWN_COMMON_PROPS}
                        value={toDashboardFilterSelectValue(year)}
                        onValueChange={(value) => setYear(fromDashboardFilterSelectValue(value))}
                        placeholder="Select Year"
                        searchPlaceholder="Search year…"
                        options={dashboardOptionsWithClear(yearDropdownOptions, "Select Year")}
                      />
                    </div>

                    <div className="min-w-0 space-y-1.5">
                      <label className="block text-[12px] font-normal text-[#364153]">{t("dashboard.fieldFixType")}</label>
                      <DropdownSelect
                        {...FILTER_DROPDOWN_COMMON_PROPS}
                        value={toDashboardFilterSelectValue(campaignType)}
                        onValueChange={(value) => setCampaignType(fromDashboardFilterSelectValue(value))}
                        placeholder="Select FF Type"
                        searchPlaceholder="Search FF type…"
                        options={dashboardOptionsWithClear(campaignTypeDropdownOptions, "Select FF Type")}
                      />
                    </div>

                    <div className="min-w-0 space-y-1.5">
                      <label className="block text-[12px] font-normal text-[#364153]">{t("dashboard.country")}</label>
                      <CountryMultiSelect
                        value={countries}
                        onChange={setCountries}
                        options={countryDropdownOptions}
                        placeholder="Select Country"
                        triggerClassName={FILTER_DROPDOWN_TRIGGER_CLASS}
                      />
                    </div>

                    <div className="min-w-0 space-y-1.5 sm:col-span-2 lg:col-span-1">
                      <label className="block text-[12px] font-normal text-[#364153]">{t("dashboard.qmReleaseRange")}</label>
                      <Popover open={isDatePopoverOpen} onOpenChange={setIsDatePopoverOpen}>
                        <PopoverTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            className="!h-11 !w-full justify-start gap-2 !rounded-[12px] !border !border-[#D0D5DD] !bg-white !px-4 !pr-10 !text-left !text-[15px] !font-medium !text-[#475467] !shadow-none hover:!border-[#D0D5DD] hover:!bg-white hover:!text-[#475467] focus-visible:!border-[#D0D5DD] focus-visible:!ring-2 focus-visible:!ring-[#D0D5DD]/25"
                          >
                            <CalendarIcon className="h-4 w-4 shrink-0 text-[#98A2B3]" />
                            <span
                              className={cn(
                                "min-w-0 flex-1 truncate text-[15px] font-medium",
                                formatDateRangeLabel(dateRange) ? "text-[#475467]" : "text-[#667085]",
                              )}
                            >
                              {formatDateRangeLabel(dateRange) || "dd/mm/yyyy - dd/mm/yyyy"}
                            </span>
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent
                          align="end"
                          sideOffset={8}
                          avoidCollisions={false}
                          className="z-[1200] w-[288px] max-w-[calc(100vw-1.5rem)] !max-h-none overflow-visible rounded-xl border border-slate-200 bg-white p-0 shadow-lg"
                        >
                          <Calendar
                            mode="range"
                            defaultMonth={dateRange.from ?? dateRange.to ?? new Date()}
                            selected={{ from: dateRange.from, to: dateRange.to }}
                            onSelect={(range) => {
                              setDateRange(range || {});
                              if (range?.from && range?.to) {
                                setIsDatePopoverOpen(false);
                              }
                            }}
                            initialFocus
                            className="p-3"
                          />
                          <div className="flex items-center justify-center border-t border-slate-100 py-2.5">
                            <Button
                              type="button"
                              variant="ghost"
                              className="h-9 px-5 text-sm font-medium text-[#6A7282] hover:bg-slate-50"
                              onClick={() => {
                                setDateRange({});
                                setIsDatePopoverOpen(false);
                              }}
                            >
                              {t("dashboard.clear")}
                            </Button>
                          </div>
                        </PopoverContent>
                      </Popover>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-end gap-2">
                    {filtersAppliedAt ? (
                      <span className="mr-1 inline-flex items-center gap-1 rounded-full bg-[#ECFDF3] px-3 py-1 text-[12px] font-medium text-[#067647]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Filters applied
                      </span>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleApplyFilters}
                      className={DASHBOARD_PRIMARY_ACTION_BUTTON_CLASS}
                    >
                      <Filter className="h-4 w-4 shrink-0 text-[#D80C0C]" />
                      {t("dashboard.filter")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={resetFilters}
                      className="h-9 rounded-[10px] border-[#D0D5DD] bg-white px-4 text-[13px] font-semibold text-[#6A7282] hover:bg-[#F9FAFB]"
                    >
                      {t("dashboard.clear")}
                    </Button>
                  </div>
                </>
              )}
            </section>
          </div>
        </PageHeader>

        <section ref={metricsSectionRef} className="rounded-xl border border-[#E7E7E7] bg-white px-4 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
          <h2 className="mb-3 text-[16px] font-semibold text-[#344054]">Performance Metrics</h2>
          <div className={cn("grid gap-3 md:grid-cols-2", isOperationalWorkspace ? "xl:grid-cols-3" : "xl:grid-cols-4")}>
            {adminMetricCards.map((card) => (
              <AdminMetricCard
                key={card.title}
                title={card.title}
                value={card.value}
                trendValue={card.trendValue}
                trendDirection={card.trendDirection}
                icon={card.icon}
              />
            ))}
          </div>
        </section>

        {isOperationalWorkspace ? (
          <div className="grid gap-4 xl:grid-cols-2">
            <CsFieldFixesProgress listScope={listScope} dashboardFilters={appliedFilters} />
            <CsCampaignProgressComparison fieldFixes={filteredWidgetFieldFixes} />
          </div>
        ) : (
          <>
            <AdminFieldFixesProgress listScope={listScope} dashboardFilters={appliedFilters} />
            <AdminCampaignProgressComparison fieldFixes={filteredWidgetFieldFixes} />
          </>
        )}
        {isOperationalWorkspace ? (
          <CsFieldFixProgressTable fieldFixes={filteredWidgetFieldFixes} />
        ) : (
          <AdminBudgetMonitoring
            fieldFixes={filteredWidgetFieldFixes}
            roRegionId={listScope.portalRole === "ro" ? listScope.roRegionId : null}
          />
        )}
        <DashboardFieldFixList
          listScope={listScope}
          dashboardFilters={appliedFilters}
          onViewAll={() => onNavigate("field-fixes")}
        />
      </div>
    </PagePanel>
  );
}
