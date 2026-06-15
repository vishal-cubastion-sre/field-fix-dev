/**
 * CS/Beyond region segregation helpers.
 * BRD bucket map retained for verify_country_region_mapping.js (QM buckets, not CS segregation).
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

/**
 * @param {string} bucket
 * @returns {string|null}
 */
export function brdWscBucketToRegionCode(bucket) {
  if (!bucket) return null;
  return BRD_WSC_BUCKET_TO_REGION_CODE[String(bucket).trim().toUpperCase()] ?? null;
}

function str(v) {
  if (v == null) return '';
  return String(v).trim();
}

function normalizeCountryKey(value) {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function findCountryByVinRow(row, countries) {
  if (!countries?.length) return null;
  const code = str(row.country_code ?? row.countryCode ?? row.country_code_raw ?? row.countryCodeRaw).toUpperCase();
  if (code) {
    const hit = countries.find((c) => str(c.code).toUpperCase() === code);
    if (hit) return hit;
  }
  const name = str(row.country_name ?? row.countryName ?? row.country_name_raw ?? row.countryNameRaw ?? row.country ?? row.Country);
  if (!name || name === '—') return null;
  const key = normalizeCountryKey(name);
  const hit = countries.find((c) => normalizeCountryKey(c.name || '') === key);
  if (hit) return hit;
  return (
    countries.find((c) => normalizeCountryKey(c.name || '').includes(key)) ??
    countries.find((c) => key.includes(normalizeCountryKey(c.name || ''))) ??
    null
  );
}

/**
 * Resolve region id from VIN country master only (CS segregation after QM release).
 * @param {Record<string, unknown>} row
 * @param {Array<{ id?: string, code?: string, name?: string, region_id?: string }>} countries
 * @returns {string|null}
 */
export function resolveRegionIdFromVinRow(row, countries) {
  const countryRegionId = row.country_region_id ?? row.countryRegionId;
  if (countryRegionId != null && String(countryRegionId).trim() !== '') {
    return String(countryRegionId);
  }
  const country = findCountryByVinRow(row, countries);
  if (country?.region_id) return String(country.region_id);
  return null;
}

/**
 * Regions that should appear in CS/Beyond segregation UI for a field fix (VIN country only).
 *
 * @param {{
 *   regions: Array<{ id: string, code?: string, name?: string }>,
 *   vinAffectedRegionIds?: string[] | null,
 *   vinRows?: unknown[] | null,
 *   countries?: Array<{ id?: string, code?: string, name?: string, region_id?: string }>,
 * }} input
 */
export function deriveValidRegions(input) {
  const { regions, vinAffectedRegionIds, vinRows, countries = [] } = input;
  const regionIds = new Set();

  if (Array.isArray(vinAffectedRegionIds)) {
    vinAffectedRegionIds.forEach((id) => regionIds.add(String(id)));
  }

  const rawVin = Array.isArray(vinRows) ? vinRows : [];
  for (const row of rawVin) {
    const id = resolveRegionIdFromVinRow(row, countries);
    if (id) regionIds.add(id);
  }

  return regions.filter((r) => regionIds.has(r.id));
}

/** Representative MEA countries from migration 053. */
export const MEA_SAMPLE_COUNTRY_CODES = ['KE', 'PK', 'SA', 'EG', 'ZA'];

/** Representative APAC countries from migration 053. */
export const APAC_SAMPLE_COUNTRY_CODES = ['AU', 'MY', 'TW', 'TH', 'VN'];

/**
 * @param {import('../config/database.js').query} queryFn
 * @returns {Promise<{ migration053Applied: boolean, meaMappings: Array<{ code: string, region_code: string|null }>, apacMappings: Array<{ code: string, region_code: string|null }>, mismatches: string[] }>}
 */
export async function verifyCountryRegionMaster(queryFn) {
  const mig = await queryFn(
    `SELECT 1 FROM schema_migrations WHERE version = $1 LIMIT 1`,
    ['053_sync_countries_region_ids_full_sheet']
  );
  const migration053Applied = (mig.rows || []).length > 0;

  const codes = [...MEA_SAMPLE_COUNTRY_CODES, ...APAC_SAMPLE_COUNTRY_CODES];
  const rows = await queryFn(
    `
    SELECT UPPER(TRIM(c.code)) AS code, r.code AS region_code
    FROM countries c
    LEFT JOIN regions r ON r.id = c.region_id
    WHERE UPPER(TRIM(c.code)) = ANY($1::text[])
    ORDER BY c.code
    `,
    [codes]
  );

  const byCode = new Map((rows.rows || []).map((r) => [r.code, r.region_code]));
  const meaMappings = MEA_SAMPLE_COUNTRY_CODES.map((code) => ({
    code,
    region_code: byCode.get(code) ?? null,
  }));
  const apacMappings = APAC_SAMPLE_COUNTRY_CODES.map((code) => ({
    code,
    region_code: byCode.get(code) ?? null,
  }));

  const mismatches = [];
  for (const { code, region_code } of meaMappings) {
    if (region_code !== 'MEA') {
      mismatches.push(`${code} expected MEA, got ${region_code ?? 'NULL'}`);
    }
  }
  for (const { code, region_code } of apacMappings) {
    if (region_code !== 'APAC') {
      mismatches.push(`${code} expected APAC, got ${region_code ?? 'NULL'}`);
    }
  }

  return { migration053Applied, meaMappings, apacMappings, mismatches };
}
