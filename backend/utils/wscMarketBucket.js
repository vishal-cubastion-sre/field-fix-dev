/**
 * BRD §1.6 market bucket ↔ macro region (matches csRegionSegregation / migration 051).
 */

/** @type {Record<string, string>} */
export const BRD_WSC_BUCKET_TO_REGION_CODE = {
  C10: 'AME',
  C11: 'EU',
  C12: 'MEA',
  C13: 'DOM',
  C14: 'RIZON',
  C00: 'APAC',
};

/** @type {Record<string, string>} */
export const BRD_REGION_CODE_TO_WSC_BUCKET = {
  AME: 'C10',
  EU: 'C11',
  MEA: 'C12',
  DOM: 'C13',
  RIZON: 'C14',
  APAC: 'C00',
};

/**
 * @param {string|null|undefined} regionCode
 * @returns {string|null}
 */
export function brdRegionCodeToWscBucketCode(regionCode) {
  const c = String(regionCode ?? '').trim().toUpperCase();
  if (!c) return null;
  return BRD_REGION_CODE_TO_WSC_BUCKET[c] ?? null;
}

/**
 * SQL CASE expression: derive WSC market bucket code from `regions.code` column reference.
 * @param {string} regionCodeSqlExpr e.g. `reg.code`
 */
export function sqlCaseRegionCodeToWscBucket(regionCodeSqlExpr) {
  const expr = regionCodeSqlExpr.trim();
  const pairs = Object.entries(BRD_REGION_CODE_TO_WSC_BUCKET)
    .map(([region, bucket]) => `WHEN UPPER(TRIM(${expr})) = '${region}' THEN '${bucket}'`)
    .join('\n          ');
  return `CASE\n          ${pairs}\n          ELSE NULL\n        END`;
}
