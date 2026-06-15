/** @typedef {{ totalEntries: number, validFormatCount: number, invalidFormatCount: number, duplicatesMerged: number }} VinValidationSummary */

/** @typedef {{ validated: boolean, invalid: string[], summary?: VinValidationSummary, validatedAt?: string }} VinValidationState */

export const QM_APPROVER_ROLES_FOR_VIN_VALIDATION = [
  "fa_staff",
  "pst_l4",
  "qm_l4",
  "qm_l3",
];

/**
 * @param {unknown} raw
 * @returns {VinValidationSummary | undefined}
 */
export function normalizeVinValidationSummary(raw) {
  if (!raw || typeof raw !== "object") return undefined;
  const s = /** @type {Record<string, unknown>} */ (raw);
  const totalEntries = Number(s.totalEntries);
  const validFormatCount = Number(s.validFormatCount);
  const invalidFormatCount = Number(s.invalidFormatCount);
  const duplicatesMerged = Number(s.duplicatesMerged);
  if (
    !Number.isFinite(totalEntries) ||
    !Number.isFinite(validFormatCount) ||
    !Number.isFinite(invalidFormatCount) ||
    !Number.isFinite(duplicatesMerged)
  ) {
    return undefined;
  }
  return { totalEntries, validFormatCount, invalidFormatCount, duplicatesMerged };
}

/**
 * @param {unknown} raw
 * @returns {VinValidationState | undefined}
 */
export function parseVinValidationState(raw) {
  if (!raw || typeof raw !== "object") return undefined;
  const o = /** @type {Record<string, unknown>} */ (raw);
  if (!o.validated) return undefined;
  const summary = normalizeVinValidationSummary(o.summary);
  return {
    validated: true,
    invalid: Array.isArray(o.invalid) ? o.invalid.map((v) => String(v)) : [],
    ...(summary ? { summary } : {}),
    validatedAt: typeof o.validatedAt === "string" ? o.validatedAt : undefined,
  };
}

/**
 * @param {string} userRole
 * @returns {boolean}
 */
export function shouldShowVinValidationSummaryOnDetail(userRole) {
  return QM_APPROVER_ROLES_FOR_VIN_VALIDATION.includes(userRole);
}

/**
 * @param {VinValidationSummary | undefined} summary
 * @returns {boolean}
 */
export function hasVinValidationSummary(summary) {
  return summary != null && Number.isFinite(summary.totalEntries);
}
