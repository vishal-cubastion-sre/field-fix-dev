import { useState, useMemo, Fragment } from "react";
import type { FieldFix } from "../../App";
import type { FieldFixPart } from "../../../lib/api";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Badge } from "../ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { CheckCircle2, ChevronDown, ChevronRight, FileText, Loader2, Package, Wrench } from "lucide-react";
import { cn } from "../ui/utils";
import type { WorkProcedure } from "./WorkProceduresTable";
import { groupPartsIntoKitGroups } from "./groupPartsIntoKitGroups";
import { useFieldFixPartDescriptions } from "../../../hooks/useFieldFixPartDescriptions";

export function FieldFixPartsPanel({
  fieldFix,
  parts,
  partsLoading,
  procedures,
}: {
  fieldFix: FieldFix;
  parts: FieldFixPart[];
  partsLoading: boolean;
  procedures: WorkProcedure[];
}) {
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const [partsSearch, setPartsSearch] = useState("");
  const { resolveDescription } = useFieldFixPartDescriptions(fieldFix.cftNumber);

  const kitGroups = useMemo(() => groupPartsIntoKitGroups(parts), [parts]);

  const filteredKitGroups = useMemo(() => {
    const q = partsSearch.trim().toLowerCase();
    if (!q) return kitGroups;
    return kitGroups.filter(
      (g) =>
        g.kit.part_number.toLowerCase().includes(q) ||
        resolveDescription(g.kit).toLowerCase().includes(q) ||
        g.children.some(
          (c) =>
            c.part_number.toLowerCase().includes(q) ||
            resolveDescription(c).toLowerCase().includes(q),
        ),
    );
  }, [kitGroups, partsSearch, resolveDescription]);

  const totalKitParts = kitGroups.length;
  const focKitParts = kitGroups.filter((g) => g.kit.order_type === "FOC").length;
  const billableKitParts = kitGroups.filter((g) => g.kit.order_type === "Billable").length;

  const toggleRow = (id: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-6">
      {!fieldFix.partsNotApplicable && (
        <div className="grid grid-cols-3 gap-4">
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-col">
              <p className="text-xs text-slate-500 font-medium">Total Kit Parts</p>
              <p className="text-2xl font-bold text-slate-900">{totalKitParts}</p>
            </div>
            <div className="ml-auto w-9 h-9 rounded-full bg-red-50 flex items-center justify-center">
              <Package className="h-4 w-4 text-[#D80C0C]" />
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-col">
              <p className="text-xs text-slate-500 font-medium">FOC Kit Parts</p>
              <p className="text-2xl font-bold text-slate-900">{focKitParts}</p>
            </div>
            <div className="ml-auto w-9 h-9 rounded-full bg-red-50 flex items-center justify-center">
              <Package className="h-4 w-4 text-[#D80C0C]" />
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-col">
              <p className="text-xs text-slate-500 font-medium">Billable Kit Parts</p>
              <p className="text-2xl font-bold text-slate-900">{billableKitParts}</p>
            </div>
            <div className="ml-auto w-9 h-9 rounded-full bg-red-50 flex items-center justify-center">
              <FileText className="h-4 w-4 text-[#D80C0C]" />
            </div>
          </div>
        </div>
      )}

      {fieldFix.partsNotApplicable ? (
        <Card className="border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <CardContent className="p-0">
            <div className="flex flex-col items-center justify-center py-12 text-slate-500">
              <CheckCircle2 className="h-10 w-10 text-green-500 mb-2" />
              <p className="text-sm font-medium">Parts Not Applicable</p>
            </div>
          </CardContent>
        </Card>
      ) : partsLoading ? null : parts.length === 0 ? (
        <Card className="border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <CardContent className="p-0">
            <div className="flex flex-col items-center justify-center py-12 text-slate-500">
              <Wrench className="h-10 w-10 mb-2 opacity-50" />
              <p className="text-sm">No parts recorded</p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <p className="text-sm font-semibold text-slate-800">Kit parts &amp; components</p>
            <Input
              type="search"
              placeholder="Search kit or part number…"
              value={partsSearch}
              onChange={(e) => setPartsSearch(e.target.value)}
              className="max-w-sm h-9 text-sm"
            />
          </div>
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="w-10" />
                  <th className="px-4 py-3 text-left font-semibold text-slate-600">Kit Part Number</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-600">Description</th>
                  <th className="px-4 py-3 text-center font-semibold text-slate-600">Units</th>
                  <th className="px-4 py-3 text-center font-semibold text-slate-600">No. of Parts</th>
                  <th className="px-4 py-3 text-center font-semibold text-slate-600">Order Type</th>
                  <th className="px-4 py-3 text-center font-semibold text-slate-600">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredKitGroups.map(({ kit: p, children }) => {
                  const isExpanded = expandedRows.has(p.id);
                  const hasChildren = children.length > 0;
                  const kitDesc = resolveDescription(p);
                  return (
                    <Fragment key={p.id}>
                      <tr
                        className={cn(
                          "transition-colors",
                          hasChildren && "hover:bg-slate-50/50 cursor-pointer",
                          isExpanded && "bg-red-50/50 border-l-4 border-l-[#D80C0C]",
                          !hasChildren && "hover:bg-slate-50/30",
                        )}
                        onClick={() => hasChildren && toggleRow(p.id)}
                      >
                        <td className="pl-3 pr-1 py-3 text-slate-400 align-middle">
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
                        <td className="px-4 py-3 font-mono font-semibold text-slate-800">{p.part_number}</td>
                        <td
                          className="px-4 py-3 text-slate-700 max-w-[240px] line-clamp-2 break-words"
                          title={kitDesc !== "—" ? kitDesc : undefined}
                        >
                          {kitDesc}
                        </td>
                        <td className="px-4 py-3 text-center font-medium text-slate-800">{p.quantity_per_vin}</td>
                        <td className="px-4 py-3 text-center font-medium text-slate-800 tabular-nums">
                          {children.length}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <Badge
                            className={cn(
                              "text-xs font-semibold border-0",
                              p.order_type === "Billable"
                                ? "bg-blue-50 text-blue-700"
                                : "bg-emerald-50 text-emerald-700",
                            )}
                          >
                            {p.order_type}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-center text-slate-600">{p.source_of_supply || "Direct"}</td>
                      </tr>
                      {isExpanded && hasChildren && (
                        <tr>
                          <td colSpan={7} className="bg-red-50/30 px-0 py-0 border-t border-red-100">
                            <div className="mx-4 mb-4 mt-1 rounded-lg border border-slate-200 bg-white overflow-hidden shadow-sm">
                              <table className="w-full text-sm">
                                <thead className="bg-slate-50/90 border-b border-slate-100">
                                  <tr>
                                    <th className="px-4 py-2.5 text-left font-semibold text-slate-600 text-xs">
                                      Part Number
                                    </th>
                                    <th className="px-4 py-2.5 text-left font-semibold text-slate-600 text-xs">
                                      Description
                                    </th>
                                    <th className="px-4 py-2.5 text-right font-semibold text-slate-600 text-xs">
                                      Units
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {children.map((c) => (
                                    <tr key={c.id} className="hover:bg-slate-50/60">
                                      <td className="px-4 py-2.5 font-mono text-slate-800">{c.part_number}</td>
                                      <td className="px-4 py-2.5 text-slate-700">{resolveDescription(c)}</td>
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
            {filteredKitGroups.length === 0 && (
              <div className="px-4 py-8 text-center text-sm text-slate-500">No parts match your search.</div>
            )}
          </div>
        </div>
      )}

      {procedures.length > 0 && (
        <Card className="border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <CardHeader className="bg-slate-50/50 border-b border-slate-100 py-4">
            <CardTitle className="text-base font-bold text-slate-900">Work Procedures</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <table className="std-data-table w-full text-sm">
              <thead>
                <tr>
                  <th className="w-16 text-left font-medium">Step</th>
                  <th className="text-left font-medium">Description</th>
                  <th className="text-right font-medium">Labor (hrs)</th>
                </tr>
              </thead>
              <tbody>
                {procedures.map((p, i) => (
                  <tr key={p.id || i}>
                    <td className="font-medium text-[#6A7282]">{i + 1}</td>
                    <td>{p.description || "—"}</td>
                    <td className="text-right font-medium">{Number(p.laborTime || 0).toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
