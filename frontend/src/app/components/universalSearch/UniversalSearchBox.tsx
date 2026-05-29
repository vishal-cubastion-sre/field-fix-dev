import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Search,
  SearchX,
  Truck,
  X,
} from 'lucide-react';
import { api } from '../../../lib/api';
import type {
  Country,
  FieldFixSearchResponse,
  FieldFixSearchRow,
  RecentSearchEntry,
  Region,
  SearchScope,
  VehicleModel,
} from '../../../lib/api';
import { Input } from '../ui/input';
import { cn } from '../ui/utils';
import { HighlightMatch } from './HighlightMatch';

/* ---------- constants ---------- */

const SCOPE_KEYS: SearchScope[] = [
  'all',
  'title',
  'part_number',
  'vin',
  'accounting_order',
  'wsc',
];

const SCOPE_LABEL_KEY: Record<SearchScope, string> = {
  all: 'universalSearch.scope.all',
  title: 'universalSearch.scope.title',
  part_number: 'universalSearch.scope.partNumber',
  vin: 'universalSearch.scope.vin',
  accounting_order: 'universalSearch.scope.accountingOrder',
  wsc: 'universalSearch.scope.wsc',
};

const TYPE_OPTIONS = ['Service', 'Recall', 'Fix Before Registration'] as const;

// Grouped, user-facing statuses. Each label maps to a comma-separated list of
// underlying ff.status enum values that the backend accepts.
const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'draft,archived', label: 'Yet to Start' },
  {
    value:
      'pending_fa_staff,pending_pst_l4,pending_qm_l4,pending_qm_l3,pending_cshq,pending_cs_approval,pending_rc,pending_gd',
    label: 'In Progress',
  },
  { value: 'released', label: 'Completed' },
  { value: 'hold', label: 'On Hold' },
  { value: 'returned,returned_to_creator', label: 'Returned' },
];

const PAGE_SIZE = 4;
const MAX_RECENTS = 10;

/* ---------- inline styles (defeat global `button {}` rule in Common.css) ---------- */

const resetButtonStyle: CSSProperties = {
  padding: 0,
  fontSize: 'inherit',
  fontWeight: 'inherit',
  letterSpacing: 'normal',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 0,
  background: 'transparent',
  border: 'none',
  color: 'inherit',
  cursor: 'pointer',
  transition: 'none',
};

const scopeChipBaseStyle: CSSProperties = {
  padding: '4px 12px',
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: 'normal',
  borderRadius: 9999,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 0,
  border: 'none',
  cursor: 'pointer',
  transition: 'background-color 120ms ease',
  lineHeight: 1.4,
};

const pillBaseStyle: CSSProperties = {
  padding: '0 12px',
  fontSize: 12,
  fontWeight: 500,
  letterSpacing: 'normal',
  height: 32,
  borderRadius: 9999,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'flex-start',
  gap: 6,
  border: '1px solid #E2E8F0',
  background: '#FFFFFF',
  cursor: 'pointer',
  lineHeight: 1,
};

const linkLikeStyle: CSSProperties = {
  ...resetButtonStyle,
  fontSize: 12,
  fontWeight: 600,
};

/* ---------- status + type helpers ---------- */

type StatusDisplay = {
  label: string;
  dotClass: string;
  textClass: string;
};

function getStatusDisplay(status?: string | null): StatusDisplay {
  const s = String(status || '').toLowerCase();
  if (s === 'released')
    return { label: 'Completed', dotClass: 'bg-[#A0F1BD]', textClass: 'text-[#364153]' };
  if (s.startsWith('pending'))
    return { label: 'In Progress', dotClass: 'bg-[#F0D6A1]', textClass: 'text-[#364153]' };
  if (s === 'draft' || s === 'archived') return { label: 'Yet to Start', dotClass: 'bg-amber-500', textClass: 'text-amber-600' };
  if (s === 'hold')
    return { label: 'On Hold', dotClass: 'bg-[#F0D6A1]', textClass: 'text-[#364153]' };
  if (s.startsWith('returned')) return { label: 'Returned', dotClass: 'bg-rose-500', textClass: 'text-rose-600' };
  return { label: status ? status.replace(/_/g, ' ') : 'Unknown', dotClass: 'bg-slate-400', textClass: 'text-slate-600' };
}

function getCampaignTypeChipClass(type?: string | null): string {
  const t = String(type || '').toLowerCase();
  if (t === 'service') return 'bg-[#C75555] text-white';
  if (t === 'recall') return 'bg-[#449762] text-white';
  if (t.startsWith('fix')) return 'bg-[#D7DEE8] text-[#364153]';
  return 'bg-[#D7DEE8] text-[#364153]';
}

function formatDateShort(d?: string | null): string {
  if (!d) return '';
  const iso = String(d).slice(0, 10);
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const [y, m, day] = parts;
  return `${day}-${m}-${y}`;
}

/* ---------- main component ---------- */

interface UniversalSearchBoxProps {
  roRegionId?: string | null;
  gdCountry?: string | null;
  className?: string;
}

interface BoxFilters {
  type?: string;
  status?: string;
  region_id?: string;
  country_id?: string;
  vehicle_model_id?: string;
  release_date_from?: string;
  end_date_to?: string;
}

export function UniversalSearchBox({ roRegionId, gdCountry, className }: UniversalSearchBoxProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const [debounced, setDebounced] = useState('');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<FieldFixSearchResponse | null>(null);
  const [recents, setRecents] = useState<RecentSearchEntry[]>([]);
  const [recentsLoading, setRecentsLoading] = useState(false);
  const [page, setPage] = useState(1);

  const [filters, setFilters] = useState<BoxFilters>({});

  // LOVs
  const [regions, setRegions] = useState<Region[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [vehicleModels, setVehicleModels] = useState<VehicleModel[]>([]);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const debounceRef = useRef<number | null>(null);

  /* ----- debounce query ----- */
  useEffect(() => {
    if (debounceRef.current != null) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => setDebounced(query.trim()), 250);
    return () => {
      if (debounceRef.current != null) window.clearTimeout(debounceRef.current);
    };
  }, [query]);

  /* ----- fetch recents ----- */
  const fetchRecents = useCallback(async () => {
    setRecentsLoading(true);
    try {
      const res = await api.search.recents.list(MAX_RECENTS);
      setRecents(res.results || []);
    } catch {
      setRecents([]);
    } finally {
      setRecentsLoading(false);
    }
  }, []);

  /* ----- run main search ----- */
  useEffect(() => {
    if (!open) return;
    if (regions.length === 0) void api.master.getRegions().then(setRegions).catch(() => setRegions([]));
    if (vehicleModels.length === 0) {
      void api.master.getVehicleModels().then(setVehicleModels).catch(() => setVehicleModels([]));
    }
  }, [open, regions.length, vehicleModels.length]);

  useEffect(() => {
    if (!open) return;
    void api.master
      .getCountries(filters.region_id)
      .then(setCountries)
      .catch(() => setCountries([]));
  }, [open, filters.region_id]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    if (!debounced) {
      setData(null);
      setLoading(false);
      void fetchRecents();
      return () => {
        cancelled = true;
      };
    }
    setLoading(true);
    api.search
      .fieldFixes({
        q: debounced,
        scope,
        page,
        pageSize: PAGE_SIZE,
        rc_region_id: roRegionId || null,
        gd_country: gdCountry || null,
        status: filters.status,
        type: filters.type,
        region_id: filters.region_id,
        country_id: filters.country_id,
        vehicle_model_id: filters.vehicle_model_id,
        release_date_from: filters.release_date_from,
        end_date_to: filters.end_date_to,
      })
      .then((res) => {
        if (cancelled) return;
        setData(res);
      })
      .catch(() => {
        if (cancelled) return;
        setData({ query: debounced, scope, page, pageSize: PAGE_SIZE, total: 0, results: [] });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, debounced, scope, page, roRegionId, gdCountry, filters, fetchRecents]);

  /* ----- reset page when query, scope, filters change ----- */
  useEffect(() => {
    setPage(1);
  }, [debounced, scope, filters]);

  /* ----- close on outside click ----- */
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!rootRef.current) return;
      if (!rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    if (open) window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [open]);

  /* ----- actions ----- */
  const persistRecent = useCallback(
    async (q: string, selected?: FieldFixSearchRow) => {
      try {
        await api.search.recents.add({
          query: q,
          scope,
          entity_type: selected ? 'field-fix' : null,
          entity_id: selected ? selected.id : null,
        });
      } catch {
        // best-effort
      }
    },
    [scope],
  );

  const submitFullSearch = useCallback(() => {
    const q = query.trim();
    if (q) void persistRecent(q);
    const usp = new URLSearchParams();
    if (q) usp.set('q', q);
    if (scope !== 'all') usp.set('scope', scope);
    if (filters.type) usp.set('type', filters.type);
    if (filters.status) usp.set('status', filters.status);
    if (filters.region_id) usp.set('region_id', filters.region_id);
    if (filters.country_id) usp.set('country_id', filters.country_id);
    if (filters.vehicle_model_id) usp.set('vehicle_model_id', filters.vehicle_model_id);
    if (filters.release_date_from) usp.set('release_date_from', filters.release_date_from);
    if (filters.end_date_to) usp.set('end_date_to', filters.end_date_to);
    navigate(usp.toString() ? `/universal-search?${usp.toString()}` : '/universal-search');
    setOpen(false);
  }, [filters, navigate, persistRecent, query, scope]);

  const pickResult = useCallback(
    (r: FieldFixSearchRow) => {
      void persistRecent(query.trim() || (r.wsc_code || r.name || ''), r);
      navigate(`/field-fixes/${r.id}`);
      setOpen(false);
    },
    [navigate, persistRecent, query],
  );

  const replayRecent = useCallback(
    (r: RecentSearchEntry) => {
      setQuery(r.query);
      setScope((r.scope as SearchScope) || 'all');
      if (r.entity_type === 'field-fix' && r.entity_id) {
        navigate(`/field-fixes/${r.entity_id}`);
        setOpen(false);
      } else {
        const usp = new URLSearchParams();
        usp.set('q', r.query);
        if (r.scope && r.scope !== 'all') usp.set('scope', r.scope);
        navigate(`/universal-search?${usp.toString()}`);
        setOpen(false);
      }
    },
    [navigate],
  );

  const removeRecent = useCallback(
    async (id: string) => {
      setRecents((prev) => prev.filter((r) => r.id !== id));
      try {
        await api.search.recents.remove(id);
      } catch {
        void fetchRecents();
      }
    },
    [fetchRecents],
  );

  const clearAllRecents = useCallback(async () => {
    setRecents([]);
    try {
      await api.search.recents.clear();
    } catch {
      void fetchRecents();
    }
  }, [fetchRecents]);

  const clearFilters = () => setFilters({});

  /* ----- derived ----- */
  const results = data?.results ?? [];
  const total = data?.total ?? 0;
  const pageCount = total > 0 ? Math.max(1, Math.ceil(total / PAGE_SIZE)) : 0;

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      submitFullSearch();
    }
  };

  const hasQuery = debounced.length > 0;

  return (
    <div ref={rootRef} className={cn('relative w-full', className)} data-figma="universal-search-box">
      {/* Input */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 z-[1] h-[14px] w-[14px] -translate-y-1/2 text-[#98A2B3]" />
        <Input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={t('universalSearch.inputPlaceholder', 'Search field fixes, VINs, parts…')}
          className="h-10 w-full rounded-[8px] border-[#F2C9C9] bg-white !pl-11 pr-9 text-[13px] text-[#344054] shadow-[0px_1px_2px_rgba(16,24,40,0.04)] transition-all placeholder:font-medium placeholder:text-[#98A2B3] focus-visible:border-[#E7A9A9] focus-visible:ring-0"
          aria-label={t('universalSearch.inputPlaceholder', 'Search field fixes, VINs, parts…')}
        />
        {query && (
          <button
            type="button"
            aria-label={t('universalSearch.clear', 'Clear search')}
            onClick={() => {
              setQuery('');
              setData(null);
              inputRef.current?.focus();
            }}
            style={{
              ...resetButtonStyle,
              position: 'absolute',
              right: 8,
              top: '50%',
              transform: 'translateY(-50%)',
              height: 24,
              width: 24,
              borderRadius: 9999,
              color: '#94A3B8',
            }}
          >
            <X style={{ height: 14, width: 14 }} />
          </button>
        )}
      </div>

      {/* Dropdown */}
      {open && (
        <div
          className="absolute left-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0px_10px_32px_rgba(16,24,40,0.15)]"
          style={{ width: 'min(640px, calc(100vw - 32px))' }}
          role="listbox"
        >
          {/* ---------- Empty query: Recent Searches ---------- */}
          {!hasQuery && (
            <div className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-semibold text-slate-800">
                  {t('universalSearch.recentSearches', 'Recent Searches')}
                </span>
                {recents.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void clearAllRecents()}
                    style={{ ...linkLikeStyle, color: '#D80C0C' }}
                  >
                    {t('universalSearch.clearAll', 'Clear All')}
                  </button>
                )}
              </div>

              <div className="mt-3 max-h-[360px] overflow-y-auto">
                {recentsLoading && (
                  <div className="flex items-center gap-2 px-1 py-4 text-sm text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t('universalSearch.loading', 'Loading…')}
                  </div>
                )}
                {!recentsLoading && recents.length === 0 && (
                  <div className="px-1 py-6 text-center text-[13px] text-slate-500">
                    {t(
                      'universalSearch.noRecents',
                      'No recent searches yet. Start typing to find field fixes, VINs, part numbers, and more.',
                    )}
                  </div>
                )}
                {!recentsLoading &&
                  recents.map((r, idx) => (
                    <div
                      key={r.id}
                      className={cn(
                        'group flex items-center gap-3 rounded-lg px-2 py-2',
                        idx === 0 ? 'bg-slate-50' : 'hover:bg-slate-50',
                      )}
                    >
                      <Clock className="h-4 w-4 shrink-0 text-slate-400" />
                      <button
                        type="button"
                        onClick={() => replayRecent(r)}
                        style={{
                          ...resetButtonStyle,
                          minWidth: 0,
                          flex: 1,
                          overflow: 'hidden',
                          justifyContent: 'flex-start',
                          textAlign: 'left',
                        }}
                      >
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            fontSize: 13,
                            color: '#334155',
                          }}
                        >
                          {r.query}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={t('universalSearch.remove', 'Remove')}
                        onClick={() => void removeRecent(r.id)}
                        style={{
                          ...resetButtonStyle,
                          padding: 4,
                          borderRadius: 9999,
                          color: '#94A3B8',
                          opacity: idx === 0 ? 1 : 0.6,
                        }}
                      >
                        <X style={{ width: 14, height: 14 }} />
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* ---------- With query: scope chips + filters + results ---------- */}
          {hasQuery && (
            <>
              {/* Scope chips */}
              <div className="flex flex-wrap items-center gap-2 px-4 pt-4">
                {SCOPE_KEYS.map((k) => (
                  <ScopeChip
                    key={k}
                    active={scope === k}
                    onClick={() => setScope(k)}
                    label={t(SCOPE_LABEL_KEY[k])}
                  />
                ))}
              </div>

              {/* Filter bar */}
              <div className="px-4 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-slate-700">
                    {t('universalSearch.filters.title', 'Filters')}
                  </span>
                  <button
                    type="button"
                    onClick={clearFilters}
                    style={{ ...linkLikeStyle, color: '#D80C0C' }}
                  >
                    {t('universalSearch.clearFilters', 'Clear')}
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <DateFilterPill
                    value={filters.release_date_from || ''}
                    placeholder={t('universalSearch.filters.releaseFrom', 'Release Date')}
                    onChange={(v) => setFilters((f) => ({ ...f, release_date_from: v || undefined }))}
                  />
                  <DateFilterPill
                    value={filters.end_date_to || ''}
                    placeholder={t('universalSearch.filters.endTo', 'End Date')}
                    onChange={(v) => setFilters((f) => ({ ...f, end_date_to: v || undefined }))}
                  />
                  <SelectPill
                    placeholder={t('universalSearch.filters.type', 'Type')}
                    value={filters.type || ''}
                    onChange={(v) => setFilters((f) => ({ ...f, type: v || undefined }))}
                    options={TYPE_OPTIONS.map((ty) => ({ value: ty, label: ty }))}
                  />
                  <SelectPill
                    placeholder={t('universalSearch.filters.region', 'Regional Office')}
                    value={filters.region_id || ''}
                    onChange={(v) =>
                      setFilters((f) => ({ ...f, region_id: v || undefined, country_id: undefined }))
                    }
                    options={regions.map((r) => ({ value: r.id, label: r.name }))}
                  />
                  <SelectPill
                    placeholder={t('universalSearch.filters.country', 'Country')}
                    value={filters.country_id || ''}
                    onChange={(v) => setFilters((f) => ({ ...f, country_id: v || undefined }))}
                    options={countries.map((c) => ({ value: c.id, label: c.name }))}
                  />
                  <SelectPill
                    placeholder={t('universalSearch.filters.status', 'Status')}
                    value={filters.status || ''}
                    onChange={(v) => setFilters((f) => ({ ...f, status: v || undefined }))}
                    options={STATUS_OPTIONS}
                  />
                  <SelectPill
                    placeholder={t('universalSearch.filters.model', 'Model')}
                    value={filters.vehicle_model_id || ''}
                    onChange={(v) => setFilters((f) => ({ ...f, vehicle_model_id: v || undefined }))}
                    options={vehicleModels.map((m) => ({ value: m.id, label: m.name }))}
                  />
                </div>
              </div>

              {/* Results header */}
              <div className="mt-3 border-t border-slate-100 bg-white">
                <div className="flex items-center justify-between px-4 py-2.5">
                  <div className="flex items-baseline gap-2">
                    <span className="text-[13px] font-semibold text-slate-700">
                      {t('universalSearch.results', 'Results')}
                    </span>
                    <span className="text-[12px] font-medium text-slate-500">{total}</span>
                  </div>
                  {pageCount > 1 && (
                    <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-1 py-0.5">
                      <span className="px-2 text-[12px] font-semibold text-slate-700">{page}</span>
                      <span className="text-[12px] text-slate-400">
                        {t('universalSearch.pageOf', 'of')} {pageCount}
                      </span>
                      <button
                        type="button"
                        aria-label={t('universalSearch.prevPage', 'Previous page')}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        disabled={page <= 1}
                        style={{
                          ...resetButtonStyle,
                          marginLeft: 4,
                          height: 24,
                          width: 24,
                          borderRadius: 6,
                          color: '#64748B',
                          opacity: page <= 1 ? 0.4 : 1,
                          cursor: page <= 1 ? 'not-allowed' : 'pointer',
                        }}
                      >
                        <ChevronLeft style={{ width: 14, height: 14 }} />
                      </button>
                      <button
                        type="button"
                        aria-label={t('universalSearch.nextPage', 'Next page')}
                        onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                        disabled={page >= pageCount}
                        style={{
                          ...resetButtonStyle,
                          height: 24,
                          width: 24,
                          borderRadius: 6,
                          color: '#64748B',
                          opacity: page >= pageCount ? 0.4 : 1,
                          cursor: page >= pageCount ? 'not-allowed' : 'pointer',
                        }}
                      >
                        <ChevronRight style={{ width: 14, height: 14 }} />
                      </button>
                    </div>
                  )}
                </div>

                {/* Results list */}
                <div className="max-h-[420px] overflow-y-auto px-4 pb-3">
                  {loading && (
                    <div className="flex items-center gap-2 px-1 py-6 text-sm text-slate-500">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t('universalSearch.searching', 'Searching…')}
                    </div>
                  )}
                  {!loading && results.length === 0 && (
                    <EmptyState
                      title={t('universalSearch.noResults', 'No results found!')}
                      hint={t(
                        'universalSearch.noResultsHint',
                        'Try adjusting your search or filters.',
                      )}
                    />
                  )}
                  {!loading && results.length > 0 && (
                    <ul className="space-y-2">
                      {results.map((r) => (
                        <li key={r.id}>
                          <ResultCard row={r} query={debounced} scope={scope} onClick={() => pickResult(r)} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Footer "View All" */}
              {!loading && total > results.length && (
                <button
                  type="button"
                  onClick={submitFullSearch}
                  style={{
                    ...resetButtonStyle,
                    width: '100%',
                    gap: 6,
                    borderTop: '1px solid #F1F5F9',
                    background: '#FFFFFF',
                    padding: '12px 16px',
                    fontSize: 13,
                    fontWeight: 600,
                    color: '#D80C0C',
                  }}
                  data-figma="view-all-results"
                >
                  <span>
                    {t('universalSearch.viewAllCount', 'View All {{count}} Results', { count: total })}
                  </span>
                  <ChevronRight style={{ width: 16, height: 16 }} />
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- sub-components ---------- */

function ScopeChip({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  const style: CSSProperties = {
    ...scopeChipBaseStyle,
    background: active ? '#D80C0C' : '#F1F5F9',
    color: active ? '#FFFFFF' : '#334155',
  };
  return (
    <button type="button" onClick={onClick} style={style} data-figma="scope-chip">
      {label}
    </button>
  );
}

function DateFilterPill({
  value,
  placeholder,
  onChange,
}: {
  value: string;
  placeholder: string;
  onChange: (v: string) => void;
}) {
  const filled = !!value;
  const labelStyle: CSSProperties = {
    ...pillBaseStyle,
    position: 'relative',
    color: filled ? '#1E293B' : '#64748B',
    minWidth: 128,
  };
  return (
    <label style={labelStyle}>
      <CalendarIcon style={{ width: 14, height: 14, flexShrink: 0, color: '#64748B' }} />
      <span
        style={{
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          fontSize: 12,
          fontWeight: filled ? 500 : 400,
        }}
      >
        {filled ? formatDateShort(value) : placeholder}
      </span>
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          opacity: 0,
          cursor: 'pointer',
          border: 'none',
        }}
      />
    </label>
  );
}

function SelectPill({
  value,
  placeholder,
  onChange,
  options,
}: {
  value: string;
  placeholder: string;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  const filled = !!value;
  const selectedLabel = filled ? options.find((o) => o.value === value)?.label || placeholder : placeholder;
  const wrapperStyle: CSSProperties = {
    ...pillBaseStyle,
    position: 'relative',
    color: filled ? '#1E293B' : '#64748B',
    minWidth: 110,
  };
  return (
    <div style={wrapperStyle}>
      <span
        style={{
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          fontSize: 12,
          fontWeight: filled ? 500 : 400,
          flex: 1,
        }}
      >
        {selectedLabel}
      </span>
      <ChevronDown style={{ width: 14, height: 14, flexShrink: 0, color: '#64748B' }} />
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          opacity: 0,
          cursor: 'pointer',
          border: 'none',
        }}
        aria-label={placeholder}
      >
        <option value="">{placeholder}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function ResultCard({
  row,
  query,
  scope,
  onClick,
}: {
  row: FieldFixSearchRow;
  query: string;
  scope: SearchScope;
  onClick: () => void;
}) {
  const statusDisplay = getStatusDisplay(row.status);
  const typeClass = getCampaignTypeChipClass(row.campaign_type);
  const matchedField = detectMatchField(row, query, scope);
  const code = row.wsc_code || row.id;

  const cardStyle: CSSProperties = {
    ...resetButtonStyle,
    width: '100%',
    gap: 12,
    borderRadius: 12,
    border: '1px solid #E2E8F0',
    background: '#FFFFFF',
    padding: '12px 16px',
    textAlign: 'left',
    justifyContent: 'flex-start',
    alignItems: 'center',
  };
  return (
    <button
      type="button"
      onClick={onClick}
      style={cardStyle}
      className="group hover:bg-slate-50/60"
      data-figma="result-card"
    >
      <div className="min-w-0 flex-1">
        {/* Line 1: Code + Type chip + Status dot */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-semibold text-slate-900">
            <HighlightMatch text={code} query={query} />
          </span>
          {row.campaign_type && (
            <span className={cn('rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider', typeClass)}>
              {row.campaign_type}
            </span>
          )}
          {row.status && (
            <span className="ml-1 inline-flex items-center gap-1.5">
              <span className={cn('h-1.5 w-1.5 rounded-full', statusDisplay.dotClass)} />
              <span className={cn('text-[11px] font-medium', statusDisplay.textClass)}>
                {statusDisplay.label}
              </span>
            </span>
          )}
        </div>

        {/* Line 2: contextual metadata (date range, model, wsc, vin, etc.) */}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
          {(row.qm_release_date || row.target_end_date) && (
            <span className="inline-flex items-center gap-1.5">
              <CalendarIcon className="h-3 w-3 text-slate-400" />
              {formatDateShort(row.qm_release_date)}
              {row.target_end_date ? ` - ${formatDateShort(row.target_end_date)}` : ''}
            </span>
          )}
          {row.vehicle_model_name && (
            <span className="inline-flex items-center gap-1.5">
              <Truck className="h-3 w-3 text-slate-400" />
              {row.vehicle_model_name}
            </span>
          )}
        </div>

        {/* Line 3: matched field snippet (WSC codes / VINs / Parts / Accounting Order) */}
        {matchedField && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
            <span className="font-medium text-slate-500">{matchedField.label}</span>
            {matchedField.type === 'badges' && matchedField.items.slice(0, 3).map((c) => (
              <span key={c} className="rounded bg-sky-50 px-1.5 py-0.5 font-medium text-sky-700">
                <HighlightMatch text={c} query={query} />
              </span>
            ))}
            {matchedField.type === 'text' && (
              <span className="font-medium text-slate-700">
                <HighlightMatch text={matchedField.value || ''} query={query} />
              </span>
            )}
            {matchedField.type === 'badges' && matchedField.items.length > 3 && (
              <span className="text-slate-400">+{matchedField.items.length - 3}</span>
            )}
          </div>
        )}
      </div>

      <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:text-slate-500" />
    </button>
  );
}

type MatchFieldDisplay =
  | { type: 'badges'; label: string; items: string[] }
  | { type: 'text'; label: string; value: string };

function detectMatchField(
  row: FieldFixSearchRow,
  query: string,
  scope: SearchScope,
): MatchFieldDisplay | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;

  const tryField = (field: SearchScope | 'all'): MatchFieldDisplay | null => {
    if (field === 'wsc') {
      const hits = (row.wsc_codes || []).filter((c) => c?.toLowerCase().includes(q));
      if (hits.length === 0 && !row.wsc_code?.toLowerCase().includes(q)) return null;
      return {
        type: 'badges',
        label: 'WSC Codes:',
        items: hits.length > 0 ? hits : row.wsc_code ? [row.wsc_code] : [],
      };
    }
    if (field === 'vin') {
      const hits = (row.vins || []).filter((v) => v?.toLowerCase().includes(q));
      if (hits.length === 0) return null;
      return { type: 'text', label: 'VINs:', value: hits.slice(0, 2).join(', ') };
    }
    if (field === 'part_number') {
      const hits = (row.part_numbers || []).filter((p) => p?.toLowerCase().includes(q));
      if (hits.length === 0) return null;
      return { type: 'text', label: 'Part Numbers:', value: hits.slice(0, 2).join(', ') };
    }
    if (field === 'accounting_order') {
      if (!row.mftbc_accounting_order?.toLowerCase().includes(q)) return null;
      return { type: 'text', label: 'Accounting Order No:', value: row.mftbc_accounting_order };
    }
    return null;
  };

  // Scope-specific
  if (scope !== 'all' && scope !== 'title') {
    const res = tryField(scope);
    if (res) return res;
  }

  // For "all" or "title", try to find the best match field in priority order
  const priorities: SearchScope[] = ['wsc', 'vin', 'part_number', 'accounting_order'];
  for (const f of priorities) {
    const res = tryField(f);
    if (res) return res;
  }

  // Default: show all WSC codes if any exist
  if ((row.wsc_codes || []).length > 0) {
    return { type: 'badges', label: 'WSC Codes:', items: row.wsc_codes || [] };
  }
  return null;
}

function EmptyState({ title, hint }: { title: string; hint: string }) {
  const iconStyle: CSSProperties = { filter: 'drop-shadow(0 4px 8px rgba(216,12,12,0.12))' };
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      <div className="relative mb-3 flex h-14 w-14 items-center justify-center" style={iconStyle}>
        <SearchX className="h-10 w-10 text-[#D80C0C]" strokeWidth={1.5} />
      </div>
      <p className="text-[14px] font-semibold text-slate-800">{title}</p>
      <p className="mt-1 text-[12px] text-slate-500">{hint}</p>
    </div>
  );
}
