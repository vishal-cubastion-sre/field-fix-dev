import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { Checkbox } from "../ui/checkbox";
import { cn } from "../ui/utils";

export interface CountryMultiSelectOption {
  /** Canonical match key (lowercased name). */
  value: string;
  /** Display label (proper-cased name). */
  label: string;
}

export interface CountryMultiSelectProps {
  options: CountryMultiSelectOption[];
  /** Currently selected canonical values (lowercased names). */
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  triggerClassName?: string;
  disabled?: boolean;
}

/**
 * Searchable multi-select used for the dashboard Country filter.
 *
 * Visual parity with the surrounding dashboard `DropdownSelect` triggers
 * (matching `FILTER_DROPDOWN_TRIGGER_CLASS`): h-11, rounded-[12px], grey
 * border, ChevronDown affordance. When countries are selected, chip pills
 * render inside the trigger (with X-to-remove). The Popover contents host a
 * sticky search input followed by a scrollable checkbox list.
 */
export function CountryMultiSelect({
  options,
  value,
  onChange,
  placeholder = "Select Country",
  triggerClassName,
  disabled,
}: CountryMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  useEffect(() => {
    if (open) {
      const handle = window.setTimeout(() => inputRef.current?.focus(), 0);
      return () => window.clearTimeout(handle);
    }
    return undefined;
  }, [open]);

  const labelByValue = useMemo(() => {
    const map = new Map<string, string>();
    for (const opt of options) map.set(opt.value, opt.label);
    return map;
  }, [options]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.label.toLowerCase().includes(q));
  }, [options, query]);

  const selectedSet = useMemo(() => new Set(value), [value]);

  const toggle = (val: string) => {
    if (selectedSet.has(val)) onChange(value.filter((v) => v !== val));
    else onChange([...value, val]);
  };

  const remove = (val: string) => onChange(value.filter((v) => v !== val));

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((opt) => selectedSet.has(opt.value));

  const toggleAllFiltered = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filtered.map((o) => o.value));
      onChange(value.filter((v) => !filteredSet.has(v)));
    } else {
      const merged = new Set(value);
      for (const opt of filtered) merged.add(opt.value);
      onChange(Array.from(merged));
    }
  };

  return (
    <Popover open={open} onOpenChange={(next) => !disabled && setOpen(next)}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          className={cn(
            "flex h-11 w-full items-center gap-2 rounded-[12px] border border-[#D0D5DD] bg-white px-4 text-left text-[15px] font-medium text-[#475467] disabled:cursor-not-allowed disabled:opacity-60",
            triggerClassName,
          )}
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {value.length === 0 ? (
              <span className="text-[15px] font-medium text-[#667085]">{placeholder}</span>
            ) : (
              value.map((val) => {
                const label = labelByValue.get(val) ?? val;
                return (
                  <span
                    key={val}
                    className="inline-flex items-center gap-1 rounded-full border border-[#E4E7EC] bg-[#F9FAFB] px-2 py-0.5 text-[12px] font-medium text-[#344054]"
                  >
                    <span className="max-w-[140px] truncate">{label}</span>
                    <span
                      role="button"
                      tabIndex={0}
                      aria-label={`Remove ${label}`}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        remove(val);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          e.stopPropagation();
                          remove(val);
                        }
                      }}
                      className="ml-0.5 inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full p-0.5 text-[#667085] outline-none hover:bg-[#EAECF0] hover:text-[#344054]"
                    >
                      <X className="h-3 w-3" />
                    </span>
                  </span>
                );
              })
            )}
          </div>
          <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-[#475467]" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={4}
        className="z-[2100] w-[var(--radix-popover-trigger-width)] min-w-[280px] rounded-[16px] border border-[#EAECF0] bg-white p-0 shadow-[0_12px_28px_rgba(16,24,40,0.12)]"
      >
        <div className="sticky top-0 z-10 border-b border-[#F2F4F7] bg-white p-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#98A2B3]" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              placeholder="Search country..."
              className="h-9 w-full rounded-md border border-[#D0D5DD] bg-white pl-8 pr-3 text-[13px] text-[#344054] outline-none focus:border-[#D0D5DD] focus:ring-2 focus:ring-[#D0D5DD]/25"
            />
          </div>
        </div>

        <div className="max-h-[260px] overflow-y-auto p-1">
          {filtered.length === 0 ? (
            <div className="px-3 py-4 text-center text-[13px] text-[#667085]">
              No countries match.
            </div>
          ) : (
            <>
              <label
                className="!mb-0 !flex w-full cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-[13px] font-medium text-[#475467] hover:bg-[#F9FAFB]"
              >
                <Checkbox
                  className="size-4 rounded border-2 border-[#D0D5DD] bg-white text-[#D80C0C] shadow-none data-[state=checked]:border-[#D80C0C] data-[state=checked]:bg-white data-[state=checked]:text-[#D80C0C] focus-visible:ring-0"
                  checked={allFilteredSelected}
                  onCheckedChange={() => toggleAllFiltered()}
                />
                <span>{allFilteredSelected ? "Clear all" : "Select all"}</span>
              </label>

              {filtered.map((opt) => (
                <label
                  key={opt.value}
                  className="!mb-0 !flex w-full cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 hover:bg-[#F9FAFB]"
                >
                  <Checkbox
                    className="size-4 rounded border-2 border-[#D0D5DD] bg-white text-[#D80C0C] shadow-none data-[state=checked]:border-[#D80C0C] data-[state=checked]:bg-white data-[state=checked]:text-[#D80C0C] focus-visible:ring-0"
                    checked={selectedSet.has(opt.value)}
                    onCheckedChange={() => toggle(opt.value)}
                  />
                  <span className="text-[13px] leading-snug text-[#344054]">{opt.label}</span>
                </label>
              ))}
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
