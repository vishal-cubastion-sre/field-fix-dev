import { Info } from "lucide-react";

export interface MappedRegionChip {
    id: string;
    name?: string;
    code?: string;
}

export interface SegmentRegionReadonlyCardsProps {
    segmentCode: string;
    /** WSC market buckets or legacy country chips — code gen coverage. */
    countryCoverage: MappedRegionChip[];
}

export function SegmentRegionReadonlyCards({
    segmentCode,
    countryCoverage,
}: SegmentRegionReadonlyCardsProps) {
    const n = countryCoverage.length;
    const countryHelper =
        n > 0
            ? `${n} ${n === 1 ? "market" : "markets"} selected`
            : "Select WSC markets above";

    const cardShell = "rounded-lg border border-slate-200 bg-white p-4";

    const infoIconClass = "h-3.5 w-3.5 shrink-0 text-slate-400";

    return (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(18rem,1fr)_minmax(0,2fr)] md:gap-4">
            <div className={cardShell}>
                <div className="mb-3 flex items-center justify-between gap-3">
                    <span className="shrink-0 text-sm font-medium text-[#6A7282]">Segment Code</span>
                    <div className="flex shrink-0 items-center gap-1.5 text-[10px] font-medium text-slate-500 whitespace-nowrap">
                        <Info className={infoIconClass} aria-hidden />
                        <span>Based on selected vehicle model</span>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    {segmentCode ? (
                        <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-[8px] py-[4px] font-mono text-sm font-semibold text-slate-700">
                            {segmentCode}
                        </span>
                    ) : (
                        <span className="text-xs font-medium text-slate-400">—</span>
                    )}
                </div>
            </div>

            <div className={cardShell}>
                <div className="mb-3 flex items-center justify-between gap-3">
                    <span className="shrink-0 text-sm font-medium text-[#6A7282]">WSC markets</span>
                    <div className="flex min-w-0 items-center justify-end gap-1.5 text-right text-[10px] font-medium text-slate-500 whitespace-nowrap">
                        <Info className={infoIconClass} aria-hidden />
                        <span>{countryHelper}</span>
                    </div>
                </div>
                <div className="flex min-h-9 flex-wrap items-center gap-2">
                    {countryCoverage.length === 0 ? (
                        <span className="text-xs font-medium text-slate-400">No WSC markets selected yet</span>
                    ) : (
                        countryCoverage.map((c) => {
                            const codeSuffix =
                                c.code != null && c.code !== "" ? ` (${c.code})` : "";
                            return (
                                <span
                                    key={c.id}
                                    className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-[8px] py-[4px] font-mono text-sm font-semibold text-slate-700"
                                >
                                    {c.name}
                                    {codeSuffix}
                                </span>
                            );
                        })
                    )}
                </div>
            </div>
        </div>
    );
}
