import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "../ui/button";
import { cn } from "../ui/utils";
import { StandardVinTable } from "./StandardVinTable";
import type { StandardVinRow } from "./standardVinRow";

export interface PaginatedStandardVinTableProps {
  rows: StandardVinRow[];
  page: number;
  onPageChange: (page: number) => void;
  pageSize?: number;
  /** Matches CS detail All VINs footer (compact h-7 buttons). */
  variant?: "compact" | "default";
  className?: string;
}

export function getVinPaginationState(
  rowCount: number,
  page: number,
  pageSize: number,
): { safePage: number; totalPages: number; startIndex: number; sliceLength: number } {
  const totalPages = Math.max(1, Math.ceil(rowCount / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const sliceLength = rowCount === 0 ? 0 : Math.min(pageSize, rowCount - startIndex);
  return { safePage, totalPages, startIndex, sliceLength };
}

export function PaginatedStandardVinTable({
  rows,
  page,
  onPageChange,
  pageSize = 10,
  variant = "default",
  className,
}: PaginatedStandardVinTableProps) {
  const { safePage, totalPages, startIndex, sliceLength } = getVinPaginationState(
    rows.length,
    page,
    pageSize,
  );
  const slice = rows.slice(startIndex, startIndex + pageSize);
  const compact = variant === "compact";

  if (rows.length === 0) {
    return null;
  }

  return (
    <div className={cn("overflow-x-auto", className)}>
      <StandardVinTable rows={slice} startIndex={startIndex} />
      <div
        className={cn(
          "flex flex-col items-center justify-between gap-2 border-t text-slate-600 sm:flex-row",
          compact
            ? "border-[#EEF2F6] px-4 py-3 text-[12px]"
            : "border-slate-100 bg-slate-50/50 px-4 py-3 text-sm",
        )}
      >
        <span>
          Showing {sliceLength} results out of {rows.length}
        </span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={cn(compact && "h-7 rounded-[8px] border-[#D0D5DD] px-2")}
            disabled={safePage <= 1}
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            aria-label="Previous page"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[4rem] text-center text-xs tabular-nums">
            {safePage} of {totalPages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={cn(compact && "h-7 rounded-[8px] border-[#D0D5DD] px-2")}
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
            aria-label="Next page"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
