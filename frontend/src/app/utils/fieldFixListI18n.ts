type FieldFixT = (key: string, options?: Record<string, unknown>) => string;

const STATUS_TO_KEY: Record<string, string> = {
  pending_fa_staff: "statusPendingFaStaff",
  pending_pst_l4: "statusPendingPstL4",
  pending_qm_l4: "statusPendingQmL4",
  pending_qm_l3: "statusPendingQmL3",
  pending_cshq: "statusPendingCshq",
  pending_cs_approval: "statusPendingCsApproval",
  pending_rc: "statusPendingRo",
  pending_gd: "statusPendingGd",
  released: "statusReleased",
  draft: "statusDraft",
  returned: "statusReturned",
  returned_to_creator: "statusReturnedToCreator",
  hold: "statusHold",
  archived: "statusArchived",
};

/** Badge / table label for workflow status (uses existing `fieldFix.status*` keys). */
export function formatFieldFixListStatus(status: string, t: FieldFixT): string {
  const key = STATUS_TO_KEY[status];
  if (key) return t(`fieldFix.${key}`);
  return status.replace(/_/g, " ");
}

function normalizeCountryKey(value: string): string {
  return String(value || "").trim().toLowerCase();
}

function parseListCountryNames(countryName?: string): string[] {
  if (!countryName?.trim()) return [];
  return countryName
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

function hasGdReleaseStarted(row: {
  anyGdCountryReleased?: boolean;
  gdReleaseCountries?: string[] | null;
}): boolean {
  return (
    row.anyGdCountryReleased === true ||
    (Array.isArray(row.gdReleaseCountries) && row.gdReleaseCountries.length > 0)
  );
}

/** True when every VIN country on the row appears in gd_release_countries. */
function isAllCountriesReleasedToGd(row: {
  gdReleaseCountries?: string[] | null;
  countryName?: string;
}): boolean {
  const released = Array.isArray(row.gdReleaseCountries) ? row.gdReleaseCountries : [];
  if (released.length === 0) return false;
  const scope = parseListCountryNames(row.countryName);
  if (scope.length === 0) return true;
  const releasedKeys = new Set(
    released.map((c) => normalizeCountryKey(c)).filter(Boolean),
  );
  return scope.every((c) => releasedKeys.has(normalizeCountryKey(c)));
}

/** List row label: same as {@link formatFieldFixListStatus} plus CS signed-off override when applicable. */
export function formatFieldFixListStatusForRow(
  row: {
    status: string;
    csApproverSignedOff?: boolean;
    allRegionsReleasedToRo?: boolean;
    anyRegionReleasedToRo?: boolean;
    anyGdCountryReleased?: boolean;
    gdReleaseCountries?: string[] | null;
    countryName?: string;
    releasedRegionCount?: number;
    rcRegionReleasedToGd?: boolean;
    rcRegionScopedStatus?: string;
  },
  t: FieldFixT,
): string {
  const scopedStatus = row.rcRegionScopedStatus ?? row.status;
  const hasRegionScope = row.rcRegionReleasedToGd !== undefined || row.rcRegionScopedStatus != null;
  const scopedReleasedToGd =
    row.rcRegionReleasedToGd === true || scopedStatus === "pending_gd";

  // GD release rollups take priority over RO rollups once this region's RO released to GD.
  if (scopedStatus !== "released") {
    if (scopedReleasedToGd) {
      if (isAllCountriesReleasedToGd(row)) {
        return t("notifications.status.released_to_gd", "Released to GD");
      }
      return t(
        "notifications.status.partially_released_to_gd",
        "Partially released to GD",
      );
    }
    if (!hasRegionScope && hasGdReleaseStarted(row)) {
      if (isAllCountriesReleasedToGd(row)) {
        return t("notifications.status.released_to_gd", "Released to GD");
      }
      return t(
        "notifications.status.partially_released_to_gd",
        "Partially released to GD",
      );
    }
    // Per-region release state takes priority over the workflow status field so
    // that CS-HQ / RO tables reflect what the detail page already shows:
    // - All impacted regions released to RO  → "Released to RO"
    // - At least one (but not all) released  → "Partially released to RO"
    if (row.allRegionsReleasedToRo === true) {
      return t("fieldFix.statusReleasedToRo");
    }
    const partialRo =
      row.anyRegionReleasedToRo === true ||
      (typeof row.releasedRegionCount === "number" && row.releasedRegionCount > 0);
    if (partialRo) {
      return t("fieldFix.statusPartiallyReleasedToRo");
    }
  }
  if (scopedStatus === "pending_cshq" && row.csApproverSignedOff) {
    return t("fieldFix.detailCsSignedOffBadge");
  }
  return formatFieldFixListStatus(scopedStatus, t);
}

/** Campaign type from API (English enums) → existing `fieldFix.*` labels. */
export function formatFieldFixCampaignType(type: string | undefined, t: FieldFixT): string {
  const raw = (type || "Service").trim();
  const lower = raw.toLowerCase();
  if (lower === "recall") return t("fieldFix.roCampaignRecall");
  if (lower === "service") return t("fieldFix.roCampaignService");
  if (lower.includes("fix") && lower.includes("registration")) return t("fieldFix.fixBeforeRegistration");
  return raw;
}
