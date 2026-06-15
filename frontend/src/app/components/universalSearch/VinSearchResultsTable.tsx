import { Loader2, SearchX } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../ui/table';
import { Badge } from '../ui/badge';
import { tagPalette } from '../tagPalette';
import { cn } from '../ui/utils';
import { HighlightMatch } from './HighlightMatch';
import type { VinSearchRow } from '../../../lib/api';
/**
 * VIN-level result table used by the Universal Search page when the VIN scope
 * chip is active. Column layout matches the "VIN Level Report" tab in the
 * Reports Gallery (see frontend/src/app/components/ReportsGallery.tsx
 * VinLevelReportTable + VIN_LEVEL_ALL_COLUMNS) so users see the same shape
 * across the two surfaces.
 */
export const VIN_SEARCH_COLUMNS = [
  'VIN Number',
  'Field Fix Name',
  'WSC Code',
  'Region',
  'Country',
  'VIN Status',
  'Completion Date',
  'Deviation',
  'Parts Order Status',
] as const;

export type VinDisplayStatus = 'In Progress' | 'Completed' | 'Not Applicable';
export type VinDeviation = 'On Track' | 'Delayed';

export function mapVinDisplayStatus(raw?: string | null): VinDisplayStatus {
  const s = String(raw || '').toLowerCase();
  if (s === 'completed') return 'Completed';
  if (s === 'not_applicable') return 'Not Applicable';
  return 'In Progress';
}

export function deriveVinDeviation(
  targetEndDate: string | null | undefined,
  completionDate: string | null | undefined,
  rawStatus: string | null | undefined,
): VinDeviation {
  if (!targetEndDate) return 'On Track';
  const target = new Date(targetEndDate);
  if (Number.isNaN(target.getTime())) return 'On Track';
  const completion = completionDate ? new Date(completionDate) : null;
  const isCompleted = String(rawStatus || '').toLowerCase() === 'completed';
  if (isCompleted && completion && !Number.isNaN(completion.getTime())) {
    return completion.getTime() > target.getTime() ? 'Delayed' : 'On Track';
  }
  return Date.now() > target.getTime() ? 'Delayed' : 'On Track';
}

export function partsOrderStatusFor(displayStatus: VinDisplayStatus): string {
  return displayStatus === 'Completed' ? 'Delivered' : 'Pending';
}

function formatDmy(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

function VinStatusPill({ status }: { status: VinDisplayStatus }) {
  const tone =
    status === 'Completed'
      ? tagPalette.completed
      : status === 'Not Applicable'
        ? tagPalette.campaignOther
        : tagPalette.inProgress;
  return (
    <Badge className={cn('rounded-[6px] border-0 px-2.5 py-0.5 text-[11px] font-medium', tone)}>
      {status}
    </Badge>
  );
}

function DeviationDot({ deviation }: { deviation: VinDeviation }) {
  const color = deviation === 'On Track' ? 'bg-[#10B981]' : 'bg-[#F59E0B]';
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#364153]">
      <span className={cn('h-2 w-2 rounded-full', color)} aria-hidden />
      {deviation}
    </span>
  );
}

interface VinSearchResultsTableProps {
  rows: VinSearchRow[];
  loading: boolean;
  paging?: boolean;
  query: string;
  error?: string | null;
}

function PleaseWaitOverlay() {
  return (
    <div
      className="absolute inset-0 z-10 flex items-center justify-center rounded-[10px] bg-white/75 backdrop-blur-[1px]"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white/95 px-5 py-4 shadow-xl">
        <Loader2 className="h-5 w-5 animate-spin text-[#D80C0C]" />
        <span className="text-sm font-medium text-slate-700">Please wait...</span>
      </div>
    </div>
  );
}

export function VinSearchResultsTable({
  rows,
  loading,
  paging = false,
  query,
  error = null,
  columnFilterProps,
}: VinSearchResultsTableProps) {
  const cols = VIN_SEARCH_COLUMNS;
  const tableBusy = loading || paging;
  const showOverlay = paging && rows.length > 0;
  const showInitialLoader = loading && rows.length === 0;

  return (
    <div className="relative min-w-0 max-w-full overflow-x-auto rounded-[10px] border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
      {error && !tableBusy ? (
        <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-50">
            <SearchX className="h-5 w-5 text-red-600" />
          </div>
          <p className="mt-4 text-base font-semibold text-[#344054]">Could not load VIN search results</p>
          <p className="mt-1 max-w-md text-sm text-slate-500">{error}</p>
        </div>
      ) : showInitialLoader ? (
        <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-[#D80C0C]" aria-hidden />
          <span className="text-sm font-medium text-slate-700">Please wait...</span>
        </div>
      ) : !tableBusy && rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
            <SearchX className="h-5 w-5 text-slate-500" />
          </div>
          <p className="mt-4 text-base font-semibold text-[#344054]">No VINs match your search.</p>
          <p className="mt-1 text-sm text-slate-500">Try adjusting your search or filters.</p>
        </div>
      ) : (
        <>
          {showOverlay ? <PleaseWaitOverlay /> : null}
          <div
            className={cn(
              'max-w-full overflow-x-auto [-webkit-overflow-scrolling:touch]',
              showOverlay && 'pointer-events-none opacity-40',
            )}
          >
          <Table variant="data" withScrollContainer={false} className="min-w-[1180px] w-max">
            <TableHeader>
              <TableRow>
                {cols.map((h) => (
                    <TableHead
                      key={h}
                      className="py-3 text-[12px] font-semibold uppercase tracking-wider text-[#6A7282] whitespace-nowrap"
                    >
                      {h}
                    </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const display = mapVinDisplayStatus(r.status);
                const deviation = deriveVinDeviation(r.target_end_date, r.completion_date, r.status);
                return (
                  <TableRow key={r.id}>
                    <TableCell className="py-4 text-[#374151]">
                      <span className="font-mono text-[13px] text-[#111827]">
                        <HighlightMatch text={r.vin} query={query} />
                      </span>
                    </TableCell>
                    <TableCell className="py-4 text-[#374151]">
                      {r.field_fix_name || '—'}
                    </TableCell>
                    <TableCell className="py-4 text-[#374151]">
                      {r.wsc_code ? (
                        <span className="inline-flex rounded-[6px] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-medium text-[#1D4ED8]">
                          {r.wsc_code}
                        </span>
                      ) : (
                        <span className="text-[#9CA3AF]">—</span>
                      )}
                    </TableCell>
                    <TableCell className="py-4 text-[#374151]">{r.region_name || '—'}</TableCell>
                    <TableCell className="py-4 text-[#374151]">{r.country_name || '—'}</TableCell>
                    <TableCell className="py-4 text-[#374151]">
                      <VinStatusPill status={display} />
                    </TableCell>
                    <TableCell className="py-4 text-[#374151] tabular-nums">
                      {formatDmy(r.completion_date)}
                    </TableCell>
                    <TableCell className="py-4 text-[#374151]">
                      <DeviationDot deviation={deviation} />
                    </TableCell>
                    <TableCell className="py-4 text-[#374151]">
                      {partsOrderStatusFor(display)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          </div>
        </>
      )}
    </div>
  );
}

export function vinSearchExportValue(row: VinSearchRow, column: string): string | number {
  const display = mapVinDisplayStatus(row.status);
  const deviation = deriveVinDeviation(row.target_end_date, row.completion_date, row.status);
  switch (column) {
    case 'VIN Number':
      return row.vin || '';
    case 'Field Fix Name':
      return row.field_fix_name || '';
    case 'WSC Code':
      return row.wsc_code || '';
    case 'Region':
      return row.region_name || '';
    case 'Country':
      return row.country_name || '';
    case 'VIN Status':
      return display;
    case 'Completion Date':
      return formatDmy(row.completion_date);
    case 'Deviation':
      return deviation;
    case 'Parts Order Status':
      return partsOrderStatusFor(display);
    default:
      return '';
  }
}
