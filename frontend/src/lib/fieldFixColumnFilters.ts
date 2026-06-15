import type { Country, Region, VehicleModel } from "./api";

export interface FieldFixColumnFilters {
  wscCode: string;
  cftNumber: string;
  campaignType: string;
  countryIds: string[];
  regionIds: string[];
  vehicleModelId: string;
  status: string;
  releaseDateFrom: string;
  releaseDateTo: string;
  completionMin: string;
  completionMax: string;
}

export const EMPTY_FIELD_FIX_COLUMN_FILTERS: FieldFixColumnFilters = {
  wscCode: "",
  cftNumber: "",
  campaignType: "",
  countryIds: [],
  regionIds: [],
  vehicleModelId: "",
  status: "",
  releaseDateFrom: "",
  releaseDateTo: "",
  completionMin: "",
  completionMax: "",
};

export function hasActiveFieldFixColumnFilters(filters: FieldFixColumnFilters): boolean {
  return Boolean(
    filters.wscCode.trim() ||
      filters.cftNumber.trim() ||
      filters.campaignType.trim() ||
      filters.countryIds.length > 0 ||
      filters.regionIds.length > 0 ||
      filters.vehicleModelId.trim() ||
      filters.status.trim() ||
      filters.releaseDateFrom.trim() ||
      filters.releaseDateTo.trim() ||
      filters.completionMin.trim() ||
      filters.completionMax.trim(),
  );
}

export function fieldFixColumnFiltersToPagedParams(
  filters: FieldFixColumnFilters,
  countries: Country[],
): Record<string, string | number | undefined> {
  const out: Record<string, string | number | undefined> = {};
  const wsc = filters.wscCode.trim();
  if (wsc) out.wsc_code = wsc;
  const cft = filters.cftNumber.trim();
  if (cft) out.cft_number = cft;
  const type = filters.campaignType.trim();
  if (type) out.campaign_type = type;
  if (filters.regionIds.length > 0) {
    out.region_ids = filters.regionIds.join(",");
  }
  const model = filters.vehicleModelId.trim();
  if (model) out.vehicle_model_id = model;
  const status = filters.status.trim();
  if (status) out.status = status;
  if (filters.releaseDateFrom.trim()) out.release_date_from = filters.releaseDateFrom.trim();
  if (filters.releaseDateTo.trim()) out.release_date_to = filters.releaseDateTo.trim();
  if (filters.completionMin.trim()) {
    const n = Number(filters.completionMin);
    if (Number.isFinite(n)) out.completion_min = n;
  }
  if (filters.completionMax.trim()) {
    const n = Number(filters.completionMax);
    if (Number.isFinite(n)) out.completion_max = n;
  }
  if (filters.countryIds.length > 0) {
    const idSet = new Set(filters.countryIds);
    const names = countries
      .filter((c) => idSet.has(c.id))
      .map((c) => String(c.name || "").trim().toLowerCase())
      .filter(Boolean);
    if (names.length > 0) out.country_names = names.join(",");
  }
  return out;
}

export interface FieldFixColumnFilterLovs {
  regions: Region[];
  countries: Country[];
  vehicleModels: VehicleModel[];
}

export function fieldFixColumnFilterClearPatch(columnId: string): Partial<FieldFixColumnFilters> {
  switch (columnId) {
    case "wsc":
      return { wscCode: "" };
    case "cft":
    case "qm":
      return { cftNumber: "" };
    case "type":
      return { campaignType: "" };
    case "country":
      return { countryIds: [] };
    case "region":
      return { regionIds: [] };
    case "model":
      return { vehicleModelId: "" };
    case "status":
      return { status: "" };
    case "releaseDate":
      return { releaseDateFrom: "", releaseDateTo: "" };
    case "vinCompletion":
      return { completionMin: "", completionMax: "" };
    default:
      return {};
  }
}
