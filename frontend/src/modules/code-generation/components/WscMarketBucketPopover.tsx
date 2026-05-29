import React, { useEffect, useMemo, useState } from "react";
import type { WscMarketBucket } from "../../../lib/api";
import { Button } from "../../../app/components/ui/button";
import { Input } from "../../../app/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "../../../app/components/ui/popover";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "../../../app/components/ui/utils";

export interface WscMarketBucketPopoverProps {
    buckets: WscMarketBucket[];
    /** Selected BRD bucket codes, e.g. C10, C14, C00 */
    selectedBucketCodes: string[];
    onToggleBucket: (bucketCode: string) => void;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    frameClassName: string;
    triggerButtonClassName: string;
    placeholder: string;
    summaryText: string;
}

export function WscMarketBucketPopover({
    buckets,
    selectedBucketCodes,
    onToggleBucket,
    open,
    onOpenChange,
    frameClassName,
    triggerButtonClassName,
    placeholder,
    summaryText,
}: WscMarketBucketPopoverProps) {
    const [query, setQuery] = useState("");

    useEffect(() => {
        if (!open) setQuery("");
    }, [open]);

    const sorted = useMemo(
        () => [...buckets].sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code)),
        [buckets]
    );

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return sorted;
        return sorted.filter(
            (b) =>
                b.code.toLowerCase().includes(q) ||
                b.name.toLowerCase().includes(q)
        );
    }, [sorted, query]);

    return (
        <Popover open={open} onOpenChange={onOpenChange}>
            <div className={frameClassName}>
                <PopoverTrigger asChild>
                    <button type="button" className={triggerButtonClassName}>
                        <span
                            className={cn(
                                "truncate min-w-0 text-left font-medium",
                                !summaryText ? "text-[#667085]" : "text-[#344054]"
                            )}
                        >
                            {summaryText || placeholder}
                        </span>
                        <ChevronDown className="h-4 w-4 shrink-0 text-[#475467] opacity-100" />
                    </button>
                </PopoverTrigger>
            </div>
            <PopoverContent
                align="start"
                side="bottom"
                sideOffset={6}
                className="flex w-[min(100vw-1.5rem,28rem)] max-h-[min(70vh,420px)] flex-col overflow-hidden rounded-xl border-2 border-solid border-slate-200 bg-white p-0 shadow-lg"
                onCloseAutoFocus={(e) => e.preventDefault()}
            >
                <div className="border-b border-slate-100 px-3 py-2.5">
                    <Input
                        placeholder="Search WSC code or market…"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        className="h-9 border-slate-200 text-sm"
                    />
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
                    {filtered.length === 0 ? (
                        <p className="py-6 text-center text-sm text-slate-500">No markets match.</p>
                    ) : (
                        <div className="grid grid-cols-1 gap-y-2 sm:grid-cols-2 sm:gap-x-4">
                            {filtered.map((b) => {
                                const isSelected = selectedBucketCodes.includes(b.code);
                                return (
                                    <label
                                        key={b.code}
                                        htmlFor={`cg-wsc-bucket-${b.code}`}
                                        className="!mb-0 !flex w-full min-w-0 !cursor-pointer !items-center gap-3 rounded-md py-0.5 font-normal hover:bg-slate-50"
                                    >
                                        <div className="relative flex h-5 w-5 shrink-0 items-center justify-center">
                                            <input
                                                id={`cg-wsc-bucket-${b.code}`}
                                                type="checkbox"
                                                checked={isSelected}
                                                onChange={() => onToggleBucket(b.code)}
                                                className="peer h-5 w-5 cursor-pointer appearance-none rounded border-2 border-[#E7E7E7] bg-white transition-colors checked:border-[#D80C0C]"
                                            />
                                            <Check
                                                className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 text-[#D80C0C] opacity-0 peer-checked:opacity-100"
                                                strokeWidth={3}
                                                aria-hidden
                                            />
                                        </div>
                                        <span className="min-w-0 flex-1 text-sm font-normal leading-snug text-gray-700">
                                            <span className="font-semibold text-slate-800">{b.name}</span>
                                            <span className="font-mono text-slate-500"> ({b.code})</span>
                                        </span>
                                    </label>
                                );
                            })}
                        </div>
                    )}
                </div>
                <div className="flex justify-end border-t border-slate-100 bg-white px-3 py-2.5">
                    <Button
                        type="button"
                        variant="outline"
                        className="h-9 !border-[#D80C0C] !bg-white px-6 font-semibold !text-[#D80C0C] hover:!bg-red-50"
                        onClick={() => onOpenChange(false)}
                    >
                        Done
                    </Button>
                </div>
            </PopoverContent>
        </Popover>
    );
}
