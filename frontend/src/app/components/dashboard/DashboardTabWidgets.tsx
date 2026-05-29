import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Progress } from "../ui/progress";
import { Input } from "../ui/input";
import { ChevronDown, Filter, FileText, Download, MoreHorizontal, ArrowRight, X, ChevronLeft, ChevronRight } from "lucide-react";
import type { FieldFix } from "../../App";
import { fieldFixTableTagClass, tagPalette, tagWscChipClass } from "../tagPalette";
import { cn } from "../ui/utils";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, Legend,
  Treemap, LineChart, Line, ReferenceLine, PieChart, Pie, Cell
} from "recharts";

/** Small pill for data that comes from an external system (ERP, APIs, etc.). */
function ExternalBadge({ label }: { label?: string }) {
  return (
    <Badge
      variant="outline"
      className="inline align-middle text-[10px] font-medium border-amber-200 bg-amber-50 text-amber-900"
    >
      {label ?? "External"}
    </Badge>
  );
}

// Simple helper for circular progress
function CircularProgress({ value, color }: { value: number; color: string }) {
  return (
    <div className="relative w-16 h-16 flex items-center justify-center">
      <svg className="w-full h-full transform -rotate-90">
        <circle cx="32" cy="32" r="28" stroke="#f3f4f6" strokeWidth="8" fill="none" />
        <circle cx="32" cy="32" r="28" stroke={color} strokeWidth="8" fill="none"
          strokeDasharray="175.929" strokeDashoffset={175.929 - (175.929 * value) / 100} strokeLinecap="round" />
      </svg>
      <span className="absolute text-sm font-bold text-gray-800">{value}%</span>
    </div>
  );
}

function formatQmDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function elapsedMonthsLabel(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const now = new Date();
  const months =
    (now.getFullYear() - date.getFullYear()) * 12 +
    (now.getMonth() - date.getMonth());
  return `${Math.max(0, months)} mo.`;
}

// 1. Budget Monitoring
export function BudgetMonitoringWidget({ fieldFixes = [] }: { fieldFixes?: FieldFix[] }) {
  const treemapData = [
    { name: 'APAC', size: 400, fill: '#4ade80' },
    { name: 'LATAM', size: 300, fill: '#86efac' },
    { name: 'EMEA', size: 300, fill: '#bbf7d0' },
    { name: 'NAFTA', size: 200, fill: '#fca5a5' },
    { name: 'Others', size: 100, fill: '#fde047' },
  ];

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2">
      <p className="text-xs text-gray-600 flex flex-wrap items-center gap-2">
        Portal shows field fix identity and dates. Live budget consumption vs allocation is provided by an external finance system — marked{" "}
        <ExternalBadge />.
      </p>
      {/* Top Cards row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500 mb-1">Budget Consumption</p>
              <div className="flex gap-4 mt-2 items-center">
                <ExternalBadge label="ERP / finance API" />
              </div>
            </div>
            <CircularProgress value={75} color="#ef4444" />
          </CardContent>
        </Card>
        <Card className="shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500 mb-1">VIN Completion</p>
              <div className="flex gap-4 mt-2">
                <div>
                  <p className="text-xl font-bold tabular-nums">
                    {fieldFixes.reduce((s, f) => s + (f.totalVINs || 0), 0).toLocaleString()}
                  </p>
                  <p className="text-xs text-gray-400">Total VINs (portal)</p>
                </div>
                <div>
                  <p className="text-xl font-bold tabular-nums">
                    {fieldFixes.reduce((s, f) => s + (f.completedVINs || 0), 0).toLocaleString()}
                  </p>
                  <p className="text-xs text-gray-400">Completed VINs (portal)</p>
                </div>
              </div>
            </div>
            <CircularProgress
              value={
                (() => {
                  const t = fieldFixes.reduce((s, f) => s + (f.totalVINs || 0), 0);
                  const c = fieldFixes.reduce((s, f) => s + (f.completedVINs || 0), 0);
                  return t > 0 ? Math.round((c / t) * 100) : 0;
                })()
              }
              color="#22c55e"
            />
          </CardContent>
        </Card>
        <Card className="shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500 mb-1">FF &lt; 30% Budget Consumption</p>
              <div className="flex items-baseline gap-2 mt-2">
                <ExternalBadge label="consumption rules API" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 h-[320px]">
        {/* Budget Consumption Status */}
        <Card className="shadow-sm flex flex-col h-full overflow-hidden">
          <CardHeader className="pb-2 border-b">
            <div className="flex justify-between items-center">
              <CardTitle className="text-sm font-bold">Budget Consumption Status</CardTitle>
              <Button variant="ghost" size="icon" className="h-6 w-6"><MoreHorizontal className="h-4 w-4" /></Button>
            </div>
          </CardHeader>
          <CardContent className="p-4 flex-1 overflow-auto space-y-6">
            {fieldFixes.slice(0, 2).map((ff, bi) => (
              <div key={ff.id ?? `budget-cons-${bi}`} className="space-y-2">
                <div className="flex justify-between text-xs gap-2">
                  <span className="font-bold text-gray-700 truncate">{ff.cftNumber ?? ff.qmCode ?? ff.name}</span>
                  <span className="text-gray-500 shrink-0">
                    Planned (portal): parts {ff.plannedOemPartsCost != null ? `¥${Number(ff.plannedOemPartsCost).toLocaleString()}` : "—"} ·{" "}
                    <ExternalBadge label="live consumption" />
                  </span>
                </div>
                <div className="space-y-1.5 text-[10px] text-gray-500">
                  <div className="flex items-center gap-2"><div className="w-12 text-right">Parts</div><div className="h-1.5 flex-1 bg-gray-100 rounded-full flex items-center justify-center text-[9px] text-amber-800">EXTERNAL</div></div>
                  <div className="flex items-center gap-2"><div className="w-12 text-right">Labor</div><div className="h-1.5 flex-1 bg-gray-100 rounded-full flex items-center justify-center text-[9px] text-amber-800">EXTERNAL</div></div>
                  <div className="flex items-center gap-2"><div className="w-12 text-right">L&T</div><div className="h-1.5 flex-1 bg-gray-100 rounded-full flex items-center justify-center text-[9px] text-amber-800">EXTERNAL</div></div>
                  <div className="flex items-center gap-2"><div className="w-12 text-right">Other</div><div className="h-1.5 flex-1 bg-gray-100 rounded-full flex items-center justify-center text-[9px] text-amber-800">EXTERNAL</div></div>
                </div>
              </div>
            ))}
            {fieldFixes.length === 0 && (
              <p className="text-sm text-gray-500">No field fixes to show.</p>
            )}
          </CardContent>
        </Card>

        {/* Market Budget Consumption */}
        <Card className="shadow-sm flex flex-col h-full overflow-hidden">
          <CardHeader className="pb-2 border-b space-y-1">
            <div className="flex justify-between items-center">
              <CardTitle className="text-sm font-bold">Market Budget Consumption</CardTitle>
              <Button variant="ghost" size="icon" className="h-6 w-6"><MoreHorizontal className="h-4 w-4" /></Button>
            </div>
            <p className="text-[10px] text-gray-500 flex flex-wrap items-center gap-1">
              Treemap is illustrative; regional spend from finance / market systems — <ExternalBadge label="market API" />
            </p>
          </CardHeader>
          <CardContent className="p-0 flex flex-col flex-1 relative min-h-[260px]">
            <div className="relative mx-4 mt-4 h-[220px] w-[calc(100%-2rem)]">
              <ResponsiveContainer width="100%" height={220}>
                <Treemap
                  data={treemapData}
                  dataKey="size"
                  aspectRatio={4 / 3}
                  stroke="#fff"
                  fill="#4ade80"
                  isAnimationActive={false}
                />
              </ResponsiveContainer>
              <div className="absolute inset-0 pointer-events-none p-2 text-white font-bold text-xs uppercase overflow-hidden">
                <div className="absolute top-2 left-2">APAC</div>
                <div className="absolute top-1/2 left-1/2">EMEA</div>
                <div className="absolute top-2 right-4 text-red-100">NAFTA</div>
              </div>
            </div>
            <div className="px-4 pb-3 pt-1 flex flex-wrap justify-between items-center gap-2 text-[10px] text-gray-500">
              <span>Block size = consumption value</span>
              <div className="flex gap-2 items-center">
                <span>Color = risk level:</span>
                <span className="flex items-center gap-1"><div className="w-2 h-2 bg-green-400" /> &lt; 50%</span>
                <span className="flex items-center gap-1"><div className="w-2 h-2 bg-orange-300" /> 50-80%</span>
                <span className="flex items-center gap-1"><div className="w-2 h-2 bg-red-400" /> 80-100%</span>
                <span className="flex items-center gap-1"><div className="w-2 h-2 bg-red-600" /> &gt; 100%</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Budget Overview List */}
      <Card className="shadow-sm overflow-hidden">
        <CardHeader className="pb-2 flex flex-row items-center justify-between border-b bg-gray-50 py-3 px-4">
          <CardTitle className="text-sm font-bold">Budget Overview List</CardTitle>
          <Button variant="ghost" size="icon" className="h-6 w-6"><ChevronDown className="h-4 w-4" /></Button>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="std-data-table w-full text-xs text-left min-w-[800px]">
            <thead>
              <tr>
                <th className="font-medium">CFT Number</th>
                <th className="font-medium">Name</th>
                <th className="font-medium">Release Date</th>
                <th className="font-medium">Elapsed Months</th>
                <th className="text-center font-medium" colSpan={5}>
                  Budget Allocated
                </th>
                <th className="text-center font-medium" colSpan={5}>
                  Budget Consumed
                </th>
                <th className="font-medium">Variance</th>
              </tr>
              <tr className="border-b border-[#E7E7E7]">
                <th colSpan={4} />
                <th className="border-l border-[#E7E7E7]">Part</th>
                <th>Labor</th>
                <th>L&T</th>
                <th>Service</th>
                <th>Total</th>
                <th className="border-l border-[#E7E7E7]">Part</th>
                <th>Labor</th>
                <th>L&T</th>
                <th>Service</th>
                <th>Total</th>
                <th className="border-l border-[#E7E7E7]" />
              </tr>
            </thead>
            <tbody>
              {fieldFixes.slice(0, 12).map((ff, bi) => (
                <tr key={ff.id ?? `budget-overview-${bi}`}>
                  <td className="font-semibold text-[#364153]">{ff.cftNumber ?? ff.qmCode ?? "—"}</td>
                  <td className="max-w-[160px] truncate">{ff.name ?? "—"}</td>
                  <td>{formatQmDate(ff.qmReleaseDate)}</td>
                  <td>{elapsedMonthsLabel(ff.qmReleaseDate)}</td>
                  <td className="border-l border-[#E7E7E7]"><ExternalBadge label="allocated" /></td>
                  <td><ExternalBadge label="allocated" /></td>
                  <td><ExternalBadge label="allocated" /></td>
                  <td><ExternalBadge label="allocated" /></td>
                  <td><ExternalBadge label="allocated" /></td>
                  <td className="border-l border-[#E7E7E7]"><ExternalBadge label="consumed" /></td>
                  <td><ExternalBadge label="consumed" /></td>
                  <td><ExternalBadge label="consumed" /></td>
                  <td><ExternalBadge label="consumed" /></td>
                  <td><ExternalBadge label="consumed" /></td>
                  <td className="border-l border-[#E7E7E7]"><ExternalBadge label="variance" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

// 2. Parts Details
export function PartsDetailsWidget({ fieldFixes = [] }: { fieldFixes?: FieldFix[] }) {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2">
      <p className="text-xs text-gray-600 flex flex-wrap items-center gap-2">
        Parts shipment and consumption quantities from warehouse / logistics systems are <ExternalBadge label="parts & logistics API" />.
      </p>
      {/* Top Cards row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500 mb-1">Parts Consumption</p>
              <div className="flex gap-4 mt-2">
                <ExternalBadge label="warehouse" />
              </div>
            </div>
            <CircularProgress value={75} color="#ef4444" />
          </CardContent>
        </Card>
        <Card className="shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500 mb-1">Parts Shipment</p>
              <div className="flex gap-4 mt-2">
                <ExternalBadge label="shipment" />
              </div>
            </div>
            <CircularProgress value={35} color="#f97316" />
          </CardContent>
        </Card>
        <Card className="shadow-sm">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-gray-500 mb-1">VIN Completion</p>
              <div className="flex gap-4 mt-2">
                <div>
                  <p className="text-xl font-bold tabular-nums">
                    {fieldFixes.reduce((s, f) => s + (f.totalVINs || 0), 0).toLocaleString()}
                  </p>
                  <p className="text-xs text-gray-400">Total VINs (portal)</p>
                </div>
                <div>
                  <p className="text-xl font-bold tabular-nums">
                    {fieldFixes.reduce((s, f) => s + (f.completedVINs || 0), 0).toLocaleString()}
                  </p>
                  <p className="text-xs text-gray-400">Completed (portal)</p>
                </div>
              </div>
            </div>
            <CircularProgress
              value={
                (() => {
                  const t = fieldFixes.reduce((s, f) => s + (f.totalVINs || 0), 0);
                  const c = fieldFixes.reduce((s, f) => s + (f.completedVINs || 0), 0);
                  return t > 0 ? Math.round((c / t) * 100) : 0;
                })()
              }
              color="#22c55e"
            />
          </CardContent>
        </Card>
      </div>

      {/* Parts Overview List */}
      <Card className="shadow-sm overflow-hidden mt-6">
        <CardHeader className="pb-2 flex flex-row items-center justify-between border-b bg-gray-50 py-3 px-4">
          <CardTitle className="text-sm font-bold">Parts Overview List</CardTitle>
          <Button variant="ghost" size="icon" className="h-6 w-6"><MoreHorizontal className="h-4 w-4" /></Button>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <table className="std-data-table w-full text-xs text-left min-w-[800px]">
            <thead>
              <tr>
                <th className="font-medium">CFT Number</th>
                <th className="font-medium">Name</th>
                <th className="font-medium">Release Date</th>
                <th className="font-medium">Elapsed Months</th>
                <th className="text-center font-medium" colSpan={4}>
                  Parts Allocated
                </th>
                <th className="text-center font-medium">Parts Consumed</th>
              </tr>
              <tr className="border-b border-[#E7E7E7]">
                <th colSpan={4} />
                <th className="border-l border-[#E7E7E7]">Total Possible Qty</th>
                <th>Orders Cancelled Qty</th>
                <th>Allocated Qty</th>
                <th>Total Shipment</th>
                <th className="border-l border-[#E7E7E7]" />
              </tr>
            </thead>
            <tbody>
              {fieldFixes.slice(0, 12).map((ff, bi) => (
                <tr key={ff.id ?? `parts-overview-${bi}`}>
                  <td className="font-semibold text-[#364153]">{ff.cftNumber ?? ff.qmCode ?? "—"}</td>
                  <td className="max-w-[160px] truncate">{ff.name ?? "—"}</td>
                  <td>{formatQmDate(ff.qmReleaseDate)}</td>
                  <td>{elapsedMonthsLabel(ff.qmReleaseDate)}</td>
                  <td className="border-l border-[#E7E7E7]"><ExternalBadge label="qty" /></td>
                  <td><ExternalBadge label="qty" /></td>
                  <td><ExternalBadge label="qty" /></td>
                  <td><ExternalBadge label="qty" /></td>
                  <td className="border-l border-[#E7E7E7]"><ExternalBadge label="qty" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

// 3. Field Fix Preparation Status
export function FieldFixPreparationStatusWidget({ fieldFixes: _fieldFixes = [] }: { fieldFixes?: FieldFix[] }) {
  const chartData = [
    { name: 'Feb', completed: 15, pending: 10, line: 120 },
    { name: 'Mar', completed: 12, pending: 15, line: 180 },
    { name: 'Apr', completed: 18, pending: 12, line: 140 },
    { name: 'May', completed: 25, pending: 5, line: 100 },
    { name: 'Jun', completed: 14, pending: 20, line: 220 },
    { name: 'Jul', completed: 20, pending: 10, line: 150 },
    { name: 'Aug', completed: 15, pending: 15, line: 190 },
    { name: 'Sep', completed: 22, pending: 8, line: 130 },
  ];

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2">
      <p className="text-xs text-gray-600 flex flex-wrap items-center gap-2">
        Illustrative monthly / lead-time views. Connect program analytics for production charts —{" "}
        <ExternalBadge label="analytics API" />.
      </p>
      <div className="flex gap-4 border-b">
        <button type="button" className="px-4 py-2 font-semibold text-sm text-[#D80C0C] border-b-2 border-[#D80C0C]">Monthly</button>
        <button type="button" className="px-4 py-2 font-semibold text-sm text-gray-500">Yearly</button>
      </div>
      
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 h-[400px]">
        {/* Completed Field Fixes Overview */}
        <Card className="shadow-sm flex flex-col h-full">
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-bold">Completed Field Fixes Overview</CardTitle>
            <Button variant="ghost" size="icon" className="h-6 w-6"><MoreHorizontal className="h-4 w-4" /></Button>
          </CardHeader>
          <CardContent className="flex-1 min-h-0 pt-4">
            <div className="h-[300px] w-full min-h-[200px]">
              <ResponsiveContainer width="100%" height={300}>
              <BarChart data={chartData} margin={{ left: -20, right: 10, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" fontSize={12} tickLine={false} axisLine={false} dy={10} />
                <YAxis fontSize={12} tickLine={false} axisLine={false} />
                <RechartsTooltip />
                <Legend iconType="circle" wrapperStyle={{ bottom: 0 }} />
                <Bar dataKey="completed" stackId="a" fill="#fcd34d" name="Completed Items" radius={[0, 0, 4, 4]} barSize={20} />
                <Bar dataKey="pending" stackId="a" fill="#e5e7eb" name="Pending Items" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Lead Time Status */}
        <Card className="shadow-sm flex flex-col h-full">
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-bold">Lead Time Status</CardTitle>
            <Button variant="ghost" size="icon" className="h-6 w-6"><MoreHorizontal className="h-4 w-4" /></Button>
          </CardHeader>
          <CardContent className="flex-1 min-h-0 pt-4">
            <div className="h-[300px] w-full min-h-[200px]">
              <ResponsiveContainer width="100%" height={300}>
              <LineChart data={chartData} margin={{ left: -20, right: 10, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" fontSize={12} tickLine={false} axisLine={false} dy={10} />
                <YAxis fontSize={12} tickLine={false} axisLine={false} />
                <RechartsTooltip />
                <ReferenceLine y={140} stroke="#ef4444" strokeDasharray="3 3" label={{ position: 'insideTopRight', value: 'Target: 140 days', fill: '#ef4444', fontSize: 10 }} />
                <Line type="linear" dataKey="line" stroke="#3b82f6" strokeWidth={2} dot={{ r: 4, fill: '#ef4444', strokeWidth: 0 }} name="Lead Time" />
                <Legend
                  wrapperStyle={{ bottom: 0 }}
                  verticalAlign="bottom"
                  content={() => (
                    <div className="flex justify-center gap-4 text-[10px] text-gray-500 mt-2">
                      <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-red-500" /> Lead Time</span>
                      <span className="flex items-center gap-1"><div className="w-4 h-0.5 bg-red-500 border-dashed border-b border-white" /> Target line</span>
                      <div className="h-4 w-px bg-gray-300 mx-2"></div>
                      <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-blue-500" /> Below Target</span>
                      <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-green-500" /> Near Target</span>
                      <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-red-500" /> Above Target</span>
                    </div>
                  )}
                />
              </LineChart>
            </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function campaignBadgeClass(ct: FieldFix["campaignType"] | undefined) {
  if (ct === "Recall") return "bg-[#449762] text-white hover:brightness-95";
  if (ct === "Service") return "bg-[#C75555] text-white hover:brightness-95";
  return "bg-[#D7DEE8] text-[#364153] hover:brightness-95";
}

function wscChips(wsc?: string) {
  if (!wsc?.trim()) return "—";
  const parts = wsc.split(/[,;]/).map((s) => s.trim()).filter(Boolean).slice(0, 4);
  return (
    <div className="flex max-w-[140px] flex-wrap gap-1">
      {parts.map((p) => (
        <span key={p} className={tagWscChipClass}>
          {p}
        </span>
      ))}
    </div>
  );
}

// 4. Global Bottom Field Fix List Table
export function FieldFixListWidget({
  fieldFixes = [],
  onViewAll,
}: {
  fieldFixes?: FieldFix[];
  onViewAll?: () => void;
}) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return fieldFixes;
    return fieldFixes.filter(
      (f) =>
        (f.name || "").toLowerCase().includes(s) ||
        (f.wscCode || "").toLowerCase().includes(s) ||
        (f.cftNumber || "").toLowerCase().includes(s) ||
        (f.qmCode || "").toLowerCase().includes(s),
    );
  }, [fieldFixes, q]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageSafe = Math.min(page, totalPages);
  const slice = filtered.slice((pageSafe - 1) * pageSize, pageSafe * pageSize);

  return (
    <Card className="shadow-sm mt-6 border-slate-100">
      <CardHeader className="pb-4 border-b flex flex-row items-center justify-between bg-white px-4 py-3">
        <CardTitle className="text-base font-bold">Field Fix List</CardTitle>
        <Button
          type="button"
          variant="ghost"
          className="text-sm font-semibold text-[#6A7282] flex items-center hover:bg-[#F5F6F8]"
          onClick={onViewAll}
        >
          View All <ArrowRight className="ml-1 w-4 h-4" />
        </Button>
      </CardHeader>
      <div className="p-4 bg-gray-50 flex flex-col md:flex-row gap-4 items-center justify-between border-b">
        <div className="relative w-full max-w-sm">
          <Input
            placeholder="Search by Field Fix Name..."
            className="pl-4 h-9 w-full bg-white"
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
          />
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          <Button type="button" variant="outline" size="icon" className="h-9 w-9 bg-white" disabled title="Filters — external">
            <Filter className="h-4 w-4" />
          </Button>
          <Button type="button" variant="outline" className="h-9 bg-white" onClick={() => { setQ(""); setPage(1); }}>
            Clear
          </Button>
          <Button type="button" variant="outline" className="h-9 flex items-center px-4 font-semibold" disabled title="Report export — external">
            <Download className="mr-2 h-4 w-4" /> Report
          </Button>
        </div>
      </div>
      <CardContent className="p-0 overflow-x-auto min-h-[300px]">
        <table className="std-data-table w-full text-xs text-left min-w-[1000px]">
          <thead>
            <tr>
              <th className="font-medium">Priority Sync Status</th>
              <th className="font-medium">Field Fix Name</th>
              <th className="font-medium">Field Fix Type</th>
              <th className="font-medium">Release Date (QM)</th>
              <th className="font-medium">Release Date (CS)</th>
              <th className="font-medium">CFT No.</th>
              <th className="font-medium">WSC Code</th>
              <th className="font-medium">Country</th>
              <th className="font-medium">Region</th>
              <th className="font-medium">VIN Affected</th>
            </tr>
          </thead>
          <tbody>
            {slice.map((ff, rowIdx) => (
              <tr key={ff.id ?? `ff-row-${rowIdx}`}>
                <td>
                  {ff.falconSynced === true ? (
                    <span className={cn(fieldFixTableTagClass, tagPalette.completed, "gap-1")}>
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#449762]" aria-hidden />
                      Synced
                    </span>
                  ) : ff.falconSynced === false ? (
                    <span className={cn(fieldFixTableTagClass, tagPalette.inProgress, "gap-1")}>
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600" aria-hidden />
                      Pending
                    </span>
                  ) : (
                    <ExternalBadge label="Falcon sync" />
                  )}
                </td>
                <td className="font-semibold text-blue-600 max-w-[200px] truncate">{ff.name || "—"}</td>
                <td>
                  <Badge className={`rounded-sm border-0 px-2 shadow-none ${campaignBadgeClass(ff.campaignType)}`}>
                    {ff.campaignType}
                  </Badge>
                </td>
                <td>{formatQmDate(ff.qmReleaseDate)}</td>
                <td>{ff.csReleaseDate ? formatQmDate(ff.csReleaseDate) : <ExternalBadge label="CS API" />}</td>
                <td>{ff.cftNumber ?? "—"}</td>
                <td>{wscChips(ff.wscCode)}</td>
                <td className="max-w-[100px] truncate text-[10px] leading-tight text-[#6A7282]">
                  {ff.countryName ?? <ExternalBadge label="master" />}
                </td>
                <td className="max-w-[100px] truncate text-[10px] leading-tight text-[#6A7282]">
                  {ff.regionCenter ?? ff.regionCode ?? <ExternalBadge label="master" />}
                </td>
                <td className="font-semibold tabular-nums">{(ff.totalVINs ?? 0).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <div className="px-4 py-10 text-center text-sm text-gray-500">No field fixes match.</div>
        )}
        <div className="px-4 py-3 border-t flex flex-col sm:flex-row justify-between items-center gap-2 text-xs text-gray-500 bg-white">
          <span>
            Showing {filtered.length === 0 ? 0 : (pageSafe - 1) * pageSize + 1}–{Math.min(pageSafe * pageSize, filtered.length)} of{" "}
            {filtered.length}
          </span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="icon" className="h-6 w-6" disabled={pageSafe <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <ChevronLeft className="h-3 w-3" />
            </Button>
            <span className="tabular-nums">
              {pageSafe} / {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-6 w-6"
              disabled={pageSafe >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              <ChevronRight className="h-3 w-3" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
