import { useCallback, useEffect, useRef, useState } from "react";
import { api, type BudgetOverviewRow } from "../lib/api";

export function useBudgetOverviewPagedQuery({
  roRegionId = null,
  pageSize = 10,
  enabled = true,
}: {
  roRegionId?: string | null;
  pageSize?: number;
  enabled?: boolean;
}) {
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<BudgetOverviewRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [paging, setPaging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadSeqRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);

  useEffect(() => {
    setPage(1);
  }, [roRegionId]);

  const load = useCallback(async () => {
    if (!enabled) return;
    const seq = ++loadSeqRef.current;
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
      setPaging(false);
    } else {
      setPaging(true);
    }
    setError(null);
    try {
      const data = await api.dashboard.getBudgetOverview({
        roRegionId: roRegionId ? String(roRegionId) : undefined,
        page,
        pageSize,
      });
      if (seq !== loadSeqRef.current) return;
      setRows(Array.isArray(data.items) ? data.items : []);
      setTotal(data.total ?? 0);
      setTotalPages(Math.max(1, data.totalPages ?? 1));
      hasLoadedOnceRef.current = true;
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      setError(err instanceof Error ? err.message : "Failed to load Budget Overview");
      setRows([]);
      setTotal(0);
      setTotalPages(1);
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
        setPaging(false);
      }
    }
  }, [enabled, page, pageSize, roRegionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const exportAllCsv = useCallback(async () => {
    const data = await api.dashboard.getBudgetOverview({
      roRegionId: roRegionId ? String(roRegionId) : undefined,
      page: 1,
      limit: Math.min(500, Math.max(total, 1)),
    });
    return data.items ?? [];
  }, [roRegionId, total]);

  return {
    rows,
    total,
    currentPage: page,
    totalPages,
    pageSize,
    loading,
    paging,
    error,
    setPage,
    reload: load,
    exportAllRows: exportAllCsv,
  };
}
