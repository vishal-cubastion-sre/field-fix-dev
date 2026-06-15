import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, type Country, type Region, type VehicleModel } from "../lib/api";
import { viewTypeToApiView, type FieldFixTabCounts } from "../app/lib/fieldFixListViews";
import { mapDbToFieldFix, type FieldFix } from "../app/App";
import { useDebouncedValue } from "./useDebouncedValue";
import {
  EMPTY_FIELD_FIX_COLUMN_FILTERS,
  fieldFixColumnFilterClearPatch,
  fieldFixColumnFiltersToPagedParams,
  type FieldFixColumnFilters,
  type FieldFixColumnFilterLovs,
} from "../lib/fieldFixColumnFilters";

function isColumnFilterValueActive(
  filters: FieldFixColumnFilters,
  key: keyof FieldFixColumnFilters,
): boolean {
  const v = filters[key];
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "number") return v !== 0 && v != null;
  return v !== "" && v != null && v !== undefined;
}

const PAGE_SIZE = 10;

export interface UseFieldFixListQueryOptions {
  viewType: string;
  portalRole: string;
  roRegionId?: string | null;
  gdCountry?: string | null;
  enabled?: boolean;
}

export function useFieldFixListQuery({
  viewType,
  portalRole,
  roRegionId = null,
  gdCountry = null,
  enabled = true,
}: UseFieldFixListQueryOptions) {
  const [searchParams, setSearchParams] = useSearchParams();
  const pageFromUrl = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
  const qFromUrl = searchParams.get("q") || "";

  const [searchInput, setSearchInput] = useState(qFromUrl);
  const debouncedQ = useDebouncedValue(searchInput, 400);

  const [items, setItems] = useState<FieldFix[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [tabCounts, setTabCounts] = useState<FieldFixTabCounts | null>(null);
  const loadSeqRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);

  const [openFilterColumn, setOpenFilterColumn] = useState<string | null>(null);
  const [countrySearch, setCountrySearch] = useState("");
  const [regionSearch, setRegionSearch] = useState("");
  const [modelSearch, setModelSearch] = useState("");

  const [regions, setRegions] = useState<Region[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [vehicleModels, setVehicleModels] = useState<VehicleModel[]>([]);

  const [columnFilterDraft, setColumnFilterDraft] = useState<FieldFixColumnFilters>(
    EMPTY_FIELD_FIX_COLUMN_FILTERS,
  );
  const [committedColumnFilters, setCommittedColumnFilters] = useState<FieldFixColumnFilters>(
    EMPTY_FIELD_FIX_COLUMN_FILTERS,
  );
  const columnFilterDraftRef = useRef(columnFilterDraft);
  columnFilterDraftRef.current = columnFilterDraft;
  const committedColumnFiltersRef = useRef(committedColumnFilters);
  committedColumnFiltersRef.current = committedColumnFilters;
  const countriesRef = useRef(countries);
  countriesRef.current = countries;

  const apiView = useMemo(() => viewTypeToApiView(viewType), [viewType]);

  useEffect(() => {
    setSearchInput(qFromUrl);
  }, [qFromUrl]);

  useEffect(() => {
    if (!enabled) return;
    void Promise.all([
      api.master.getRegions().catch(() => [] as Region[]),
      api.master.getCountries().catch(() => [] as Country[]),
      api.master.getVehicleModels().catch(() => [] as VehicleModel[]),
    ]).then(([r, c, m]) => {
      setRegions(Array.isArray(r) ? r : []);
      setCountries(Array.isArray(c) ? c : []);
      setVehicleModels(Array.isArray(m) ? m : []);
    });
  }, [enabled]);

  const syncUrl = useCallback(
    (page: number, q: string) => {
      const next = new URLSearchParams();
      if (page > 1) next.set("page", String(page));
      if (q.trim()) next.set("q", q.trim());
      setSearchParams(next, { replace: true });
    },
    [setSearchParams],
  );

  useEffect(() => {
    if (!enabled) return;
    const q = debouncedQ.trim();
    if (q !== qFromUrl) {
      syncUrl(1, q);
    }
  }, [debouncedQ, qFromUrl, syncUrl, enabled]);

  const currentPage = pageFromUrl;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE) || 1);
  const endIndex = Math.min(currentPage * PAGE_SIZE, total);

  const scopeParams = useMemo(
    () => ({
      portal_role: portalRole,
      rc_region_id: roRegionId || undefined,
      gd_country: gdCountry || undefined,
    }),
    [portalRole, roRegionId, gdCountry],
  );

  const columnFilterParams = useMemo(
    () => fieldFixColumnFiltersToPagedParams(committedColumnFilters, countries),
    [committedColumnFilters, countries],
  );

  const loadTabCounts = useCallback(async () => {
    if (!enabled) return;
    try {
      const counts = await api.fieldFixes.getTabCounts(scopeParams);
      setTabCounts(counts);
    } catch (err) {
      console.error("[useFieldFixListQuery] tab counts failed", err);
      setTabCounts(null);
    }
  }, [enabled, scopeParams]);

  useEffect(() => {
    void loadTabCounts();
  }, [loadTabCounts]);

  const load = useCallback(async () => {
    if (!enabled) return;
    const seq = ++loadSeqRef.current;
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    }
    try {
      const q = (searchParams.get("q") || "").trim();
      const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
      const filterParams = fieldFixColumnFiltersToPagedParams(
        committedColumnFiltersRef.current,
        countriesRef.current,
      );

      const paged = await api.fieldFixes.getPaged({
        page,
        pageSize: PAGE_SIZE,
        q: q || undefined,
        view: apiView,
        ...scopeParams,
        ...filterParams,
      });

      if (seq !== loadSeqRef.current) return;

      setItems(paged.items.map(mapDbToFieldFix));
      setTotal(paged.total);
      hasLoadedOnceRef.current = true;
    } catch (err) {
      console.error("[useFieldFixListQuery] load failed", err);
      if (seq === loadSeqRef.current) {
        setItems([]);
        setTotal(0);
      }
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [enabled, searchParams, scopeParams, apiView, committedColumnFilters]);

  useEffect(() => {
    void load();
  }, [load]);

  const setPage = useCallback(
    (page: number) => {
      syncUrl(page, searchParams.get("q") || "");
    },
    [searchParams, syncUrl],
  );

  const setSearchQuery = useCallback((value: string) => {
    setSearchInput(value);
  }, []);

  const refetch = useCallback(() => {
    void loadTabCounts();
    void load();
  }, [load, loadTabCounts]);

  const patchColumnFilterDraft = useCallback((patch: Partial<FieldFixColumnFilters>) => {
    setColumnFilterDraft((prev) => {
      const next = { ...prev, ...patch };
      columnFilterDraftRef.current = next;
      return next;
    });
  }, []);

  const applyColumnFilters = useCallback(() => {
    const next = { ...columnFilterDraftRef.current };
    committedColumnFiltersRef.current = next;
    setCommittedColumnFilters(next);
    setColumnFilterDraft(next);
    setOpenFilterColumn(null);
    syncUrl(1, searchParams.get("q") || "");
  }, [searchParams, syncUrl]);

  const clearColumnFilter = useCallback(
    (columnId: string) => {
      const patch = fieldFixColumnFilterClearPatch(columnId);
      const next = { ...committedColumnFiltersRef.current, ...patch };
      columnFilterDraftRef.current = next;
      committedColumnFiltersRef.current = next;
      setColumnFilterDraft(next);
      setCommittedColumnFilters(next);
      if (columnId === "country") setCountrySearch("");
      if (columnId === "region") setRegionSearch("");
      if (columnId === "model") setModelSearch("");
      setOpenFilterColumn(null);
      syncUrl(1, searchParams.get("q") || "");
    },
    [searchParams, syncUrl],
  );

  const clearColumnFilters = useCallback(() => {
    columnFilterDraftRef.current = EMPTY_FIELD_FIX_COLUMN_FILTERS;
    committedColumnFiltersRef.current = EMPTY_FIELD_FIX_COLUMN_FILTERS;
    setColumnFilterDraft(EMPTY_FIELD_FIX_COLUMN_FILTERS);
    setCommittedColumnFilters(EMPTY_FIELD_FIX_COLUMN_FILTERS);
    setCountrySearch("");
    setRegionSearch("");
    setModelSearch("");
    setOpenFilterColumn(null);
  }, []);

  const isColumnFilterActive = useCallback(
    (key: keyof FieldFixColumnFilters) => isColumnFilterValueActive(committedColumnFilters, key),
    [committedColumnFilters],
  );

  const clearAllFilters = useCallback(() => {
    setSearchQuery("");
    clearColumnFilters();
    syncUrl(1, "");
  }, [setSearchQuery, clearColumnFilters, syncUrl]);

  const openColumnFilter = useCallback(
    (columnId: string) => {
      setColumnFilterDraft(committedColumnFilters);
      setOpenFilterColumn(columnId);
    },
    [committedColumnFilters],
  );

  const exportCsv = useCallback(async () => {
    const q = (searchParams.get("q") || "").trim();
    const blob = await api.fieldFixes.exportListCsv({
      q: q || undefined,
      view: apiView,
      portal_role: portalRole,
      rc_region_id: roRegionId || undefined,
      gd_country: gdCountry || undefined,
      ...columnFilterParams,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `field-fix-list_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [searchParams, apiView, portalRole, roRegionId, gdCountry, columnFilterParams]);

  const filterLovs: FieldFixColumnFilterLovs = useMemo(
    () => ({ regions, countries, vehicleModels }),
    [regions, countries, vehicleModels],
  );

  return {
    items,
    total,
    currentPage,
    totalPages,
    endIndex,
    pageSize: PAGE_SIZE,
    loading,
    tabCounts,
    searchQuery: searchInput,
    setSearchQuery,
    setPage,
    refetch,
    exportCsv,
    columnFilters: committedColumnFilters,
    columnFilterDraft,
    patchColumnFilterDraft,
    applyColumnFilters,
    clearColumnFilter,
    clearColumnFilters,
    clearAllFilters,
    isColumnFilterActive,
    openFilterColumn,
    setOpenFilterColumn,
    openColumnFilter,
    filterLovs,
    countrySearch,
    setCountrySearch,
    regionSearch,
    setRegionSearch,
    modelSearch,
    setModelSearch,
  };
}
