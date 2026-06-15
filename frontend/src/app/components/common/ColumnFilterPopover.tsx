import type { ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "../ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { cn } from "../ui/utils";
import "./columnFilter.css";

export const COLUMN_FILTER_APPLY_BTN_CLASS =
  "h-9 px-4 rounded-lg ![border:1px_solid_var(--Strokes-Primary,#D80C0C)] !bg-white !text-[#D80C0C] font-semibold shadow-sm hover:!bg-slate-50 hover:!text-[#D80C0C]";

export const COLUMN_FILTER_CLEAR_BTN_CLASS =
  "h-9 min-w-[72px] rounded-lg border-[#E4E7EC] bg-white px-4 text-[#475467] font-medium shadow-sm hover:bg-slate-50";

export interface ColumnFilterPopoverProps {
  columnId: string;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApply: () => void;
  onClear?: () => void;
  isActive?: boolean;
  children: ReactNode;
  contentClassName?: string;
}

export function ColumnFilterPopover({
  columnId,
  title,
  open,
  onOpenChange,
  onApply,
  onClear,
  isActive = false,
  children,
  contentClassName,
}: ColumnFilterPopoverProps) {
  const handleApply = () => {
    onApply();
    onOpenChange(false);
  };

  const handleClear = () => {
    onClear?.();
    onOpenChange(false);
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn("column-filter-trigger", isActive && "column-filter-trigger--active")}
          aria-label={`Filter ${title}`}
          data-column-filter={columnId}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className={cn(
          "z-[2200] w-[260px] rounded-xl border border-[#E7E7E7] bg-white p-0 shadow-lg",
          contentClassName,
        )}
        align="start"
        side="bottom"
        sideOffset={8}
        collisionPadding={12}
        avoidCollisions
      >
        <div className="px-4 py-3 border-b border-[#E7E7E7]">
          <p className="text-xs font-semibold text-[#364153]">{title}</p>
        </div>
        <div className="px-4 py-3">{children}</div>
        <div className="border-t border-[#E7E7E7] px-4 py-3 flex justify-end gap-2">
          {onClear ? (
            <Button type="button" variant="outline" className={COLUMN_FILTER_CLEAR_BTN_CLASS} onClick={handleClear}>
              Clear
            </Button>
          ) : null}
          <Button type="button" className={COLUMN_FILTER_APPLY_BTN_CLASS} onClick={handleApply}>
            Apply
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function ColumnFilterHeaderLabel({
  label,
  className,
  filter,
}: {
  label: string;
  className?: string;
  filter?: ReactNode;
}) {
  return (
    <span className={cn("column-filter-th-inner", className)}>
      <span className="leading-snug">{label}</span>
      {filter}
    </span>
  );
}
