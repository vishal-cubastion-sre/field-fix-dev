import type { MouseEvent } from 'react';
import type { FieldFix } from '../../App';
import type { DBFieldFix } from '../../../lib/api';
import { cn } from '../ui/utils';

export type DrilldownPanelKey = 'vin' | 'wsc' | 'region' | 'country';

export type VinDrilldownRow = {
  vin: string;
  wscCode: string;
  region: string;
  country: string;
  vinStatus: string;
  completionDate: string;
};

export type WscDrilldownRow = {
  wscCode: string;
  countries: string;
  regions: string;
};

export type RegionDrilldownRow = {
  region: string;
  countries: string;
  vinAffected: number;
  vinCompleted: number;
  progress: number;
};

export type CountryDrilldownRow = {
  country: string;
  vinAffected: number;
  vinCompleted: number;
  progress: number;
};

/** Country-level progress with region label (for RO market progress country breakup). */
export type CountryMarketProgressRow = CountryDrilldownRow & {
  region: string;
};

export function parseWscTokens(wsc: string | undefined): string[] {
  if (!wsc?.trim()) return [];
  return wsc
    .split(/[,\s;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function parseLocationParts(raw?: string) {
  if (!raw?.trim()) return [];
  return raw
    .split(/,\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function formatLocationList(raw: string | undefined, maxShow = 2): string {
  if (!raw?.trim()) return '—';
  const parts = parseLocationParts(raw);
  if (parts.length <= maxShow) return parts.join(', ');
  const shown = parts.slice(0, maxShow).join(', ');
  return `${shown}... +${parts.length - maxShow}`;
}

/** Compact list cell with primary values and +N overflow (Country / Region columns). */
export function LocationListCell({
  value,
  linkClass,
  onOpenPrimary,
  onOpenOverflow,
  maxShown = 3,
}: {
  value?: string;
  linkClass: string;
  onOpenPrimary: (e: MouseEvent<HTMLButtonElement>) => void;
  onOpenOverflow: (e: MouseEvent<HTMLButtonElement>) => void;
  maxShown?: number;
}) {
  const parts = parseLocationParts(value);
  if (parts.length === 0) return <span className="text-slate-600">—</span>;
  const shown = parts.slice(0, maxShown);
  const extra = Math.max(0, parts.length - shown.length);
  return (
    <div className="flex min-w-0 max-w-full items-center gap-1 overflow-hidden">
      <button
        type="button"
        className={cn('min-w-0 max-w-full truncate text-left hover:underline', linkClass)}
        onClick={onOpenPrimary}
      >
        {shown.join(', ')}
      </button>
      {extra > 0 ? (
        <button
          type="button"
          className={cn(
            'shrink-0 whitespace-nowrap rounded-md px-1 py-0.5 text-sm font-semibold hover:underline',
            linkClass,
          )}
          onClick={onOpenOverflow}
        >
          +{extra}
        </button>
      ) : null}
    </div>
  );
}

export function drilldownText(value: unknown): string {
  if (value == null) return '';
  return String(value).trim();
}

export function formatDrilldownDate(value: unknown): string {
  const raw = drilldownText(value);
  if (!raw) return '—';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleDateString('en-GB');
}

export function uniqueNonEmpty(values: Array<string | undefined | null>): string[] {
  return Array.from(new Set(values.map((value) => drilldownText(value)).filter(Boolean)));
}

export function formatListOrDash(values: Array<string | undefined | null>): string {
  const unique = uniqueNonEmpty(values);
  return unique.length ? unique.join(', ') : '—';
}

export function formatVinStatus(status: unknown): string {
  const normalized = drilldownText(status).toLowerCase();
  if (!normalized) return 'Pending';
  if (normalized === 'completed') return 'Completed';
  if (normalized === 'in_progress') return 'In Progress';
  if (normalized === 'pending') return 'Pending';
  return normalized
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function isCompletedVin(status: unknown): boolean {
  return drilldownText(status).toLowerCase() === 'completed';
}

export function buildVinDrilldownRows(fieldFix: FieldFix, detail?: DBFieldFix | null): VinDrilldownRow[] {
  const rawRows = Array.isArray(detail?.vins) ? detail.vins : [];
  if (rawRows.length === 0) {
    return [
      {
        vin: '—',
        wscCode: fieldFix.wscCode || '—',
        region: fieldFix.regionCenter || fieldFix.regionCode || '—',
        country: fieldFix.countryName || '—',
        vinStatus: fieldFix.completedVINs > 0 ? 'Completed' : 'Pending',
        completionDate: '—',
      },
    ];
  }

  return rawRows.map((row: Record<string, unknown>) => ({
    vin: drilldownText(row.vin) || '—',
    wscCode:
      drilldownText(row.resolved_wsc_code) ||
      drilldownText(row.primary_wsc_code) ||
      fieldFix.wscCode ||
      '—',
    region:
      drilldownText(row.effective_region_name) ||
      drilldownText(row.vin_region_name) ||
      fieldFix.regionCenter ||
      fieldFix.regionCode ||
      '—',
    country:
      drilldownText(row.country_name) ||
      drilldownText(row.country_name_raw) ||
      fieldFix.countryName ||
      '—',
    vinStatus: formatVinStatus(row.status),
    completionDate: formatDrilldownDate(row.completed_at),
  }));
}

export function buildWscDrilldownRows(fieldFix: FieldFix, vinRows: VinDrilldownRow[]): WscDrilldownRow[] {
  const vinCodes = uniqueNonEmpty(vinRows.map((row) => row.wscCode));
  const codes = vinCodes.length ? vinCodes : uniqueNonEmpty(parseWscTokens(fieldFix.wscCode));

  const resolvedCodes = codes.length ? codes : ['—'];

  return resolvedCodes.map((code) => {
    const matchingRows = vinRows.filter((row) => row.wscCode === code);
    return {
      wscCode: code,
      countries: formatListOrDash(matchingRows.map((row) => row.country || fieldFix.countryName)),
      regions: formatListOrDash(
        matchingRows.map((row) => row.region || fieldFix.regionCenter || fieldFix.regionCode),
      ),
    };
  });
}

export function buildRegionDrilldownRows(fieldFix: FieldFix, vinRows: VinDrilldownRow[]): RegionDrilldownRow[] {
  const groups = new Map<string, VinDrilldownRow[]>();

  vinRows.forEach((row) => {
    const key = row.region || fieldFix.regionCenter || fieldFix.regionCode || '—';
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  });

  return Array.from(groups.entries()).map(([region, rows]) => {
    const vinAffected = rows.filter((r) => r.vin !== '—').length || rows.length;
    const vinCompleted = rows.filter((r) => isCompletedVin(r.vinStatus)).length;
    const progress = vinAffected > 0 ? Math.round((vinCompleted / vinAffected) * 100) : 0;

    return {
      region,
      countries: formatListOrDash(rows.map((r) => r.country)),
      vinAffected,
      vinCompleted,
      progress,
    };
  });
}

export function buildCountryDrilldownRows(fieldFix: FieldFix, vinRows: VinDrilldownRow[]): CountryDrilldownRow[] {
  const groups = new Map<string, VinDrilldownRow[]>();

  vinRows.forEach((row) => {
    const key = row.country || fieldFix.countryName || '—';
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  });

  return Array.from(groups.entries()).map(([country, rows]) => {
    const vinAffected = rows.filter((r) => r.vin !== '—').length || rows.length;
    const vinCompleted = rows.filter((r) => isCompletedVin(r.vinStatus)).length;
    const progress = vinAffected > 0 ? Math.round((vinCompleted / vinAffected) * 100) : 0;

    return {
      country,
      vinAffected,
      vinCompleted,
      progress,
    };
  });
}

/** Country-level metrics with region taken from the first VIN in each country group. */
export function buildCountryMarketProgressRows(
  fieldFix: FieldFix,
  vinRows: VinDrilldownRow[],
): CountryMarketProgressRow[] {
  const regionByCountry = new Map<string, string>();
  vinRows.forEach((row) => {
    const country = row.country || fieldFix.countryName || '—';
    if (!regionByCountry.has(country)) {
      regionByCountry.set(
        country,
        row.region || fieldFix.regionCenter || fieldFix.regionCode || '—',
      );
    }
  });

  return buildCountryDrilldownRows(fieldFix, vinRows).map((r) => ({
    ...r,
    region:
      regionByCountry.get(r.country) ||
      fieldFix.regionCenter ||
      fieldFix.regionCode ||
      '—',
  }));
}

export function DrilldownMetric({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <div className="rounded-xl border border-[#EAECF0] bg-[#FCFCFD] px-3 py-2">
      <p className="text-[11px] font-medium text-[#667085]">{label}</p>
      <p className="mt-1 text-[14px] font-semibold text-[#111827]">{value}</p>
    </div>
  );
}

export function DrilldownTable({
  headers,
  rows,
  emptyMessage,
}: {
  headers: string[];
  rows: Array<Array<string | number>>;
  emptyMessage: string;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[#D0D5DD] px-4 py-8 text-center text-sm text-[#667085]">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="overflow-auto rounded-xl border border-[#EAECF0]">
      <table className="w-full min-w-[640px] border-separate border-spacing-0 text-left text-[12px]">
        <thead className="sticky top-0 z-10 bg-[#F9FAFB]">
          <tr>
            {headers.map((header, index) => (
              <th
                key={header}
                className={cn(
                  'border-b border-r border-[#EAECF0] px-3 py-3 font-medium text-[#667085]',
                  index === headers.length - 1 && 'border-r-0',
                )}
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={`${headers[0]}-${rowIndex}`} className={rowIndex % 2 === 0 ? 'bg-white' : 'bg-[#FCFCFD]'}>
              {row.map((cell, cellIndex) => (
                <td
                  key={`${headers[cellIndex]}-${rowIndex}`}
                  className={cn(
                    'border-b border-r border-[#EAECF0] px-3 py-3 align-top text-[#364153]',
                    cellIndex === row.length - 1 && 'border-r-0',
                    rowIndex === rows.length - 1 && 'border-b-0',
                  )}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
