export interface UniversalSearchBoxFilters {
  status?: string;
  type?: string;
  region_ids?: string[];
  country_ids?: string[];
  vehicle_model_id?: string;
  release_date_from?: string;
  end_date_to?: string;
  cft_number?: string;
  wsc_code?: string;
}

export function joinIdList(ids?: string[]): string | undefined {
  if (!ids?.length) return undefined;
  return ids.join(",");
}

export function parseIdListFromUrl(
  plural: string | null,
  singular: string | null,
): string[] | undefined {
  const raw = plural || singular;
  if (!raw) return undefined;
  const ids = raw.split(",").map((s) => s.trim()).filter(Boolean);
  return ids.length ? ids : undefined;
}
