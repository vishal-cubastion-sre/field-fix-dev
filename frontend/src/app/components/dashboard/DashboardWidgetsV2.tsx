import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Badge } from "../ui/badge";
import {
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import {
  TrendingUp,
  TrendingDown,
  Clock,
  CheckCircle2,
  PauseCircle,
  Activity,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
} from "lucide-react";
import type { FieldFix } from "../../App";
import { cn } from "../ui/utils";

/* --- 1. Stat Card --- */
interface StatCardProps {
  title: string;
  value: string;
  trendValue?: string;
  trendDirection?: "up" | "down";
  iconType: "activity" | "check" | "clock" | "pause";
  colorTheme: "red" | "green" | "orange" | "gray";
  /** Month-over-month trend comes from an external system — show EXTERNAL instead of % */
  trendExternal?: boolean;
}

function StatTrendRow({
  trendExternal,
  trendDirection,
  trendValue,
}: {
  trendExternal?: boolean;
  trendDirection?: "up" | "down";
  trendValue?: string;
}) {
  if (trendExternal) {
    return (
      <>
        <Badge variant="outline" className="text-[10px] font-semibold border-amber-200 bg-amber-50 text-amber-900">
          EXTERNAL
        </Badge>
        <span className="text-gray-400">Period trend unavailable in portal</span>
      </>
    );
  }
  const dir = trendDirection ?? "up";
  const val = trendValue ?? "—";
  return (
    <>
      {dir === "up" ? <TrendingUp className="h-3 w-3 text-green-500" /> : <TrendingDown className="h-3 w-3 text-red-500" />}
      <span className={dir === "up" ? "text-green-500 font-medium" : "text-red-500 font-medium"}>{val}</span>
      <span className="text-gray-400 font-medium whitespace-nowrap">vs last month</span>
    </>
  );
}

export function StatCardV2({
  title,
  value,
  trendValue,
  trendDirection,
  iconType,
  colorTheme,
  trendExternal,
}: StatCardProps) {
  const themeStyles = {
    red: { bg: "bg-red-50", text: "text-red-500", border: "border-red-100", iconText: "text-red-500", iconBg: "bg-red-50" },
    green: { bg: "bg-green-50", text: "text-green-500", border: "border-green-100", iconText: "text-green-500", iconBg: "bg-green-50" },
    orange: { bg: "bg-orange-50", text: "text-orange-500", border: "border-orange-100", iconText: "text-orange-500", iconBg: "bg-orange-50" },
    gray: { bg: "bg-gray-50", text: "text-gray-500", border: "border-gray-100", iconText: "text-gray-500", iconBg: "bg-gray-50" },
  };

  const currentTheme = themeStyles[colorTheme];

  const renderIcon = () => {
    switch (iconType) {
      case "activity":
        return <Activity className="h-5 w-5" />;
      case "check":
        return <CheckCircle2 className="h-5 w-5" />;
      case "clock":
        return <Clock className="h-5 w-5" />;
      case "pause":
        return <PauseCircle className="h-5 w-5" />;
      default:
        return <Activity className="h-5 w-5" />;
    }
  };

  return (
    <Card className="border shadow-sm flex-1 border-slate-100">
      <CardContent className="p-4 sm:p-5 flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold text-gray-500 mb-1">{title}</p>
          <div className="flex items-end gap-3">
            <h3 className="text-3xl font-bold text-gray-900 leading-none tabular-nums">{value}</h3>
          </div>
          <div className="flex items-center gap-2 mt-2 text-xs flex-wrap">
            <StatTrendRow trendExternal={trendExternal} trendDirection={trendDirection} trendValue={trendValue} />
          </div>
        </div>
        <div className={`p-2 rounded-full border ${currentTheme.border} ${currentTheme.iconBg} ${currentTheme.iconText}`}>
          {renderIcon()}
        </div>
      </CardContent>
    </Card>
  );
}

const CAMPAIGN_TABS = [
  { id: "service", label: "Service", type: "Service" as const },
  { id: "recall", label: "Recall", type: "Recall" as const },
  { id: "fbr", label: "Fix Before Registration", type: "Fix Before Registration" as const },
];

function vinPct(ff: FieldFix): number {
  const total = Number(ff.totalVINs ?? 0);
  if (!total) return 0;
  return Math.round(((Number(ff.completedVINs ?? 0)) / total) * 100);
}

function progressBucket(ff: FieldFix): "on_track" | "attention" | "urgent" {
  const p = vinPct(ff);
  if (p >= 70) return "on_track";
  if (p >= 30) return "attention";
  return "urgent";
}

function barColor(bucket: ReturnType<typeof progressBucket>): string {
  switch (bucket) {
    case "on_track":
      return "bg-emerald-500";
    case "attention":
      return "bg-amber-400";
    default:
      return "bg-red-500";
  }
}

function monthsSinceRelease(qmReleaseDate: string): string {
  if (!qmReleaseDate) return "—";
  try {
    const d = new Date(qmReleaseDate);
    const now = new Date();
    const months = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
    return `${Math.max(0, months)} mo. since QM release`;
  } catch {
    return "—";
  }
}

/* --- 2. Field Fixes Progress (Figma ProgressOverview) --- */
export function FieldFixesProgressV2({ fieldFixes }: { fieldFixes: FieldFix[] }) {
  const safeList = Array.isArray(fieldFixes) ? fieldFixes : [];
  const [tab, setTab] = useState("service");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const campaignType = CAMPAIGN_TABS.find((t) => t.id === tab)?.type ?? "Service";

  const { filtered, summary } = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = safeList.filter((f) => f.campaignType === campaignType);
    if (q) {
      list = list.filter(
        (f) =>
          (f.name || "").toLowerCase().includes(q) ||
          (f.wscCode || "").toLowerCase().includes(q) ||
          (f.qmCode || "").toLowerCase().includes(q),
      );
    }
    let onTrack = 0;
    let attention = 0;
    let urgent = 0;
    for (const f of list) {
      const b = progressBucket(f);
      if (b === "on_track") onTrack += 1;
      else if (b === "attention") attention += 1;
      else urgent += 1;
    }
    return { filtered: list, summary: { onTrack, attention, urgent } };
  }, [safeList, campaignType, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageSafe = Math.min(page, totalPages);
  const slice = filtered.slice((pageSafe - 1) * pageSize, pageSafe * pageSize);

  useEffect(() => {
    const tp = Math.max(1, Math.ceil(filtered.length / pageSize));
    if (page > tp) setPage(tp);
  }, [filtered.length, page, pageSize]);

  return (
    <Card className="min-h-[420px] flex flex-col w-full shadow-sm border-slate-100">
      <CardHeader className="flex flex-col gap-3 pb-2 border-b space-y-0">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 w-full">
          <CardTitle className="text-base font-bold whitespace-nowrap">Field Fixes Progress</CardTitle>
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-gray-600">
            <div className="flex items-center gap-1">
              <div className="w-2 h-2 rounded-full bg-emerald-500" /> On Track ({summary.onTrack})
            </div>
            <div className="flex items-center gap-1">
              <div className="w-2 h-2 rounded-full bg-amber-400" /> Attention ({summary.attention})
            </div>
            <div className="flex items-center gap-1">
              <div className="w-2 h-2 rounded-full bg-red-500" /> Urgent ({summary.urgent})
            </div>
          </div>
        </div>
        <div className="flex flex-wrap border-b border-gray-100 w-full justify-start gap-1 pb-0">
          {CAMPAIGN_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setPage(1);
              }}
              className={cn(
                "rounded-none border-b-2 px-2 py-2 text-sm font-medium transition-colors bg-transparent",
                tab === t.id
                  ? "border-[#D80C0C] text-[#D80C0C]"
                  : "border-transparent text-gray-600 hover:text-gray-900",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="p-0 flex-1 flex flex-col h-full overflow-hidden">
        <div className="px-4 py-3 flex flex-col gap-3 border-b bg-white">
          <div className="flex flex-col lg:flex-row lg:items-end gap-3 justify-between">
            <div className="relative flex-1 max-w-md">
              <Input
                type="text"
                placeholder="Search by FF name, WSC, QM code…"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                className="pl-3 h-9 bg-gray-50 border-gray-200"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
              <span className="hidden sm:inline text-gray-500">Progress filter</span>
              <Badge variant="outline" className="font-semibold border-amber-200 bg-amber-50 text-amber-900">
                EXTERNAL
              </Badge>
              <div className="h-2 w-24 rounded-full bg-gray-200 border border-dashed border-gray-300" title="Range slider — external system" />
              <select disabled className="h-9 rounded-md border border-gray-200 bg-gray-50 px-2 text-sm text-gray-400 cursor-not-allowed">
                <option>Status</option>
              </select>
              <Badge variant="outline" className="font-semibold border-amber-200 bg-amber-50 text-amber-900">
                EXTERNAL
              </Badge>
              <Button type="button" variant="outline" size="icon" className="h-9 w-9 shrink-0" disabled title="Sort — external">
                <ArrowUpDown className="h-4 w-4 text-gray-400" />
              </Button>
            </div>
          </div>
        </div>
        <div className="flex-1 overflow-auto px-4 py-3 space-y-3 min-h-[200px] max-h-[320px]">
          {slice.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-8">No field fixes match this view.</p>
          ) : (
            slice.map((ff, i) => {
              const p = vinPct(ff);
              const bucket = progressBucket(ff);
              return (
                <div key={ff.id ?? `progress-${i}`} className="space-y-1.5">
                  <div className="flex justify-between items-center text-sm gap-2">
                    <span className="font-semibold text-gray-800 truncate" title={ff.name || undefined}>
                      {ff.name || "—"}
                    </span>
                    <span className="text-xs text-gray-400 shrink-0">{monthsSinceRelease(ff.qmReleaseDate)}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-2.5 bg-gray-100 rounded-full overflow-hidden">
                      <div className={cn("h-full transition-all", barColor(bucket))} style={{ width: `${p}%` }} />
                    </div>
                    <span className="text-xs font-bold text-gray-600 w-9 text-right tabular-nums">{p}%</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
        <div className="px-4 py-2 border-t flex flex-col sm:flex-row justify-between items-center gap-2 bg-gray-50 text-xs text-gray-500">
          <span>
            Showing {filtered.length === 0 ? 0 : (pageSafe - 1) * pageSize + 1}–
            {Math.min(pageSafe * pageSize, filtered.length)} of {filtered.length}
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-7 w-7"
              disabled={pageSafe <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span className="tabular-nums px-1">
              {pageSafe} / {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-7 w-7"
              disabled={pageSafe >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/* --- 3. Campaign Progress Comparison (Figma: 3 panels + EXTERNAL target bands) --- */
const TARGET_LABELS = [">Below Trg", "<Below Trg", "<Above Trg", "Achieved Trg", "Yet to Start"];

export function CampaignProgressComparisonV2({
  entries = [],
}: {
  entries?: { name: string; count: number }[];
}) {
  const byType = useMemo(() => {
    const m: Record<string, number> = {
      Service: 0,
      Recall: 0,
      "Fix Before Registration": 0,
    };
    for (const e of entries) {
      if (e?.name != null && e.name in m) m[e.name] = Number(e.count) || 0;
    }
    return m;
  }, [entries]);

  const panels = [
    { key: "Service", title: "Service" },
    { key: "Recall", title: "Recall" },
    { key: "Fix Before Registration", title: "Fix Before Registration" },
  ] as const;

  return (
    <Card className="min-h-[360px] flex flex-col w-full shadow-sm border-slate-100">
      <CardHeader className="pb-2 border-b flex flex-row items-center justify-between">
        <CardTitle className="text-base font-bold">Campaign Progress Comparison</CardTitle>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Options">
          <ChevronDown className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent className="p-4 flex-1">
        <p className="text-xs text-gray-500 mb-4">
          Field fix counts by campaign type come from this portal. Target band breakdown (e.g. Below Trg, Achieved Trg) is supplied by an{" "}
          <Badge variant="outline" className="mx-0.5 text-[10px] border-amber-200 bg-amber-50 text-amber-900">
            EXTERNAL
          </Badge>{" "}
          system.
        </p>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {panels.map(({ key, title }) => {
            const total = byType[key] ?? 0;
            const bandData = TARGET_LABELS.map((name) => ({
              name,
              /** Placeholder height so bar shapes match Figma; values are not from DB */
              external: 1,
            }));
            return (
              <div key={key} className="rounded-lg border border-gray-200 bg-white p-3 flex flex-col">
                <p className="text-sm font-bold text-gray-900 mb-1">{title}</p>
                <p className="text-2xl font-bold text-[#D80C0C] tabular-nums">{total}</p>
                <p className="text-[10px] text-gray-500 uppercase tracking-wide mb-2">Field fixes (portal)</p>
                <div className="h-[200px] w-full mt-auto min-h-[160px]">
                  <ResponsiveContainer width="100%" height={200}>
                    <BarChart data={bandData} margin={{ top: 8, right: 4, left: -28, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 9 }} interval={0} angle={-25} textAnchor="end" height={70} />
                      <YAxis hide />
                      <RechartsTooltip
                        formatter={() => ["EXTERNAL — connect campaign API", ""]}
                        labelFormatter={(label) => String(label)}
                      />
                      <Bar dataKey="external" fill="#e5e7eb" radius={[2, 2, 0, 0]} name="EXTERNAL" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <Badge variant="outline" className="w-fit mt-1 text-[10px] border-amber-200 bg-amber-50 text-amber-900">
                  EXTERNAL target bands
                </Badge>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

/** @deprecated Use CampaignProgressComparisonV2 */
export function CampaignProgressDonutV2({ data: _data }: { data: any[] }) {
  return <CampaignProgressComparisonV2 entries={[]} />;
}
