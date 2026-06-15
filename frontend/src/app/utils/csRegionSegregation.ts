import type { Country, Region } from "../../lib/api";

/**
 * BRD §1.6 market bucket → WSC `regions.code`.
 * Matches backend migration 051_align_wsc_regions_with_rc_centers.sql.
 */
export const BRD_WSC_BUCKET_TO_REGION_CODE: Record<string, string> = {
  C10: "AME",
  C11: "EU",
  C12: "MEA",
  C13: "DOM",
  C14: "RIZON",
  C00: "APAC",
};

/** Legacy SC/RC/FC slot order (pre-BRD alignment). */
export const WSC_SLOT_REGION_CODES = ["AME", "APAC", "DOM", "EU", "MEA", "RIZON"] as const;

const OPERATIONAL_REGION_CODE_SET = new Set<string>(WSC_SLOT_REGION_CODES);

/** True for macro regions (AME, APAC, …), false for WSC bucket pseudo-regions (C00, C10, …). */
export function isOperationalRegionCode(code: string | null | undefined): boolean {
  const normalized = String(code ?? "").trim().toUpperCase();
  return normalized.length > 0 && OPERATIONAL_REGION_CODE_SET.has(normalized);
}

/** Keep only CS macro regions — excludes WSC bucket rows still present in `regions`. */
export function filterOperationalRegions(regions: Region[]): Region[] {
  const order = new Map(WSC_SLOT_REGION_CODES.map((code, index) => [code, index]));
  return regions
    .filter((r) => isOperationalRegionCode(r.code))
    .sort((a, b) => {
      const ai = order.get(String(a.code ?? "").trim().toUpperCase()) ?? 999;
      const bi = order.get(String(b.code ?? "").trim().toUpperCase()) ?? 999;
      return ai - bi || String(a.name ?? "").localeCompare(String(b.name ?? ""));
    });
}

export function brdWscBucketToRegionCode(bucket: string): string | null {
  if (!bucket?.trim()) return null;
  return BRD_WSC_BUCKET_TO_REGION_CODE[bucket.trim().toUpperCase()] ?? null;
}

function str(v: unknown): string {
  if (v == null) return "";
  return String(v).trim();
}

function normalizeCountryKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function findCountryByVinRow(row: Record<string, unknown>, countries: Country[]): Country | null {
  if (!countries.length) return null;

  const code = str(
    row.country_code ?? row.countryCode ?? row.country_code_raw ?? row.countryCodeRaw,
  ).toUpperCase();
  if (code) {
    const hit = countries.find((c) => str(c.code).toUpperCase() === code);
    if (hit) return hit;
  }

  const name = str(
    row.country_name ??
      row.countryName ??
      row.country_name_raw ??
      row.countryNameRaw ??
      row.country ??
      row.Country,
  );
  if (!name || name === "—") return null;

  const key = normalizeCountryKey(name);
  const hit = countries.find((c) => normalizeCountryKey(c.name || "") === key);
  if (hit) return hit;

  return (
    countries.find((c) => normalizeCountryKey(c.name || "").includes(key)) ??
    countries.find((c) => key.includes(normalizeCountryKey(c.name || ""))) ??
    null
  );
}

/**
 * Resolve region id from VIN country master only (CS segregation after QM release).
 * Uses country_region_id from API, else master country name/code lookup.
 */
export function resolveRegionIdFromVinRow(
  row: Record<string, unknown>,
  countries: Country[],
): string | null {
  const countryRegionId = row.country_region_id ?? row.countryRegionId;
  if (countryRegionId != null && String(countryRegionId).trim() !== "") {
    return String(countryRegionId);
  }

  const country = findCountryByVinRow(row, countries);
  if (country?.region_id) return String(country.region_id);
  return null;
}

export type ValidRegionsInput = {
  regions: Region[];
  vinAffectedRegionIds?: string[] | null;
  vinRows?: unknown[] | null;
  countries?: Country[];
};

/** Regions that should appear in CS/Beyond segregation UI for this field fix (VIN country only). */
export function deriveValidRegions(input: ValidRegionsInput): Region[] {
  const { regions, vinAffectedRegionIds, vinRows, countries = [] } = input;
  const regionIds = new Set<string>();

  if (Array.isArray(vinAffectedRegionIds)) {
    vinAffectedRegionIds.forEach((id) => regionIds.add(String(id)));
  }

  const rawVin = Array.isArray(vinRows) ? vinRows : [];
  for (const row of rawVin) {
    const id = resolveRegionIdFromVinRow(row as Record<string, unknown>, countries);
    if (id) regionIds.add(id);
  }

  return regions.filter((r) => regionIds.has(r.id));
}

/** Group VIN rows by resolved region id for per-region accordions. */
export function groupVinRowsByRegionId<T extends Record<string, unknown>>(
  vinRows: T[],
  countries: Country[],
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of vinRows) {
    const rid = resolveRegionIdFromVinRow(row, countries);
    if (!rid) continue;
    if (!map.has(rid)) map.set(rid, []);
    map.get(rid)!.push(row);
  }
  return map;
}
