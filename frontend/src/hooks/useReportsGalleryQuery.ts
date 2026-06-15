import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import type { FieldFixSearchRow, VinSearchRow } from "../lib/api";

export interface ReportsGalleryFilters {
  regionIds: string[];
  countryIds: string[];
  fieldFixType: string;
  vehicleModelId: string;
  completionStatus: string;
  fieldFixId: string;
  cftNumber: string;
  wscCode: string;
  dateFrom: string;
  dateTo: string;
}

export type ReportsGalleryTab = "field-fix" | "vin-level";

/** Must match backend REPORTS_GALLERY_EXPORT_MAX_ROWS. */
export const REPORTS_GALLERY_EXPORT_MAX_ROWS = 1000;

export function filtersToApiParams(
  filters: ReportsGalleryFilters,
  tab: ReportsGalleryTab,
): Record<string, string> {
  const p: Record<string, string> = {};
  if (filters.regionIds.length > 0) p.region_ids = filters.regionIds.join(",");
  if (filters.countryIds.length > 0) p.country_ids = filters.countryIds.join(",");
  if (filters.fieldFixType) p.type = filters.fieldFixType;
  if (filters.vehicleModelId) p.vehicle_model_id = filters.vehicleModelId;
  if (filters.fieldFixId) p.field_fix_id = filters.fieldFixId;
  if (filters.cftNumber) p.cft_number = filters.cftNumber;
  if (filters.wscCode) p.wsc_code = filters.wscCode;
  if (filters.completionStatus) p.completion_status = filters.completionStatus;
  if (tab === "field-fix") {
    if (filters.dateFrom) p.release_date_from = filters.dateFrom;
    if (filters.dateTo) p.release_date_to = filters.dateTo;
  } else {
    if (filters.dateFrom) p.completion_date_from = filters.dateFrom;
    if (filters.dateTo) p.completion_date_to = filters.dateTo;
  }
  return p;
}

export function useReportsGalleryQuery({
  activeTab,
  appliedFilters,
  pageSize = 10,
  enabled = true,
}: {
  activeTab: ReportsGalleryTab;
  appliedFilters: ReportsGalleryFilters;
  pageSize?: number;
  enabled?: boolean;
}) {
  const [page, setPage] = useState(1);
  const [fieldFixRows, setFieldFixRows] = useState<FieldFixSearchRow[]>([]);
  const [vinRows, setVinRows] = useState<VinSearchRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [paging, setPaging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadSeqRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);

  useEffect(() => {
    setPage(1);
  }, [activeTab, appliedFilters]);

  const setPageImmediate = useCallback((next: number | ((prev: number) => number)) => {
    if (hasLoadedOnceRef.current) {
      setPaging(true);
    }
    setPage(next);
  }, []);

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
    const filterParams = filtersToApiParams(appliedFilters, activeTab);
    try {
      if (activeTab === "field-fix") {
        const data = await api.search.fieldFixes({
          page,
          pageSize,
          ...filterParams,
        });
        if (seq !== loadSeqRef.current) return;
        setFieldFixRows(data.results ?? []);
        setVinRows([]);
        setTotal(data.total ?? 0);
      } else {
        const data = await api.search.vins({
          page,
          pageSize,
          ...filterParams,
        });
        if (seq !== loadSeqRef.current) return;
        setVinRows(data.results ?? []);
        setFieldFixRows([]);
        setTotal(data.total ?? 0);
      }
      hasLoadedOnceRef.current = true;
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      setError(err instanceof Error ? err.message : "Failed to load reports data");
      setFieldFixRows([]);
      setVinRows([]);
      setTotal(0);
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
        setPaging(false);
      }
    }
  }, [enabled, activeTab, appliedFilters, page, pageSize]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const endIndex = total === 0 ? 0 : Math.min(page * pageSize, total);

  /** First page only, capped at export max (for PDF). */
  const fetchAllForExport = useCallback(async () => {
    const filterParams = filtersToApiParams(appliedFilters, activeTab);
    if (activeTab === "field-fix") {
      const data = await api.search.fieldFixes({
        page: 1,
        pageSize: REPORTS_GALLERY_EXPORT_MAX_ROWS,
        ...filterParams,
      });
      return data.results ?? [];
    }
    const data = await api.search.vins({
      page: 1,
      pageSize: REPORTS_GALLERY_EXPORT_MAX_ROWS,
      ...filterParams,
    });
    return data.results ?? [];
  }, [activeTab, appliedFilters]);

  return {
    fieldFixRows,
    vinRows,
    total,
    page,
    setPage: setPageImmediate,
    pageSize,
    totalPages,
    endIndex,
    loading,
    paging,
    error,
    reload: load,
    fetchAllForExport,
  };
}
