import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { viewTypeToApiView, type FieldFixTabCounts } from "../app/lib/fieldFixListViews";
import { mapDbToFieldFix, type FieldFix } from "../app/App";
import { useDebouncedValue } from "./useDebouncedValue";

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

  const apiView = useMemo(() => viewTypeToApiView(viewType), [viewType]);

  useEffect(() => {
    setSearchInput(qFromUrl);
  }, [qFromUrl]);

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

  const load = useCallback(async () => {
    if (!enabled) return;
    const seq = ++loadSeqRef.current;
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    }
    try {
      const q = (searchParams.get("q") || "").trim();
      const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
      const scopeParams = {
        portal_role: portalRole,
        rc_region_id: roRegionId || undefined,
        gd_country: gdCountry || undefined,
      };

      const [paged, counts] = await Promise.all([
        api.fieldFixes.getPaged({
          page,
          pageSize: PAGE_SIZE,
          q: q || undefined,
          view: apiView,
          ...scopeParams,
        }),
        api.fieldFixes.getTabCounts(scopeParams),
      ]);

      if (seq !== loadSeqRef.current) return;

      setItems(paged.items.map(mapDbToFieldFix));
      setTotal(paged.total);
      setTabCounts(counts);
      hasLoadedOnceRef.current = true;
    } catch (err) {
      console.error("[useFieldFixListQuery] load failed", err);
      if (seq === loadSeqRef.current) {
        setItems([]);
        setTotal(0);
      }
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [enabled, searchParams, portalRole, roRegionId, gdCountry, apiView]);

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
    void load();
  }, [load]);

  const exportCsv = useCallback(async () => {
    const q = (searchParams.get("q") || "").trim();
    const blob = await api.fieldFixes.exportListCsv({
      q: q || undefined,
      view: apiView,
      portal_role: portalRole,
      rc_region_id: roRegionId || undefined,
      gd_country: gdCountry || undefined,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `field-fix-list_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [searchParams, apiView, portalRole, roRegionId, gdCountry]);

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
  };
}
