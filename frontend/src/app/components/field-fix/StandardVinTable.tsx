import { cn } from "../ui/utils";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui/table";
import type { StandardVinRow } from "./standardVinRow";

export type StandardVinTableVariant = "default" | "document";

export interface StandardVinTableProps {
  rows: StandardVinRow[];
  startIndex?: number;
  emptyMessage?: string;
  variant?: StandardVinTableVariant;
  getRowClassName?: (row: StandardVinRow, index: number) => string | undefined;
  getRowKey?: (row: StandardVinRow, index: number) => string;
  className?: string;
  tableClassName?: string;
  vinDisplay?: "plain" | "link";
}

export function StandardVinTable({
  rows,
  startIndex = 0,
  emptyMessage = "No VINs recorded",
  variant = "default",
  getRowClassName,
  getRowKey,
  className,
  tableClassName,
  vinDisplay = "plain",
}: StandardVinTableProps) {
  if (rows.length === 0) {
    return (
      <div
        className={cn("flex flex-col items-center justify-center bg-slate-50/30 py-12 text-slate-500", className)}
      >
        <p className="text-sm font-medium">{emptyMessage}</p>
      </div>
    );
  }

  const isDoc = variant === "document";

  if (isDoc) {
    return (
      <div className={cn("min-w-0 max-w-full overflow-x-auto", className)}>
        <table className={cn("w-full border-collapse text-[10px]", tableClassName)}>
          <thead className="bg-neutral-900 font-bold uppercase tracking-wider text-white">
            <tr>
              <th className="w-10 p-2 text-left font-semibold">No.</th>
              <th className="p-2 text-left font-semibold">Type</th>
              <th className="p-2 text-left font-semibold">VIN</th>
              <th className="p-2 text-left font-semibold">Production Date</th>
              <th className="p-2 text-left font-semibold">Country</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200">
            {rows.map((row, i) => (
              <tr
                key={getRowKey ? getRowKey(row, i) : `${row.vin}-${startIndex + i}`}
                className={cn("transition-colors hover:bg-neutral-50", getRowClassName?.(row, i))}
              >
                <td className="border-r border-neutral-100 p-2 font-mono text-neutral-400">
                  {startIndex + i + 1}
                </td>
                <td className="border-r border-neutral-100 p-2">{row.type}</td>
                <td className="border-r border-neutral-100 p-2 font-mono font-medium tracking-wide">{row.vin}</td>
                <td className="border-r border-neutral-100 p-2">{row.productionDateDisplay}</td>
                <td className="p-2">{row.country}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className={cn("min-w-0 max-w-full overflow-x-auto", className)}>
      <Table variant="data" withScrollContainer={false} className={tableClassName}>
        <TableHeader>
          <TableRow className="border-0 hover:bg-transparent">
            <TableHead className="w-14">No.</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>VIN</TableHead>
            <TableHead>Production Date</TableHead>
            <TableHead>Country</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, i) => (
            <TableRow
              key={getRowKey ? getRowKey(row, i) : `${row.vin}-${startIndex + i}`}
              className={getRowClassName?.(row, i)}
            >
              <TableCell className="text-xs text-[#6A7282]">{startIndex + i + 1}</TableCell>
              <TableCell className="text-xs font-medium text-[#364153]">{row.type}</TableCell>
              <TableCell className="font-mono text-xs font-medium tracking-wide text-[#364153]">
                {vinDisplay === "link" ? (
                  <span className="cursor-default text-violet-700 underline decoration-violet-400 underline-offset-2">
                    {row.vin}
                  </span>
                ) : (
                  row.vin
                )}
              </TableCell>
              <TableCell className="text-xs text-[#364153]">{row.productionDateDisplay}</TableCell>
              <TableCell className="text-xs text-[#364153]">{row.country}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
