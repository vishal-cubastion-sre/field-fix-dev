/**
 * Normalizes arbitrary VIN row shapes (API, upload, form) into the platform-standard columns:
 * No. (index at render), Type, VIN, Production Date (DD/MM/YYYY), Country.
 */

export type StandardVinRow = {
  type: string;
  vin: string;
  productionDateDisplay: string;
  country: string;
};

function str(v: unknown): string {
  if (v == null) return "";
  return String(v).trim();
}

/** Display production date as DD/MM/YYYY, or "—" if missing / unparseable. */
export function formatProductionDateDdMmYyyy(input: string | null | undefined): string {
  const s = str(input);
  if (!s) return "—";
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return s;
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = String(d.getFullYear());
    return `${dd}/${mm}/${yyyy}`;
  }
  return s || "—";
}

/** Raw production date string for filters / persistence (handles Excel date cells). */
export function productionDateRawFromRow(raw: Record<string, unknown>): string {
  const r = raw || {};
  const v =
    r["Production Date"] ??
    r.production_date ??
    r.productionDate ??
    r.ProductionDate ??
    r.production_date_raw;
  if (v == null || v === "") return "";
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return "";
    const dd = String(v.getDate()).padStart(2, "0");
    const mm = String(v.getMonth() + 1).padStart(2, "0");
    const yyyy = String(v.getFullYear());
    return `${dd}/${mm}/${yyyy}`;
  }
  return str(v);
}

export function normalizeToStandardVinRow(
  raw: Record<string, unknown> | null | undefined,
  options?: { defaultCountry?: string | null },
): StandardVinRow {
  const r = raw || {};
  const vin = str(r.vin || r.VIN || r.Vin);
  const type =
    str(
      r.type ||
        r.Type ||
        r.TYPE ||
        r.vehicle_type ||
        r.vehicleType ||
        r.model_type ||
        r.model_name ||
        r.modelName,
    ) || "—";
  const prodRaw = productionDateRawFromRow(r as Record<string, unknown>);
  // API / DB: FieldFixModel.getVins exposes joined `country_name`, upload `country_name_raw`, and `country_code`.
  const country =
    str(
      r.country ||
        r.Country ||
        r.country_name ||
        r.countryName ||
        r.country_name_raw ||
        r.countryNameRaw ||
        r.market ||
        r.Market ||
        r.countries,
    ) ||
    str(r.country_code || r.countryCode) ||
    (options?.defaultCountry ? str(options.defaultCountry) : "") ||
    "—";

  return {
    vin: vin || "—",
    type: type || "—",
    productionDateDisplay: prodRaw ? formatProductionDateDdMmYyyy(prodRaw) : "—",
    country: country || "—",
  };
}
