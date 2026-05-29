import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import type { FieldFixProgressSummary } from "../lib/api";
import { mapDbToFieldFix, type FieldFix } from "../app/App";
import {
  dashboardFiltersToPagedParams,
  type DashboardAppliedFilters,
} from "../lib/dashboardFilters";
import { useDebouncedValue } from "./useDebouncedValue.js";

export interface FieldFixPagedScope {
  portalRole: string;
  roRegionId?: string | null;
  gdCountry?: string | null;
}

export interface UseFieldFixPagedQueryOptions extends FieldFixPagedScope {
  pageSize?: number;
  view?: string;
  campaignType?: string | null;
  completionMin?: number | null;
  completionMax?: number | null;
  progressBucket?: string | null;
  includeProgressSummary?: boolean;
  enabled?: boolean;
  /** Header filters from AdminDashboard (applied on Filter click). */
  dashboardFilters?: DashboardAppliedFilters;
}

export function useFieldFixPagedQuery({
  portalRole,
  roRegionId = null,
  gdCountry = null,
  pageSize = 10,
  view = "all",
  campaignType = null,
  completionMin = null,
  completionMax = null,
  progressBucket = null,
  includeProgressSummary = false,
  enabled = true,
  dashboardFilters = {},
}: UseFieldFixPagedQueryOptions) {
  const [searchInput, setSearchInput] = useState("");
  const debouncedQ = useDebouncedValue(searchInput, 400);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<FieldFix[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [progressSummary, setProgressSummary] = useState<FieldFixProgressSummary | null>(null);
  const loadSeqRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);

  useEffect(() => {
    setPage(1);
  }, [
    debouncedQ,
    campaignType,
    progressBucket,
    completionMin,
    completionMax,
    portalRole,
    roRegionId,
    gdCountry,
    view,
  ]);

  const scopeParams = {
    portal_role: portalRole,
    rc_region_id: roRegionId || undefined,
    gd_country: gdCountry || undefined,
  };

  const load = useCallback(async () => {
    if (!enabled) return;
    const seq = ++loadSeqRef.current;
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    }
    try {
      const dash = dashboardFiltersToPagedParams(dashboardFilters);
      const paged = await api.fieldFixes.getPaged({
        page,
        pageSize,
        q: debouncedQ.trim() || dash.q,
        view,
        campaign_type: dash.campaign_type || campaignType || undefined,
        completion_min: dash.completion_min ?? completionMin ?? undefined,
        completion_max: dash.completion_max ?? completionMax ?? undefined,
        progress_bucket: progressBucket || undefined,
        status: dash.status,
        cft_number: dash.cft_number,
        region_id: dash.region_id,
        vehicle_model_id: dash.vehicle_model_id,
        country_names: dash.country_names,
        year: dash.year,
        release_date_from: dash.release_date_from,
        release_date_to: dash.release_date_to,
        include_progress_summary: includeProgressSummary || undefined,
        ...scopeParams,
      });
      if (seq !== loadSeqRef.current) return;
      setItems(paged.items.map(mapDbToFieldFix));
      setTotal(paged.total);
      setProgressSummary(paged.progressSummary ?? null);
      hasLoadedOnceRef.current = true;
    } catch (err) {
      console.error("[useFieldFixPagedQuery] load failed", err);
      if (seq === loadSeqRef.current) {
        setItems([]);
        setTotal(0);
        setProgressSummary(null);
      }
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [
    enabled,
    page,
    pageSize,
    debouncedQ,
    view,
    campaignType,
    completionMin,
    completionMax,
    progressBucket,
    includeProgressSummary,
    portalRole,
    roRegionId,
    gdCountry,
    dashboardFilters,
  ]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize) || 1);
  const endIndex = Math.min(page * pageSize, total);

  const exportCsv = useCallback(async () => {
    const blob = await api.fieldFixes.exportListCsv({
      q: debouncedQ.trim() || undefined,
      view,
      campaign_type: campaignType || undefined,
      completion_min: completionMin ?? undefined,
      completion_max: completionMax ?? undefined,
      progress_bucket: progressBucket || undefined,
      ...scopeParams,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `field-fix-list_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [
    debouncedQ,
    view,
    campaignType,
    completionMin,
    completionMax,
    progressBucket,
    portalRole,
    roRegionId,
    gdCountry,
    dashboardFilters,
  ]);

  return {
    items,
    total,
    currentPage: page,
    totalPages,
    endIndex,
    pageSize,
    loading,
    progressSummary,
    searchQuery: searchInput,
    setSearchQuery: setSearchInput,
    setPage,
    refetch: load,
    exportCsv,
  };
}
