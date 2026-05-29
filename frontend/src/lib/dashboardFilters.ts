import type { FieldFix } from "../app/App";

export interface DashboardAppliedFilters {
  search?: string;
  status?: string;
  cftNumber?: string;
  campaignType?: string;
  vehicleModelId?: string;
  regionId?: string;
  /** Lowercase country names (CountryMultiSelect values). */
  countries?: string[];
  year?: string;
  releaseDateFrom?: string;
  releaseDateTo?: string;
  completionMin?: number;
  completionMax?: number;
}

function vinCompletionPct(ff: FieldFix): number {
  const total = Number(ff.totalVINs ?? 0);
  if (!total) return 0;
  return Math.round((Number(ff.completedVINs ?? 0) / total) * 100);
}

function parseDateOnly(value?: string): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function inDateRange(dateStr: string | undefined, from?: string, to?: string): boolean {
  if (!from && !to) return true;
  const d = parseDateOnly(dateStr);
  if (!d) return false;
  if (from) {
    const f = parseDateOnly(from);
    if (f && d < f) return false;
  }
  if (to) {
    const t = parseDateOnly(to);
    if (t) {
      const end = new Date(t);
      end.setHours(23, 59, 59, 999);
      if (d > end) return false;
    }
  }
  return true;
}

export function hasActiveDashboardFilters(filters: DashboardAppliedFilters): boolean {
  return Boolean(
    filters.search?.trim() ||
      filters.status?.trim() ||
      filters.cftNumber?.trim() ||
      filters.campaignType?.trim() ||
      filters.vehicleModelId?.trim() ||
      filters.regionId?.trim() ||
      (filters.countries?.length ?? 0) > 0 ||
      filters.year?.trim() ||
      filters.releaseDateFrom?.trim() ||
      filters.releaseDateTo?.trim() ||
      (filters.completionMin != null && filters.completionMin > 0) ||
      (filters.completionMax != null && filters.completionMax < 100),
  );
}

export function applyDashboardFiltersToFieldFixes(
  list: FieldFix[],
  filters: DashboardAppliedFilters,
): FieldFix[] {
  if (!hasActiveDashboardFilters(filters)) return list;

  const q = filters.search?.trim().toLowerCase();
  const countrySet = new Set((filters.countries ?? []).map((c) => c.toLowerCase()));

  return list.filter((ff) => {
    if (q) {
      const hay = [
        ff.name,
        ff.wscCode,
        ff.cftNumber,
        ff.qmCode,
        ff.id,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    if (filters.status && ff.status !== filters.status) return false;

    if (filters.cftNumber) {
      const cft = filters.cftNumber.trim();
      if (ff.cftNumber !== cft && ff.qmCode !== cft) return false;
    }

    if (filters.campaignType && ff.campaignType !== filters.campaignType) return false;

    if (filters.vehicleModelId && ff.vehicleModelId !== filters.vehicleModelId) return false;

    if (filters.regionId && ff.regionId !== filters.regionId) return false;

    if (countrySet.size > 0) {
      const name = String(ff.countryName || "").trim().toLowerCase();
      if (!name || !countrySet.has(name)) return false;
    }

    if (filters.year) {
      const y = parseDateOnly(ff.qmReleaseDate)?.getFullYear();
      if (String(y ?? "") !== filters.year) return false;
    }

    if (!inDateRange(ff.qmReleaseDate, filters.releaseDateFrom, filters.releaseDateTo)) {
      return false;
    }

    const pct = vinCompletionPct(ff);
    if (filters.completionMin != null && pct < filters.completionMin) return false;
    if (filters.completionMax != null && pct > filters.completionMax) return false;

    return true;
  });
}

export function dashboardFiltersToPagedParams(
  filters: DashboardAppliedFilters,
): Record<string, string | number | undefined> {
  const out: Record<string, string | number | undefined> = {};
  const q = filters.search?.trim();
  if (q) out.q = q;
  if (filters.status?.trim()) out.status = filters.status.trim();
  if (filters.cftNumber?.trim()) out.cft_number = filters.cftNumber.trim();
  if (filters.campaignType?.trim()) out.campaign_type = filters.campaignType.trim();
  if (filters.vehicleModelId?.trim()) out.vehicle_model_id = filters.vehicleModelId.trim();
  if (filters.regionId?.trim()) out.region_id = filters.regionId.trim();
  if (filters.countries?.length) out.country_names = filters.countries.join(",");
  if (filters.year?.trim()) out.year = filters.year.trim();
  if (filters.releaseDateFrom?.trim()) out.release_date_from = filters.releaseDateFrom.trim();
  if (filters.releaseDateTo?.trim()) out.release_date_to = filters.releaseDateTo.trim();
  if (filters.completionMin != null) out.completion_min = filters.completionMin;
  if (filters.completionMax != null) out.completion_max = filters.completionMax;
  return out;
}

export function metricsFromFilteredFieldFixes(list: FieldFix[]) {
  const byStatus: Record<string, number> = {};
  for (const ff of list) {
    byStatus[ff.status] = (byStatus[ff.status] || 0) + 1;
  }
  const total = list.length;
  const releasedToMarket = byStatus.released || 0;
  const inProgress = (byStatus.pending_rc || 0) + (byStatus.pending_gd || 0);
  const yetToStart =
    (byStatus.draft || 0) +
    (byStatus.returned_to_creator || 0) +
    (byStatus.returned || 0);
  const vinTargetsComplete = list.filter((ff) => {
    const t = Number(ff.totalVINs ?? 0);
    return t > 0 && Number(ff.completedVINs ?? 0) >= t;
  }).length;

  return {
    total,
    releasedToMarket,
    vinTargetsComplete,
    inProgress,
    yetToStart,
    completionPct: total > 0 ? Math.round((vinTargetsComplete / total) * 100) : 0,
    totalRepairs: 0,
    pendingRepairs: 0,
    totalVehicles: total,
    completedRepairCampaigns: vinTargetsComplete,
  };
}
