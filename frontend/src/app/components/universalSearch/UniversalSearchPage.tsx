import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Filter as FilterIcon,
  Loader2,
  Search,
  SearchX,
  X,
} from 'lucide-react';
import { api } from '../../../lib/api';
import type {
  Country,
  FieldFixSearchResponse,
  FieldFixSearchRow,
  Region,
  SearchScope,
  VehicleModel,
  VinSearchResponse,
} from '../../../lib/api';
import DropdownSelect from '../../../components/common/DropdownSelect';
import { Badge } from '../ui/badge';
import {
  fieldFixTableTagClass,
  linkActiveBlueTextClass,
  tagPalette,
  tagWscChipClassCompact,
} from '../tagPalette';
import { Button } from '../ui/button';
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '../ui/sheet';
import { Input } from '../ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../ui/table';
import { cn } from '../ui/utils';
import { HighlightMatch } from './HighlightMatch';
import { KitPartsPreviewDialog } from './KitPartsPreviewDialog';
import {
  formatLocationList,
  parseWscTokens,
  type DrilldownPanelKey,
} from '../field-fix/releaseDrilldown';
import { UniversalSearchReleaseSheet } from './UniversalSearchReleaseSheet';
import {
  VinSearchResultsTable,
  VIN_SEARCH_COLUMNS,
  vinSearchExportValue,
} from './VinSearchResultsTable';
import { PageContainer, PageContent, PagePanel } from '../layout';
import {
  joinIdList,
  parseIdListFromUrl,
  type UniversalSearchBoxFilters as BoxFilters,
} from './universalSearchFilters';
import { MultiSelectDropdown } from '../common/columnFilterInputs';

const SCOPE_OPTIONS: SearchScope[] = [
  'all',
  'title',
  'part_number',
  'vin',
  'accounting_order',
  'wsc',
];

// Mirror the grouped labels from UniversalSearchBox so the user-facing options
// match the quick-search dropdown.
const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: 'draft', label: 'Draft' },
  {
    value:
      'pending_fa_staff,pending_pst_l4,pending_qm_l4,pending_qm_l3,pending_cshq,pending_cs_approval,pending_rc,pending_gd',
    label: 'In Progress',
  },
  { value: 'released', label: 'Released' },
  { value: 'archived', label: 'Archived' },
  { value: 'hold', label: 'On Hold' },
  { value: 'returned,returned_to_creator', label: 'Returned' },
];

const TYPE_OPTIONS = ['Service', 'Recall', 'Fix Before Registration'] as const;

const FILTER_DROPDOWN_TRIGGER_CLASS =
  '!h-10 !w-full !rounded-[8px] !border-[#E4E7EC] !px-3 !text-[13px] !font-normal !text-[#344054] data-[placeholder]:!text-[#98A2B3]';

/** Search / sheet Filter — outline red; hover frozen to match rest (beats outline variant + Common.css). */
const OUTLINE_PRIMARY_BUTTON_CLASS =
  'h-11 shrink-0 gap-2 rounded-[8px] transition-none !border !border-[#D80C0C] !bg-white px-6 text-[14px] !font-medium !text-[#D80C0C] shadow-none hover:!border-[#D80C0C] hover:!bg-white hover:!text-[#D80C0C] sm:min-w-[120px]';

/** Sheet footer Clear — grey outline; no hover shift. */
const CLEAR_OUTLINE_BUTTON_CLASS =
  'h-11 min-w-[72px] rounded-[8px] transition-none !border !border-[#E4E7EC] !bg-white px-6 text-[14px] !font-medium text-[#667085] shadow-none hover:!border-[#E4E7EC] hover:!bg-white hover:!text-[#667085]';

interface UniversalSearchPageProps {
  roRegionId?: string | null;
  gdCountry?: string | null;
}

const SCOPE_LABELS_FALLBACK: Record<SearchScope, string> = {
  all: 'All',
  title: 'Field Fix Title',
  part_number: 'Part Numbers',
  vin: 'VIN',
  accounting_order: 'Accounting Order No.',
  wsc: 'WSC Code',
};

const MATCH_FIELD_ORDER: Exclude<SearchScope, 'all'>[] = [
  'title',
  'wsc',
  'vin',
  'part_number',
  'accounting_order',
];

function rowMatchesField(row: FieldFixSearchRow, lowerq: string, field: Exclude<SearchScope, 'all'>): boolean {
  const has = (s?: string | null) => !!s && s.toLowerCase().includes(lowerq);
  switch (field) {
    case 'title':
      return has(row.name);
    case 'wsc':
      return has(row.wsc_code) || !!(row.wsc_codes || []).some((c) => has(c));
    case 'vin':
      return !!(row.vins || []).some((v) => has(v));
    case 'part_number':
      return !!(row.part_numbers || []).some((p) => has(p));
    case 'accounting_order':
      return has(row.mftbc_accounting_order);
    default:
      return false;
  }
}

function buildMatchedInLine(
  rows: FieldFixSearchRow[],
  q: string,
  scope: SearchScope,
  scopeLabel: (s: SearchScope) => string,
  variousLabel: string,
): string {
  /** Scoped search: always show which field is searched (even before user types). */
  if (scope !== 'all') {
    return scopeLabel(scope);
  }
  const trimmed = q.trim();
  /** No keywords: show every indexed field (browse / filters-only), same as reference layout. */
  if (!trimmed) {
    return MATCH_FIELD_ORDER.map((f) => scopeLabel(f)).join(', ');
  }
  const lower = trimmed.toLowerCase();
  const hit = new Set<Exclude<SearchScope, 'all'>>();
  for (const row of rows.slice(0, 40)) {
    for (const f of MATCH_FIELD_ORDER) {
      if (rowMatchesField(row, lower, f)) hit.add(f);
    }
  }
  if (hit.size === 0) return rows.length > 0 ? variousLabel : '';
  return MATCH_FIELD_ORDER.filter((f) => hit.has(f))
    .map((f) => scopeLabel(f))
    .join(', ');
}

function ActiveFiltersBarContent({
  chips,
  onRemoveChip,
  label,
  emptyLabel,
  removeAriaLabel,
}: {
  chips: { key: keyof BoxFilters; label: string }[];
  onRemoveChip: (key: keyof BoxFilters) => void;
  label: string;
  emptyLabel: string;
  removeAriaLabel: string;
}) {
  return (
    <>
      <span className="text-[13px] font-semibold text-[#364153]">{label}</span>
      {chips.length === 0 ? (
        <span className="text-[13px] text-[#6A7282]">{emptyLabel}</span>
      ) : (
        chips.map((chip) => (
          <span
            key={chip.key}
            className="inline-flex max-w-full items-center gap-1 rounded-[8px] border-0 bg-[#D7DEE8] px-2.5 py-1 text-[12px] font-medium text-[#364153]"
          >
            <span className="truncate">{chip.label}</span>
            <button
              type="button"
              className="ml-0.5 shrink-0 rounded p-0.5 text-[#364153]/70 hover:bg-black/5 hover:text-[#364153]"
              aria-label={removeAriaLabel}
              onClick={() => onRemoveChip(chip.key)}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))
      )}
    </>
  );
}

export function UniversalSearchPage({ roRegionId, gdCountry }: UniversalSearchPageProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const [filtersPanelOpen, setFiltersPanelOpen] = useState(false);

  // Pending filters: user edits these freely; applied filters are committed via "Filter" or auto on select.
  const [pending, setPending] = useState<BoxFilters>({});
  const [applied, setApplied] = useState<BoxFilters>({});
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [paging, setPaging] = useState(false);
  const loadSeqRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);
  const isFirstUrlHydrateRef = useRef(true);
  const [data, setData] = useState<FieldFixSearchResponse | null>(null);
  const [vinData, setVinData] = useState<VinSearchResponse | null>(null);
  const [vinSearchError, setVinSearchError] = useState<string | null>(null);

  const [regions, setRegions] = useState<Region[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [vehicleModels, setVehicleModels] = useState<VehicleModel[]>([]);

  const [releaseSheet, setReleaseSheet] = useState<{
    panel: DrilldownPanelKey;
    row: FieldFixSearchRow;
  } | null>(null);

  const [partsDialog, setPartsDialog] = useState<{
    open: boolean;
    fieldFixId: string | null;
    cftNumber?: string | null;
    label?: string;
    fallbackPartNumbers?: string[];
  }>({ open: false, fieldFixId: null });

  useEffect(() => {
    void api.master.getRegions().then(setRegions).catch(() => setRegions([]));
    void api.master.getVehicleModels().then(setVehicleModels).catch(() => setVehicleModels([]));
  }, []);

  useEffect(() => {
    void api.master.getCountries().then(setCountries).catch(() => setCountries([]));
  }, []);

  // Initialize state from URL once on mount (and on navigation to the page).
  useEffect(() => {
    const nextQuery = (searchParams.get('q') || '').trim();
    const nextScopeRaw = (searchParams.get('scope') as SearchScope) || 'all';
    const nextScope: SearchScope = SCOPE_OPTIONS.includes(nextScopeRaw)
      ? nextScopeRaw
      : 'all';
    const incoming: BoxFilters = {
      type: searchParams.get('type') || undefined,
      status: searchParams.get('status') || undefined,
      region_id: searchParams.get('region_id') || undefined,
      country_id: searchParams.get('country_id') || undefined,
      vehicle_model_id: searchParams.get('vehicle_model_id') || undefined,
      release_date_from: searchParams.get('release_date_from') || undefined,
      end_date_to: searchParams.get('end_date_to') || undefined,
      cft_number: searchParams.get('cft_number') || undefined,
      wsc_code: searchParams.get('wsc_code') || undefined,
    };
    setQuery(nextQuery);
    setScope(nextScope);
    setPending(incoming);
    setApplied(incoming);
    setPage(1);
    if (isFirstUrlHydrateRef.current) {
      isFirstUrlHydrateRef.current = false;
      setSubmittedQuery(nextQuery);
      setSubmittedScope(nextScope);
      setHasSearched(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const [submittedQuery, setSubmittedQuery] = useState('');
  const [submittedScope, setSubmittedScope] = useState<SearchScope>('all');
  const [hasSearched, setHasSearched] = useState(false);

  const syncSearchToUrl = useCallback(
    (next: { q: string; scope: SearchScope; filters: BoxFilters }) => {
      const params = new URLSearchParams(searchParams);
      if (next.q) params.set('q', next.q);
      else params.delete('q');
      if (next.scope === 'all') params.delete('scope');
      else params.set('scope', next.scope);
      const entries: [keyof BoxFilters, string][] = [
        ['type', 'type'],
        ['status', 'status'],
        ['vehicle_model_id', 'vehicle_model_id'],
        ['release_date_from', 'release_date_from'],
        ['end_date_to', 'end_date_to'],
        ['cft_number', 'cft_number'],
        ['wsc_code', 'wsc_code'],
      ];
      for (const [stateKey, paramKey] of entries) {
        const v = next.filters[stateKey];
        if (v && !Array.isArray(v)) params.set(paramKey, String(v));
        else params.delete(paramKey);
      }
      const regionIds = joinIdList(next.filters.region_ids);
      if (regionIds) params.set('region_ids', regionIds);
      else {
        params.delete('region_ids');
        params.delete('region_id');
      }
      const countryIds = joinIdList(next.filters.country_ids);
      if (countryIds) params.set('country_ids', countryIds);
      else {
        params.delete('country_ids');
        params.delete('country_id');
      }
      setSearchParams(params, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const performSearch = useCallback(() => {
    const seq = ++loadSeqRef.current;
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
      setPaging(false);
    } else {
      setLoading(false);
      setPaging(true);
    }

    const finish = () => {
      if (seq !== loadSeqRef.current) return;
      setLoading(false);
      setPaging(false);
      hasLoadedOnceRef.current = true;
    };

    if (submittedScope === 'vin') {
      setData(null);
      setVinSearchError(null);
      api.search
        .vins({
          q: submittedQuery,
          page,
          pageSize: 10,
          rc_region_id: roRegionId || null,
          gd_country: gdCountry || null,
          status: applied.status,
          type: applied.type,
          region_ids: joinIdList(applied.region_ids),
          country_ids: joinIdList(applied.country_ids),
          vehicle_model_id: applied.vehicle_model_id,
          release_date_from: applied.release_date_from,
          end_date_to: applied.end_date_to,
          cft_number: applied.cft_number,
          wsc_code: applied.wsc_code,
        })
        .then((res) => {
          setVinData(res);
          setVinSearchError(null);
        })
        .catch((err: unknown) => {
          setVinData(null);
          const message =
            err instanceof Error
              ? err.message
              : typeof err === 'string'
                ? err
                : 'VIN search failed';
          setVinSearchError(message);
        })
        .finally(finish);
      return;
    }
    setVinData(null);
    setVinSearchError(null);
    api.search
      .fieldFixes({
        q: submittedQuery,
        scope: submittedScope,
        page,
        pageSize: 10,
        rc_region_id: roRegionId || null,
        gd_country: gdCountry || null,
        status: applied.status,
        type: applied.type,
        region_ids: joinIdList(applied.region_ids),
        country_ids: joinIdList(applied.country_ids),
        vehicle_model_id: applied.vehicle_model_id,
        release_date_from: applied.release_date_from,
        end_date_to: applied.end_date_to,
        cft_number: applied.cft_number,
        wsc_code: applied.wsc_code,
      })
      .then(setData)
      .catch(() => setData(null))
      .finally(finish);
  }, [submittedQuery, submittedScope, page, roRegionId, gdCountry, applied]);

  /** Run API only after Search is clicked, or when changing page on an existing result set. */
  useEffect(() => {
    if (!hasSearched) return;
    performSearch();
  }, [hasSearched, page, performSearch]);

  const runSearchFromUi = useCallback(
    (next: { q: string; scope: SearchScope }) => {
      syncSearchToUrl({ q: next.q, scope: next.scope, filters: applied });
      setSubmittedQuery(next.q);
      setSubmittedScope(next.scope);
      setHasSearched(true);
      setPage(1);
    },
    [applied, syncSearchToUrl],
  );

  const handleSearch = useCallback(() => {
    runSearchFromUi({ q: query.trim(), scope });
  }, [query, scope, runSearchFromUi]);

  const isVinScope = submittedScope === 'vin';
  const rows = data?.results ?? [];
  const vinRows = vinData?.results ?? [];
  const total = isVinScope ? vinData?.total ?? 0 : data?.total ?? 0;
  const pageSize = 10;
  const pageCount = total > 0 ? Math.max(1, Math.ceil(total / pageSize)) : 0;
  const showingFrom = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const showingTo = Math.min(total, page * pageSize);
  const hasAnyRows = isVinScope ? vinRows.length > 0 : rows.length > 0;
  const tableBusy = loading || paging;

  const handleApplyFilters = () => {
    setApplied(pending);
    syncFiltersToUrl(pending);
    setPage(1);
    setFiltersPanelOpen(false);
  };

  const handleClearFilters = () => {
    setPending({});
    setApplied({});
    setPage(1);
    const params = new URLSearchParams(searchParams);
    for (const k of [
      'type',
      'status',
      'region_id',
      'region_ids',
      'country_id',
      'country_ids',
      'vehicle_model_id',
      'release_date_from',
      'end_date_to',
      'cft_number',
      'wsc_code',
    ] as const) {
      params.delete(k);
    }
    setCountrySearch('');
    setRegionSearch('');
    setSearchParams(params, { replace: true });
  };

  const syncFiltersToUrl = useCallback((next: BoxFilters) => {
    const params = new URLSearchParams(searchParams);
    const entries: [keyof BoxFilters, string][] = [
      ['type', 'type'],
      ['status', 'status'],
      ['vehicle_model_id', 'vehicle_model_id'],
      ['release_date_from', 'release_date_from'],
      ['end_date_to', 'end_date_to'],
      ['cft_number', 'cft_number'],
      ['wsc_code', 'wsc_code'],
    ];
    for (const [stateKey, paramKey] of entries) {
      const v = next[stateKey];
      if (v && !Array.isArray(v)) params.set(paramKey, String(v));
      else params.delete(paramKey);
    }
    const regionIds = joinIdList(next.region_ids);
    if (regionIds) params.set('region_ids', regionIds);
    else {
      params.delete('region_ids');
      params.delete('region_id');
    }
    const countryIds = joinIdList(next.country_ids);
    if (countryIds) params.set('country_ids', countryIds);
    else {
      params.delete('country_ids');
      params.delete('country_id');
    }
    setSearchParams(params, { replace: true });
  }, [searchParams, setSearchParams]);

  const removeAppliedFilter = (key: keyof BoxFilters) => {
    const next: BoxFilters = { ...applied, [key]: undefined };
    setPending((p) => ({ ...p, ...next }));
    setApplied((a) => ({ ...a, ...next }));
    syncFiltersToUrl(next);
    setPage(1);
  };

  const handleScopeChange = (next: SearchScope) => {
    setScope(next);
    runSearchFromUi({ q: query.trim(), scope: next });
  };

  const handleExport = async () => {
    const lines: string[] = [];
    if (isVinScope) {
      if (vinRows.length === 0) return;
      const headers = [...VIN_SEARCH_COLUMNS];
      lines.push(headers.map(csvEscape).join(','));
      for (const r of vinRows) {
        lines.push(
          headers.map((col) => csvEscape(String(vinSearchExportValue(r, col)))).join(','),
        );
      }
    } else {
      if (rows.length === 0) return;
      lines.push(
        [
          'Falcon Sync Status',
          'Field Fix Title',
          'Field Fix Type',
          'Release Date (QM)',
          'Release Date (CS)',
          'CFT No.',
          'WSC Codes',
          'Countries',
          'Regions',
          'VINs',
          'Parts',
          'Status',
        ]
          .map(csvEscape)
          .join(','),
      );
      for (const r of rows) {
        lines.push(
          [
            r.status === 'released' ? 'Synced' : 'Pending',
            r.name || r.wsc_code || r.id,
            r.campaign_type || '',
            r.qm_release_date || '',
            '',
            r.cft_number || '',
            (r.wsc_codes || []).join(' | '),
            (r.vin_countries || (r.country_name ? [r.country_name] : [])).join(' | '),
            (r.vin_regions || (r.region_name ? [r.region_name] : [])).join(' | '),
            (r.vins || []).join(' | '),
            (r.part_numbers || []).join(' | '),
            humanizeStatus(r.status),
          ]
            .map(csvEscape)
            .join(','),
        );
      }
    }
    const csv = lines.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `UniversalSearch_${isVinScope ? 'VINs' : 'Results'}_Page_${page}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const appliedFilterChips = useMemo(() => {
    const chips: { key: keyof BoxFilters; label: string }[] = [];
    if (applied.region_ids?.length) {
      chips.push({
        key: 'region_ids',
        label: applied.region_ids
          .map((id) => regions.find((r) => r.id === id)?.name || id)
          .join(', '),
      });
    }
    if (applied.country_ids?.length) {
      chips.push({
        key: 'country_ids',
        label: applied.country_ids
          .map((id) => countries.find((c) => c.id === id)?.name || id)
          .join(', '),
      });
    }
    if (applied.type) chips.push({ key: 'type', label: applied.type });
    if (applied.status) {
      const opt = STATUS_OPTIONS.find((o) => o.value === applied.status);
      chips.push({ key: 'status', label: opt?.label || applied.status });
    }
    if (applied.vehicle_model_id) {
      chips.push({
        key: 'vehicle_model_id',
        label:
          vehicleModels.find((m) => m.id === applied.vehicle_model_id)?.name ||
          applied.vehicle_model_id,
      });
    }
    if (applied.release_date_from) {
      chips.push({
        key: 'release_date_from',
        label: `${t('universalSearch.filters.releaseFrom', 'Release Date')}: ${formatDisplayDate(applied.release_date_from)}`,
      });
    }
    if (applied.end_date_to) {
      chips.push({
        key: 'end_date_to',
        label: `${t('universalSearch.filters.endTo', 'End Date')}: ${formatDisplayDate(applied.end_date_to)}`,
      });
    }
    if (applied.cft_number) {
      chips.push({ key: 'cft_number', label: `CFT: ${applied.cft_number}` });
    }
    if (applied.wsc_code) {
      chips.push({ key: 'wsc_code', label: `WSC: ${applied.wsc_code}` });
    }
    return chips;
  }, [applied, regions, countries, vehicleModels, t]);

  const matchedInSummary = useMemo(
    () =>
      buildMatchedInLine(
        rows,
        submittedQuery,
        submittedScope,
        (s) =>
          t(`universalSearch.scope.${scopeTranslationKey(s)}`, SCOPE_LABELS_FALLBACK[s]),
        t('universalSearch.matchedInVarious', 'Multiple fields'),
      ),
    [rows, submittedQuery, submittedScope, t],
  );

  return (
    <PageContainer data-figma="universal-search-page-v2">
      <PageContent className="max-w-none">
        <PagePanel className="rounded-[12px] border-[#E7E7E7] p-6 shadow-[0px_1px_3px_rgba(16,24,40,0.08)]">
        <h1 className="text-[16px] font-semibold leading-tight text-[#364153]">
          {t('universalSearch.pageTitle', 'Universal Search')}
        </h1>

        {/* Search hero */}
        <div className="mt-5 rounded-[12px] border border-[#E8EAEE] bg-white px-5 py-8 sm:px-8">
          <h2 className="text-center text-[16px] font-medium leading-tight text-[#364153]">
            {t('universalSearch.searchHeroTitle', 'Search Field Fix Data')}
          </h2>
          <p className="mx-auto mt-2 max-w-2xl text-center text-[12px] font-normal leading-relaxed text-[#6A7282]">
            {t(
              'universalSearch.searchHeroSubtitle',
              'Find field fixes by Title, VIN, WSC Code, Part Number, or Accounting Order Number.',
            )}
          </p>

          <div className="mx-auto mt-6 flex max-w-3xl flex-col gap-3 sm:flex-row sm:items-stretch">
            <div className="relative flex min-w-0 flex-1 items-center">
              {/* Match Manage Users: icon in absolute wrap + input with left padding !important so std-input does not collapse pl- */}
              <span
                className="pointer-events-none absolute left-3 top-1/2 z-[1] inline-flex -translate-y-1/2 items-center justify-center text-[#9ca3af]"
                aria-hidden
              >
                <Search className="h-[14px] w-[14px]" strokeWidth={2} />
              </span>
              <Input
                type="text"
                role="searchbox"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSearch();
                  }
                }}
                placeholder={t(
                  'universalSearch.inputPlaceholder',
                  'Search field fixes, VINs, parts…',
                )}
                className="h-11 w-full rounded-[10px] border border-[#e5e7eb] bg-[#f9fafb] py-2 !pl-[2.25rem] pr-3 text-[14px] text-[#475467] shadow-sm placeholder:text-[#9ca3af] focus-visible:border-[#D80C0C] focus-visible:bg-white focus-visible:ring-1 focus-visible:ring-[#D80C0C]/20"
                aria-label={t('universalSearch.inputPlaceholder', 'Search field fixes, VINs, parts…')}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={handleSearch}
              disabled={tableBusy}
              className={OUTLINE_PRIMARY_BUTTON_CLASS}
            >
              {tableBusy ? (
                <Loader2 className="h-[18px] w-[18px] shrink-0 animate-spin text-[#D80C0C]" aria-hidden />
              ) : (
                <Search className="h-[18px] w-[18px] shrink-0 text-[#D80C0C]" />
              )}
              {tableBusy
                ? t('universalSearch.searching', 'Please wait...')
                : t('universalSearch.searchButton', 'Search')}
            </Button>
          </div>

          <div className="mx-auto mt-5 flex max-w-3xl flex-wrap justify-center gap-2">
            {SCOPE_OPTIONS.map((item) => {
              const active = scope === item;
              const label = t(
                `universalSearch.scope.${scopeTranslationKey(item)}`,
                SCOPE_LABELS_FALLBACK[item],
              );
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => handleScopeChange(item)}
                  className={cn(
                    // !font-medium: global Common.css `button { font-weight: 600 }` otherwise wins
                    'inline-flex min-h-[26px] items-center justify-center whitespace-nowrap rounded-[8px] border-0 !px-3 !py-1.5 text-[13px] !font-medium transition-colors',
                    active
                      ? 'bg-[#D80C0C] text-white hover:bg-[#D80C0C]'
                      : 'bg-[#D7DEE8] text-[#364153] hover:brightness-[0.97]',
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active filters + filter actions */}
        <div className="mt-5 flex flex-col gap-3 rounded-[10px] border border-[#E4E7EC] bg-[#F9FAFB] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <ActiveFiltersBarContent
              chips={appliedFilterChips}
              onRemoveChip={removeAppliedFilter}
              label={t('universalSearch.activeFiltersLabel', 'Active Filters:')}
              emptyLabel={t('universalSearch.filters.any', 'Any')}
              removeAriaLabel={t('universalSearch.remove', 'Remove')}
            />
          </div>
          <div className="flex shrink-0 items-center gap-3 border-t border-[#E4E7EC] pt-3 sm:border-t-0 sm:pt-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setFiltersPanelOpen(true)}
              className={OUTLINE_PRIMARY_BUTTON_CLASS}
            >
              <FilterIcon className="h-[18px] w-[18px] shrink-0 text-[#D80C0C]" strokeWidth={2} />
              {t('universalSearch.filters.title', 'Filters')}
            </Button>
            <span className="h-4 w-px bg-[#E4E7EC]" aria-hidden />
            <button
              type="button"
              onClick={handleClearFilters}
              disabled={appliedFilterChips.length === 0}
              className="text-[13px] font-medium text-[#667085] hover:text-[#344054] disabled:pointer-events-none disabled:opacity-40"
            >
              {t('universalSearch.clearAllFilters', 'Clear All')}
            </button>
          </div>
        </div>

        <Sheet open={filtersPanelOpen} onOpenChange={setFiltersPanelOpen}>
          <SheetContent
            side="right"
            className="flex h-full w-full max-h-[100dvh] flex-col gap-0 overflow-hidden border-l border-[#E4E7EC] bg-white p-0 sm:max-w-xl lg:max-w-2xl"
          >
            <SheetHeader className="border-b border-slate-100 px-6 py-4 text-left">
              <SheetTitle className="text-[16px] font-semibold text-[#364153]">
                {t('universalSearch.filters.title', 'Filters')}
              </SheetTitle>
            </SheetHeader>
            <div className="border-b border-slate-100 px-6 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <ActiveFiltersBarContent
                  chips={appliedFilterChips}
                  onRemoveChip={removeAppliedFilter}
                  label={t('universalSearch.activeFiltersLabel', 'Active Filters:')}
                  emptyLabel={t('universalSearch.filters.any', 'Any')}
                  removeAriaLabel={t('universalSearch.remove', 'Remove')}
                />
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
              <div className="flex flex-col gap-4">
                <FilterField label="Release Date">
                  <Input
                    type="date"
                    value={pending.release_date_from || ''}
                    onChange={(e) =>
                      setPending((p) => ({
                        ...p,
                        release_date_from: e.target.value || undefined,
                      }))
                    }
                    className="h-10 w-full rounded-[8px] border-[#E4E7EC] text-[13px] text-[#344054]"
                  />
                </FilterField>

                <FilterField label="End Date">
                  <Input
                    type="date"
                    value={pending.end_date_to || ''}
                    onChange={(e) =>
                      setPending((p) => ({
                        ...p,
                        end_date_to: e.target.value || undefined,
                      }))
                    }
                    className="h-10 w-full rounded-[8px] border-[#E4E7EC] text-[13px] text-[#344054]"
                  />
                </FilterField>

                <FilterField label="Field Fix Type">
                  <DropdownSelect
                    value={pending.type || ''}
                    onValueChange={(value: string) =>
                      setPending((p) => ({ ...p, type: value || undefined }))
                    }
                    placeholder="Select Field Fix Type"
                    triggerClassName={FILTER_DROPDOWN_TRIGGER_CLASS}
                    options={TYPE_OPTIONS.map((type) => ({ value: type, label: type }))}
                  />
                </FilterField>

                <FilterField label="Regional Office">
                  <DropdownSelect
                    value={pending.region_id || ''}
                    onValueChange={(value: string) =>
                      setPending((p) => ({
                        ...p,
                        region_id: value || undefined,
                        country_id: undefined,
                      }))
                    }
                    placeholder="Select Regional Office"
                    triggerClassName={FILTER_DROPDOWN_TRIGGER_CLASS}
                    searchable
                    searchPlaceholder="Search region…"
                    options={regions.map((region) => ({
                      value: region.id,
                      label: region.name,
                    }))}
                  />
                </FilterField>

                <FilterField label="Status">
                  <DropdownSelect
                    value={pending.status || ''}
                    onValueChange={(value: string) =>
                      setPending((p) => ({ ...p, status: value || undefined }))
                    }
                    placeholder="Select Status"
                    triggerClassName={FILTER_DROPDOWN_TRIGGER_CLASS}
                    options={STATUS_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label }))}
                  />
                </FilterField>

                <FilterField label="Country">
                  <MultiSelectDropdown
                    selectedIds={pending.country_ids || []}
                    onChange={(ids) =>
                      setPending((p) => ({
                        ...p,
                        country_ids: ids.length ? ids : undefined,
                      }))
                    }
                    options={countries.map((country) => ({
                      id: country.id,
                      label: country.name,
                    }))}
                    placeholder="All Countries"
                    searchPlaceholder="Search country…"
                    triggerClassName={FILTER_DROPDOWN_TRIGGER_CLASS}
                  />
                </FilterField>

                <FilterField label="Model">
                  <DropdownSelect
                    value={pending.vehicle_model_id || ''}
                    onValueChange={(value: string) =>
                      setPending((p) => ({
                        ...p,
                        vehicle_model_id: value || undefined,
                      }))
                    }
                    placeholder="Select Model"
                    triggerClassName={FILTER_DROPDOWN_TRIGGER_CLASS}
                    searchable
                    searchPlaceholder="Search model…"
                    options={vehicleModels.map((model) => ({
                      value: model.id,
                      label: model.name,
                    }))}
                  />
                </FilterField>
              </div>
            </div>
            <SheetFooter className="flex-shrink-0 flex-row justify-end gap-3 border-t border-slate-100 px-6 py-4 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                onClick={handleClearFilters}
                className={CLEAR_OUTLINE_BUTTON_CLASS}
              >
                {t('universalSearch.filters.clear', 'Clear')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleApplyFilters}
                className={OUTLINE_PRIMARY_BUTTON_CLASS}
              >
                {t('universalSearch.filters.apply', 'Filter')}
              </Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>

        {/* Results — only after user clicks Search */}
        {hasSearched ? (
        <div className="mt-5 min-w-0 max-w-full overflow-hidden rounded-[12px] border border-[#E4E7EC] bg-white shadow-[0px_1px_3px_rgba(16,24,40,0.08)]">
          <div className="flex flex-col gap-3 border-b border-[#EAECF0] bg-white px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="text-[15px] leading-snug sm:text-base">
                <span className="font-semibold tabular-nums text-[#D80C0C]">
                  {total.toLocaleString()}
                </span>
                <span className="font-medium text-[#111827]">
                  {submittedQuery ? (
                    <>
                      {' '}
                      {t('universalSearch.resultsForMiddle', 'results for')}{' '}
                      <span className="whitespace-nowrap">
                        &lsquo;{submittedQuery}&rsquo;
                      </span>
                    </>
                  ) : (
                    <> {t('universalSearch.resultsWord', 'results')}</>
                  )}
                </span>
              </p>
              {matchedInSummary ? (
                <p className="mt-1.5 text-[12px] font-normal leading-relaxed text-[#667085]">
                  <span className="font-medium text-[#475467]">
                    {t('universalSearch.matchedIn', 'Matched in:')}
                  </span>{' '}
                  {matchedInSummary}
                </p>
              ) : null}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={tableBusy || !hasAnyRows}
              className="h-10 min-w-[72px] shrink-0 gap-2 self-start rounded-[8px] !border !border-[#D80C0C] !bg-white !text-[#D80C0C] px-5 shadow-none hover:!bg-[#FEF2F2] disabled:opacity-60"
            >
              <Download className="h-4 w-4 shrink-0 text-[#D80C0C]" />
              Export
            </Button>
          </div>

          <div className="bg-white p-4">
            {isVinScope ? (
              <VinSearchResultsTable
                rows={vinRows}
                loading={loading}
                paging={paging}
                query={submittedQuery}
                error={vinSearchError}
              />
            ) : (
            <div className="relative overflow-hidden rounded-[10px] border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
              {paging && rows.length > 0 ? (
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
              ) : null}
              {loading && rows.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
                  <Loader2 className="h-8 w-8 animate-spin text-[#D80C0C]" aria-hidden />
                  <span className="text-sm font-medium text-slate-700">Please wait...</span>
                </div>
              ) : !tableBusy && rows.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
                    <SearchX className="h-5 w-5 text-slate-500" />
                  </div>
                  <p className="mt-4 text-base font-semibold text-[#344054]">
                    {t('universalSearch.noResults', 'No results found!')}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    {t(
                      'universalSearch.noResultsHint',
                      'Try adjusting your search or filters.',
                    )}
                  </p>
                </div>
              ) : (
                <div
                  className={cn(
                    'max-w-full overflow-x-auto [-webkit-overflow-scrolling:touch]',
                    paging && rows.length > 0 && 'pointer-events-none opacity-40',
                  )}
                >
                  <Table
                    variant="data"
                    withScrollContainer={false}
                    className="min-w-full w-max"
                  >
                  <TableHeader>
                    <TableRow className="border-0 hover:bg-transparent">
                      <TableHead className="whitespace-nowrap">Falcon Sync Status</TableHead>
                      <TableHead className="min-w-[360px] whitespace-nowrap">
                        Field Fix Name
                      </TableHead>
                      <TableHead className="whitespace-nowrap">Field Fix Type</TableHead>
                      <TableHead className="whitespace-nowrap">Release Date (QM)</TableHead>
                      <TableHead className="whitespace-nowrap">Release Date (CS)</TableHead>
                      <TableHead className="whitespace-nowrap">CFT No.</TableHead>
                      <TableHead className="whitespace-nowrap">WSC Code</TableHead>
                      <TableHead className="whitespace-nowrap">Country</TableHead>
                      <TableHead className="whitespace-nowrap">Region</TableHead>
                      <TableHead className="whitespace-nowrap">
                        {t('fieldFix.thVinAffected', 'VIN Affected')}
                      </TableHead>
                      <TableHead className="whitespace-nowrap">Parts</TableHead>
                      <TableHead className="whitespace-nowrap">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => {
                      const title = row.name || row.wsc_code || 'Field Fix';
                      const campaign = (row.campaign_type || '').trim();
                      const vins = (row.vins || []).filter(Boolean);
                      const parts = (row.part_numbers || []).filter(Boolean);
                      const wscCodes = (row.wsc_codes || []).filter(Boolean);
                      const vinCountries =
                        row.vin_countries && row.vin_countries.length > 0
                          ? row.vin_countries
                          : row.country_name
                            ? [row.country_name]
                            : [];
                      const vinRegions =
                        row.vin_regions && row.vin_regions.length > 0
                          ? row.vin_regions
                          : row.region_name
                            ? [row.region_name]
                            : [];
                      return (
                        <TableRow key={row.id} className="align-top">
                          <TableCell>
                            <FalconSyncPill synced={row.status === 'released'} />
                          </TableCell>
                          <TableCell className="min-w-[360px] max-w-[min(520px,55vw)] whitespace-normal">
                            <button
                              type="button"
                              onClick={() => navigate(`/field-fixes/${row.id}`)}
                              className="flex w-full flex-wrap items-baseline justify-start gap-x-1.5 gap-y-0.5 text-left hover:opacity-90"
                            >
                              <span className="text-[13px] font-semibold leading-snug text-[#344054]">
                                <HighlightMatch
                                  text={row.name || title}
                                  query={submittedQuery}
                                />
                              </span>
                              {(row.cft_number ||
                                row.ff_qm_code_number ||
                                row.wsc_code) && (
                                <span className="text-[12px] font-medium leading-snug text-[#667085] tabular-nums">
                                  <HighlightMatch
                                    text={String(
                                      row.cft_number ||
                                        row.ff_qm_code_number ||
                                        row.wsc_code ||
                                        '',
                                    )}
                                    query={submittedQuery}
                                  />
                                </span>
                              )}
                            </button>
                          </TableCell>
                          <TableCell>
                            {campaign ? <CampaignTypeBadge type={campaign} /> : '—'}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-[13px] text-slate-700 tabular-nums">
                            {formatDisplayDate(row.qm_release_date)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-[13px] text-slate-700 tabular-nums">
                            {/* CS Release Date not present in search payload; reuse QM date as display fallback */}
                            {formatDisplayDate(row.qm_release_date)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-[13px] text-slate-700">
                            {row.cft_number || row.ff_qm_code_number || '—'}
                          </TableCell>
                          <TableCell className="!whitespace-normal align-middle py-2">
                            {wscCodes.length === 0 ? (
                              '—'
                            ) : (
                              <div className="flex flex-wrap content-start items-start justify-start gap-1">
                                {parseWscTokens(wscCodes.join(', ')).map((code) => (
                                  <button
                                    key={code}
                                    type="button"
                                    className={cn(
                                      tagWscChipClassCompact,
                                      'cursor-pointer text-left transition hover:brightness-[0.97]',
                                    )}
                                    onClick={() => setReleaseSheet({ panel: 'wsc', row })}
                                  >
                                    <HighlightMatch text={code} query={submittedQuery} />
                                  </button>
                                ))}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="!whitespace-normal align-middle py-2">
                            <button
                              type="button"
                              className={cn(
                                'line-clamp-2 w-full text-left hover:underline',
                                linkActiveBlueTextClass,
                              )}
                              onClick={() => setReleaseSheet({ panel: 'country', row })}
                            >
                              {vinCountries.length
                                ? formatLocationList(vinCountries.join(', '), 2)
                                : '—'}
                            </button>
                          </TableCell>
                          <TableCell className="!whitespace-normal align-middle py-2">
                            <button
                              type="button"
                              className={cn(
                                'line-clamp-2 w-full text-left hover:underline',
                                linkActiveBlueTextClass,
                              )}
                              onClick={() => setReleaseSheet({ panel: 'region', row })}
                            >
                              {vinRegions.length
                                ? formatLocationList(vinRegions.join(', '), 2)
                                : '—'}
                            </button>
                          </TableCell>
                          <TableCell className="whitespace-normal py-2 align-middle">
                            <button
                              type="button"
                              className={cn(
                                'text-left tabular-nums hover:underline',
                                linkActiveBlueTextClass,
                              )}
                              onClick={() => setReleaseSheet({ panel: 'vin', row })}
                            >
                              {vins.length > 0 ? vins.length.toLocaleString() : '—'}
                            </button>
                          </TableCell>
                          <TableCell className="whitespace-normal">
                            <ListActionCell
                              count={parts.length}
                              label="Parts"
                              onView={() =>
                                setPartsDialog({
                                  open: true,
                                  fieldFixId: row.id,
                                  cftNumber: row.cft_number ?? null,
                                  label: title,
                                  fallbackPartNumbers: parts,
                                })
                              }
                            />
                          </TableCell>
                          <TableCell>
                            <StatusPill status={row.status} />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
              )}
            </div>
            )}
          </div>

          {/* Pagination */}
          {(hasAnyRows || tableBusy) && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EAECF0] bg-white px-5 py-3 text-[13px] text-slate-600">
              <p className="flex items-center gap-2">
                {tableBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#D80C0C]" aria-hidden />
                    <span className="font-medium text-slate-700">Please wait...</span>
                  </>
                ) : (
                  <>
                    Showing{' '}
                    <span className="font-semibold text-slate-900">
                      {showingFrom}-{showingTo}
                    </span>{' '}
                    results out of{' '}
                    <span className="font-semibold text-slate-900">
                      {total.toLocaleString()}
                    </span>
                  </>
                )}
              </p>
              <div className="flex items-center gap-2">
                <div className="flex h-8 items-center rounded-[8px] border border-slate-200 bg-white px-3 text-[13px] font-semibold tabular-nums text-slate-700">
                  {page}
                </div>
                <span className="text-[13px] text-slate-500">
                  of {pageCount.toLocaleString()}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8 border-slate-200"
                  disabled={page <= 1 || tableBusy}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label={t('universalSearch.prevPage', 'Previous page')}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8 border-slate-200"
                  disabled={page >= pageCount || tableBusy}
                  onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                  aria-label={t('universalSearch.nextPage', 'Next page')}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </div>
        ) : null}
        </PagePanel>

      <UniversalSearchReleaseSheet
        panel={releaseSheet?.panel ?? null}
        row={releaseSheet?.row ?? null}
        roRegionId={roRegionId}
        gdCountry={gdCountry}
        onOpenChange={(open) => {
          if (!open) setReleaseSheet(null);
        }}
      />
      <KitPartsPreviewDialog
        open={partsDialog.open}
        onOpenChange={(open) => setPartsDialog((prev) => ({ ...prev, open }))}
        fieldFixId={partsDialog.fieldFixId}
        cftNumber={partsDialog.cftNumber}
        fieldFixLabel={partsDialog.label}
        fallbackPartNumbers={partsDialog.fallbackPartNumbers}
      />
      </PageContent>
    </PageContainer>
  );
}

function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="w-full space-y-1.5">
      <div className="text-[12px] font-normal text-[#6A7282]">{label}</div>
      {children}
    </div>
  );
}

function FalconSyncPill({ synced }: { synced: boolean }) {
  return (
    <span
      className={cn(
        fieldFixTableTagClass,
        synced ? tagPalette.completed : tagPalette.inProgress,
      )}
    >
      <CheckCircle2 className="h-3 w-3 shrink-0" />
      {synced ? 'Synced' : 'Pending'}
    </span>
  );
}

function CampaignTypeBadge({ type }: { type: string }) {
  const lower = type.toLowerCase();
  const tone = lower.includes('recall')
    ? tagPalette.campaignRecall
    : lower.includes('service')
      ? tagPalette.campaignService
      : tagPalette.campaignOther;
  return (
    <Badge
      variant="outline"
      className={cn('rounded-[6px] border-0 text-[11px] font-semibold', tone)}
    >
      {type}
    </Badge>
  );
}

function ListActionCell({
  count,
  label,
  onView,
}: {
  count: number;
  label: string;
  onView: () => void;
}) {
  if (count <= 0) {
    return <span className="text-slate-400">—</span>;
  }
  const unit =
    label === 'VIN' ? (count === 1 ? 'VIN' : 'VINs') : count === 1 ? 'Part' : 'Parts';
  return (
    <div className="flex flex-col items-start gap-0.5">
      <span className="whitespace-nowrap text-[13px] tabular-nums text-[#364153]">
        {count.toLocaleString()} {unit}
      </span>
      <button
        type="button"
        onClick={onView}
        aria-label={`View ${label} list`}
        className="whitespace-nowrap text-left text-[12px] font-medium text-[#667085] underline-offset-2 hover:text-[#344054] hover:underline"
      >
        View list
      </button>
    </div>
  );
}

function StatusPill({ status }: { status: string | null }) {
  const human = humanizeStatus(status);
  const s = String(status || '').toLowerCase();
  const tone =
    s === 'released'
      ? cn('border-transparent', tagPalette.completed)
      : s.startsWith('pending') || s === 'hold'
        ? cn('border-transparent', tagPalette.inProgress)
        : s.startsWith('returned')
          ? 'border-red-200 bg-red-50 text-red-700'
          : cn('border-transparent', tagPalette.campaignOther);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
        tone,
      )}
    >
      {human || '—'}
    </span>
  );
}

function scopeTranslationKey(scope: SearchScope): string {
  if (scope === 'part_number') return 'partNumber';
  if (scope === 'accounting_order') return 'accountingOrder';
  return scope;
}

function formatDisplayDate(value?: string | null) {
  if (!value) return '—';
  const iso = String(value).slice(0, 10);
  const parts = iso.split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
}

function humanizeStatus(value?: string | null) {
  return String(value || '')
    .split('_')
    .join(' ')
    .split(' ')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1).toLowerCase() : part))
    .join(' ');
}

function csvEscape(value: string): string {
  const v = String(value ?? '');
  if (/[",\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}
