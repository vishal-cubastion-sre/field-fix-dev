import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type PartsOverviewRow, type PartsOverviewTotals } from "../lib/api";
import {
  dashboardFiltersToPagedParams,
  type DashboardAppliedFilters,
} from "../lib/dashboardFilters";

const EMPTY_TOTALS: PartsOverviewTotals = {
  totalPossibleQty: 0,
  ordersCreatedQty: 0,
  allocatedQty: 0,
  totalShipment: 0,
  partsConsumed: 0,
};

export function usePartsOverviewPagedQuery({
  roRegionId = null,
  pageSize = 10,
  enabled = true,
  filters = {},
}: {
  roRegionId?: string | null;
  pageSize?: number;
  enabled?: boolean;
  filters?: DashboardAppliedFilters;
}) {
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<PartsOverviewRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totals, setTotals] = useState<PartsOverviewTotals>(EMPTY_TOTALS);
  const [totalsLoading, setTotalsLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [paging, setPaging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadSeqRef = useRef(0);
  const totalsSeqRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);

  const filterParams = useMemo(
    () => dashboardFiltersToPagedParams(filters),
    [filters],
  );

  const filterParamsKey = useMemo(() => JSON.stringify(filterParams), [filterParams]);
  const lastLoadedFilterKeyRef = useRef(filterParamsKey);

  useEffect(() => {
    setPage(1);
  }, [roRegionId, filterParamsKey]);

  const loadTotals = useCallback(async () => {
    if (!enabled) return;
    const seq = ++totalsSeqRef.current;
    setTotalsLoading(true);
    try {
      const data = await api.dashboard.getPartsOverviewTotals({
        roRegionId: roRegionId ? String(roRegionId) : undefined,
        filters: filterParams,
      });
      if (seq !== totalsSeqRef.current) return;
      setTotals(data ?? EMPTY_TOTALS);
    } catch {
      if (seq !== totalsSeqRef.current) return;
      setTotals(EMPTY_TOTALS);
    } finally {
      if (seq === totalsSeqRef.current) setTotalsLoading(false);
    }
  }, [enabled, roRegionId, filterParams]);

  useEffect(() => {
    void loadTotals();
  }, [loadTotals]);

  const load = useCallback(async () => {
    if (!enabled) return;
    const filtersChanged = lastLoadedFilterKeyRef.current !== filterParamsKey;
    const requestPage = filtersChanged ? 1 : page;
    if (filtersChanged && page !== 1) {
      lastLoadedFilterKeyRef.current = filterParamsKey;
      setPage(1);
      return;
    }
    lastLoadedFilterKeyRef.current = filterParamsKey;

    const seq = ++loadSeqRef.current;
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
      setPaging(false);
    } else {
      setPaging(true);
    }
    setError(null);
    try {
      const data = await api.dashboard.getPartsOverview({
        roRegionId: roRegionId ? String(roRegionId) : undefined,
        page: requestPage,
        pageSize,
        includeTotals: false,
        filters: filterParams,
      });
      if (seq !== loadSeqRef.current) return;
      setRows(Array.isArray(data.items) ? data.items : []);
      setTotal(data.total ?? 0);
      setTotalPages(Math.max(1, data.totalPages ?? 1));
      hasLoadedOnceRef.current = true;
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      setError(err instanceof Error ? err.message : "Failed to load Parts Overview");
      setRows([]);
      setTotal(0);
      setTotalPages(1);
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
        setPaging(false);
      }
    }
  }, [enabled, page, pageSize, roRegionId, filterParams, filterParamsKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const exportAllRows = useCallback(async () => {
    const data = await api.dashboard.getPartsOverview({
      roRegionId: roRegionId ? String(roRegionId) : undefined,
      page: 1,
      limit: Math.min(500, Math.max(total, 1)),
      includeTotals: true,
      filters: filterParams,
    });
    return data.items ?? [];
  }, [roRegionId, total, filterParams]);

  return {
    rows,
    total,
    totals,
    totalsLoading,
    currentPage: page,
    totalPages,
    pageSize,
    loading,
    paging,
    error,
    setPage,
    reload: async () => {
      await Promise.all([load(), loadTotals()]);
    },
    exportAllRows,
  };
}
