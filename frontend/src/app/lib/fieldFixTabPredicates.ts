export interface FieldFixReleaseTabState {
  status?: string | null;
  anyRegionReleasedToRo?: boolean | null;
  anyGdCountryReleased?: boolean | null;
  gdReleaseCountries?: string[] | null;
  releasedRegionCount?: number | null;
  allRegionsReleasedToRo?: boolean | null;
}

/**
 * Business rule for QM + CS-HQ "Released" tabs:
 * show a field fix as released as soon as any downstream release event exists,
 * even while the main workflow status is still pending for other regions/countries.
 */
export function isReleasedTabFieldFix(ff: FieldFixReleaseTabState): boolean {
  if (ff.status === "released") return true;
  if (ff.allRegionsReleasedToRo === true) return true;
  if (ff.anyRegionReleasedToRo === true) return true;
  if (typeof ff.releasedRegionCount === "number" && ff.releasedRegionCount > 0) return true;
  if (ff.anyGdCountryReleased === true) return true;
  if (Array.isArray(ff.gdReleaseCountries) && ff.gdReleaseCountries.length > 0) return true;
  return false;
}
