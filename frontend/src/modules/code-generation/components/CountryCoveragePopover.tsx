import React, { useEffect, useMemo, useState } from "react";
import type { Country, Region } from "../../../lib/api";
import { Button } from "../../../app/components/ui/button";
import { Input } from "../../../app/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "../../../app/components/ui/popover";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "../../../app/components/ui/utils";

export interface CountryCoveragePopoverProps {
    countries: Country[];
    regions: Region[];
    selectedCountryIds: string[];
    onToggleCountry: (countryId: string) => void;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** Outer bordered frame (e.g. CG_FIELD_FRAME / CG_EMBED_FIELD_FRAME) */
    frameClassName: string;
    /** Inner trigger button classes */
    triggerButtonClassName: string;
    placeholder: string;
    summaryText: string;
}

export function CountryCoveragePopover({
    countries,
    regions,
    selectedCountryIds,
    onToggleCountry,
    open,
    onOpenChange,
    frameClassName,
    triggerButtonClassName,
    placeholder,
    summaryText,
}: CountryCoveragePopoverProps) {
    const [query, setQuery] = useState("");

    useEffect(() => {
        if (!open) setQuery("");
    }, [open]);

    const filteredCountries = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return countries;
        return countries.filter(
            (c) =>
                c.name.toLowerCase().includes(q) ||
                c.code.toLowerCase().includes(q)
        );
    }, [countries, query]);

    const countriesByRegion = useMemo(() => {
        return filteredCountries.reduce((acc: Record<string, Country[]>, country: Country) => {
            const regionId = country.region_id;
            if (!acc[regionId]) acc[regionId] = [];
            acc[regionId].push(country);
            return acc;
        }, {} as Record<string, Country[]>);
    }, [filteredCountries]);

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
                className="flex w-[min(100vw-1.5rem,32rem)] max-h-[min(70vh,520px)] flex-col overflow-hidden rounded-xl border-2 border-solid border-slate-200 bg-white p-0 shadow-lg"
                onCloseAutoFocus={(e) => e.preventDefault()}
            >
                <div className="border-b border-slate-100 px-3 py-2.5">
                    <Input
                        placeholder="Search country or code…"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        className="h-9 border-slate-200 text-sm"
                    />
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
                    {Object.keys(countriesByRegion).length === 0 ? (
                        <p className="py-6 text-center text-sm text-slate-500">No countries match.</p>
                    ) : (
                        <div className="space-y-5">
                            {Object.entries(countriesByRegion).map(([regionId, regionCountries]) => {
                                const region = regions.find((r) => r.id === regionId);
                                const regionName = region ? region.name : "Other Markets";
                                return (
                                    <div key={regionId} className="space-y-2">
                                        <h4 className="border-b border-slate-100 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">
                                            {regionName}
                                        </h4>
                                        <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                                            {regionCountries.map((country: Country) => {
                                                const isSelected = selectedCountryIds.includes(country.id);
                                                return (
                                                    <label
                                                        key={country.id}
                                                        htmlFor={`cg-coverage-${country.id}`}
                                                        className="!mb-0 !flex w-full min-w-0 !cursor-pointer !items-center gap-3 rounded-md py-0.5 font-normal hover:bg-slate-50"
                                                    >
                                                        <div className="relative flex h-5 w-5 shrink-0 items-center justify-center">
                                                            <input
                                                                id={`cg-coverage-${country.id}`}
                                                                type="checkbox"
                                                                checked={isSelected}
                                                                onChange={() => onToggleCountry(country.id)}
                                                                className="peer h-5 w-5 cursor-pointer appearance-none rounded border-2 border-[#E7E7E7] bg-white transition-colors checked:border-[#D80C0C]"
                                                            />
                                                            <Check
                                                                className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 text-[#D80C0C] opacity-0 peer-checked:opacity-100"
                                                                strokeWidth={3}
                                                                aria-hidden
                                                            />
                                                        </div>
                                                        <span className="min-w-0 flex-1 truncate text-sm font-normal leading-snug text-gray-700">
                                                            {country.name}{" "}
                                                            <span className="text-slate-500">({country.code})</span>
                                                        </span>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </div>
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
