import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import {
  MAPPING_DROPDOWN_BUTTON_TRIGGER_CLASS,
  MAPPING_DROPDOWN_CONTENT_CLASS,
} from "../../../components/common/DropdownSelect.jsx";
import { Input } from "../ui/input";
import { Checkbox } from "../ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { cn } from "../ui/utils";

export const COLUMN_FILTER_INPUT_CLASS =
  "h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm focus:border-[#D80C0C]";

export function TextColumnFilter({
  value,
  onChange,
  placeholder = "Search...",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <Input
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={COLUMN_FILTER_INPUT_CLASS}
    />
  );
}

export function RadioColumnFilter<T extends string>({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {options.map((opt) => (
        <label
          key={opt.value}
          className="!mb-0 !flex w-full !cursor-pointer !items-center gap-3 rounded-md py-0.5 font-normal"
        >
          <div className="relative flex h-5 w-5 shrink-0 items-center justify-center">
            <input
              type="radio"
              name={name}
              checked={value === opt.value}
              onChange={() => onChange(opt.value)}
              className="peer h-5 w-5 cursor-pointer appearance-none rounded border-2 border-[#E7E7E7] bg-white transition-colors checked:border-[#D80C0C]"
            />
            <Check
              className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 text-[#D80C0C] opacity-0 peer-checked:opacity-100"
              strokeWidth={3}
              aria-hidden
            />
          </div>
          <span className="text-sm leading-snug text-gray-700">{opt.label}</span>
        </label>
      ))}
    </div>
  );
}

export function SelectColumnFilter({
  value,
  onChange,
  options,
  placeholder = "Select...",
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(COLUMN_FILTER_INPUT_CLASS, "w-full")}
    >
      <option value="">{placeholder}</option>
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

export function MultiSelectColumnFilter({
  selectedIds,
  onChange,
  options,
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search...",
}: {
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  options: { id: string; label: string }[];
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
}) {
  const q = searchValue.trim().toLowerCase();
  const filtered = q
    ? options.filter((o) => o.label.toLowerCase().includes(q))
    : options;

  const toggle = (id: string) => {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((x) => x !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  return (
    <div className="space-y-2">
      <Input
        placeholder={searchPlaceholder}
        value={searchValue}
        onChange={(e) => onSearchChange(e.target.value)}
        className={COLUMN_FILTER_INPUT_CLASS}
      />
      <div className="max-h-[180px] overflow-y-auto space-y-1">
        {filtered.length === 0 ? (
          <p className="text-xs text-gray-500 py-1">No matches</p>
        ) : (
          filtered.map((opt) => (
            <label
              key={opt.id}
              className="!mb-0 !flex w-full !cursor-pointer !items-center gap-3 rounded-md py-0.5 font-normal"
            >
              <div className="relative flex h-5 w-5 shrink-0 items-center justify-center">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(opt.id)}
                  onChange={() => toggle(opt.id)}
                  className="peer h-5 w-5 cursor-pointer appearance-none rounded border-2 border-[#E7E7E7] bg-white transition-colors checked:border-[#D80C0C]"
                />
                <Check
                  className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 text-[#D80C0C] opacity-0 peer-checked:opacity-100"
                  strokeWidth={3}
                  aria-hidden
                />
              </div>
              <span className="text-sm leading-snug text-gray-700 truncate">{opt.label}</span>
            </label>
          ))
        )}
      </div>
    </div>
  );
}

export function MultiSelectDropdown({
  selectedIds,
  onChange,
  options,
  placeholder = "Select...",
  searchPlaceholder = "Search...",
  triggerClassName,
  contentClassName,
}: {
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  options: { id: string; label: string }[];
  placeholder?: string;
  searchPlaceholder?: string;
  triggerClassName?: string;
  contentClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) setSearchValue("");
  }, [open]);

  useEffect(() => {
    if (open) {
      const handle = window.setTimeout(() => searchRef.current?.focus(), 0);
      return () => window.clearTimeout(handle);
    }
    return undefined;
  }, [open]);

  const displayLabel = useMemo(() => {
    if (selectedIds.length === 0) return placeholder;
    const labels = selectedIds
      .map((id) => options.find((o) => o.id === id)?.label)
      .filter((label): label is string => Boolean(label));
    if (labels.length === 0) return `${selectedIds.length} selected`;
    if (labels.length <= 2) return labels.join(", ");
    return `${labels.length} selected`;
  }, [selectedIds, options, placeholder]);

  const q = searchValue.trim().toLowerCase();
  const filtered = q
    ? options.filter((o) => o.label.toLowerCase().includes(q))
    : options;

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const toggle = (id: string) => {
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((x) => x !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          className={cn(MAPPING_DROPDOWN_BUTTON_TRIGGER_CLASS, triggerClassName)}
        >
          <span className="min-w-0 flex-1 truncate text-left">{displayLabel}</span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-100 text-[#475467]" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={4}
        className={cn(
          MAPPING_DROPDOWN_CONTENT_CLASS,
          "z-[2100] overflow-hidden p-0 !w-[var(--radix-popover-trigger-width)] !max-w-[var(--radix-popover-trigger-width)]",
          contentClassName,
        )}
      >
        <div className="sticky top-0 z-10 border-b border-[#EAECF0] bg-white p-2">
          <input
            ref={searchRef}
            value={searchValue}
            onChange={(e) => setSearchValue(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            placeholder={searchPlaceholder}
            className="h-9 w-full rounded-md border border-[#D0D5DD] bg-white px-3 text-sm text-[#344054] outline-none focus:border-[#D0D5DD] focus:ring-2 focus:ring-[#D0D5DD]/25"
          />
        </div>
        <div className="max-h-[320px] overflow-y-auto p-1">
          {filtered.length === 0 ? (
            <div className="px-3 py-2 text-sm text-[#667085]">No results found</div>
          ) : (
            filtered.map((opt) => (
              <label
                key={opt.id}
                className="!mb-0 !flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 hover:bg-[#F2F4F7]"
              >
                <Checkbox
                  className="size-4 rounded border-2 border-[#D0D5DD] bg-white text-[#D80C0C] shadow-none data-[state=checked]:border-[#D80C0C] data-[state=checked]:bg-white data-[state=checked]:text-[#D80C0C] focus-visible:ring-0"
                  checked={selectedSet.has(opt.id)}
                  onCheckedChange={() => toggle(opt.id)}
                />
                <span className="min-w-0 truncate text-sm text-[#344054]">{opt.label}</span>
              </label>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function DateRangeColumnFilter({
  from,
  to,
  onFromChange,
  onToChange,
}: {
  from: string;
  to: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <div>
        <label className="text-xs text-gray-500 mb-1 block">From</label>
        <Input
          type="date"
          value={from}
          onChange={(e) => onFromChange(e.target.value)}
          className={COLUMN_FILTER_INPUT_CLASS}
        />
      </div>
      <div>
        <label className="text-xs text-gray-500 mb-1 block">To</label>
        <Input
          type="date"
          value={to}
          onChange={(e) => onToChange(e.target.value)}
          className={COLUMN_FILTER_INPUT_CLASS}
        />
      </div>
    </div>
  );
}

export function MinMaxColumnFilter({
  min,
  max,
  onMinChange,
  onMaxChange,
  minPlaceholder = "Min",
  maxPlaceholder = "Max",
}: {
  min: string;
  max: string;
  onMinChange: (value: string) => void;
  onMaxChange: (value: string) => void;
  minPlaceholder?: string;
  maxPlaceholder?: string;
}) {
  return (
    <div className="flex gap-2">
      <Input
        type="number"
        placeholder={minPlaceholder}
        value={min}
        onChange={(e) => onMinChange(e.target.value)}
        className={cn(COLUMN_FILTER_INPUT_CLASS, "flex-1")}
      />
      <Input
        type="number"
        placeholder={maxPlaceholder}
        value={max}
        onChange={(e) => onMaxChange(e.target.value)}
        className={cn(COLUMN_FILTER_INPUT_CLASS, "flex-1")}
      />
    </div>
  );
}
