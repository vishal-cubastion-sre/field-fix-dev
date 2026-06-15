import { useState } from "react";
import { ChevronsUpDown, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { Checkbox } from "../ui/checkbox";
import { Badge } from "../ui/badge";
import { cn } from "../ui/utils";

export interface WorkProcedurePartMultiSelectProps {
  options: string[];
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  placeholder?: string;
}

/**
 * Multi-select for kit / standalone part numbers (Figma: chips + dropdown).
 */
export function WorkProcedurePartMultiSelect({
  options,
  value,
  onChange,
  disabled,
  placeholder = "Select part numbers",
}: WorkProcedurePartMultiSelectProps) {
  const [open, setOpen] = useState(false);

  const toggle = (pn: string) => {
    if (value.includes(pn)) onChange(value.filter((x) => x !== pn));
    else onChange([...value, pn]);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div
          role="combobox"
          aria-expanded={open}
          aria-disabled={disabled || undefined}
          tabIndex={disabled ? -1 : 0}
          className={cn(
            "flex h-9 min-h-9 w-full cursor-pointer items-center justify-between rounded-md border border-[#D7DDE5] bg-white px-3 py-0 text-left text-sm font-normal text-slate-800 shadow-none",
            "focus-visible:border-[#D7DDE5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-200",
            disabled && "pointer-events-none cursor-not-allowed opacity-50",
          )}
        >
          <div className="flex min-h-0 flex-1 flex-wrap items-center gap-1 overflow-hidden">
            {value.length === 0 ? (
              <span className="text-sm text-slate-400">{placeholder}</span>
            ) : (
              value.map((pn) => (
                <Badge
                  key={pn}
                  variant="secondary"
                  className="h-6 max-w-full shrink gap-0.5 rounded-md border border-[#dbe4f0] bg-[#eef3fa] px-2 py-0 font-mono text-[11px] font-semibold leading-none text-slate-700 hover:bg-[#e7edf6]"
                >
                  <span className="truncate">{pn}</span>
                  <button
                    type="button"
                    className="shrink-0 rounded-full p-0.5 text-slate-500 outline-none transition-colors hover:bg-[#d9e3f0] hover:text-slate-700"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onChange(value.filter((x) => x !== pn));
                    }}
                    aria-label={`Remove ${pn}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))
            )}
          </div>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 text-slate-400" />
        </div>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[280px] rounded-xl border border-[#E7E7E7] bg-white p-0 shadow-lg" align="start">
        <div className="max-h-64 overflow-y-auto p-3 space-y-2">
          {options.length === 0 ? (
            <p className="text-xs text-slate-500 px-2 py-3">
              No parts available. Load CFT data or add parts above.
            </p>
          ) : (
            options.map((pn) => (
              <label
                key={pn}
                className="!mb-0 !flex w-full cursor-pointer items-center gap-3 rounded-md py-0.5 font-normal"
              >
                <Checkbox
                  className="size-5 rounded border-2 border-[#E7E7E7] bg-white text-[#D80C0C] shadow-none data-[state=checked]:border-[#D80C0C] data-[state=checked]:bg-white data-[state=checked]:text-[#D80C0C] focus-visible:ring-0"
                  checked={value.includes(pn)}
                  onCheckedChange={() => toggle(pn)}
                />
                <span className="text-sm leading-snug text-gray-700">{pn}</span>
              </label>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
