/**
 * Single contract for VIN list columns: Create Field Fix download preview, server-generated XLSX
 * (`FieldFixService` / `generateDocument` `vin_list`), and CSV export column order where applicable.
 */
export const VIN_LIST_XLSX_HEADERS = [
  "VIN",
  "Type",
  "Production Date",
  "Region",
  "Country",
  "Status",
  "Labor Hours",
  "Target Date",
] as const;

export type VinListXlsxHeader = (typeof VIN_LIST_XLSX_HEADERS)[number];

function str(v: unknown): string {
  if (v == null) return "";
  return String(v).trim();
}

/** Region label from API / upload row (matches server `vinExportRegionDisplay` inputs). */
export function vinTemplateRegionFromRaw(raw: Record<string, unknown> | null | undefined): string {
  const r = raw || {};
  return (
    str(r.effective_region_name) ||
    str(r.vin_region_name) ||
    str(r.region_name) ||
    str(r.Region) ||
    ""
  );
}
