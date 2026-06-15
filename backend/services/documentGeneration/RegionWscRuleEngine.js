/**
 * RegionWscRuleEngine — single source of truth for "what scope does a document generation run cover?".
 *
 * Two flows, no hardcoded codes:
 *
 *   QM flow  → cover letter, work order, VIN list: one combined file per field fix.
 *              `resolveQmScopes` still groups VINs by WSC market bucket for counts / API aggregates.
 *
 *   CS flow  → group by VIN's effective region (regions.code, e.g. APAC / EU / MIA).
 *              Strict isolation: an APAC release MUST NOT see EU rows and vice versa.
 *
 * Every grouping is derived from live VIN data (field_fix_vins -> countries) so the
 * engine adapts as VINs are added / removed without code changes.
 */

import { query } from '../../config/database.js';
import { sqlCaseRegionCodeToWscBucket } from '../../utils/wscMarketBucket.js';

const SQL_EFFECTIVE_BUCKET_JOIN = `
    LEFT JOIN regions reg_eff ON reg_eff.id = COALESCE(fv.vin_region_id, c.region_id)
    LEFT JOIN wsc_market_buckets b_direct ON b_direct.id = c.wsc_market_bucket_id
    LEFT JOIN wsc_market_buckets b ON b.id = COALESCE(
      b_direct.id,
      (SELECT wb.id FROM wsc_market_buckets wb
       WHERE wb.code = (${sqlCaseRegionCodeToWscBucket('reg_eff.code')})
       LIMIT 1)
    )`;

/**
 * @typedef {Object} QmScope
 * @property {string} wsc_bucket_id   wsc_market_buckets.id
 * @property {string} bucket_code     wsc_market_buckets.code (e.g. 'C00')
 * @property {string} bucket_name     wsc_market_buckets.name (e.g. 'Other countries')
 * @property {string[]} country_ids   countries.id values in this bucket for this field fix
 * @property {string[]} country_names display country names for the cover letter
 * @property {number}  vin_count      number of FF VINs in this bucket
 */

/**
 * @typedef {Object} CsScope
 * @property {string} region_id       regions.id
 * @property {string} region_code     regions.code (APAC / EU / …)
 * @property {string} region_name     regions.name
 * @property {string[]} country_ids   countries.id values in this region for this field fix
 * @property {string[]} country_names display names
 * @property {number}  vin_count      number of FF VINs in this region
 */

/**
 * QM grouping — one entry per WSC market bucket that has at least one VIN
 * in this field fix. Falls back to a single "C00 / Other" bucket if VINs
 * have no country mapping yet (defensive — generation still works in draft).
 *
 * @param {string} fieldFixId
 * @returns {Promise<QmScope[]>}
 */
export async function resolveQmScopes(fieldFixId) {
  if (!fieldFixId) return [];

  const sql = `
    SELECT
      b.id            AS wsc_bucket_id,
      b.code          AS bucket_code,
      b.name          AS bucket_name,
      b.sort_order    AS bucket_sort,
      COUNT(DISTINCT fv.id)                 AS vin_count,
      ARRAY_AGG(DISTINCT c.id::text)
        FILTER (WHERE c.id IS NOT NULL)     AS country_ids,
      ARRAY_AGG(DISTINCT c.name)
        FILTER (WHERE c.name IS NOT NULL)   AS country_names
    FROM field_fix_vins fv
    LEFT JOIN vins vm    ON UPPER(TRIM(vm.vin)) = UPPER(TRIM(fv.vin))
    LEFT JOIN countries c ON c.id = COALESCE(fv.country_id, vm.country_id)
    ${SQL_EFFECTIVE_BUCKET_JOIN}
    WHERE fv.field_fix_id = $1
      AND b.id IS NOT NULL
    GROUP BY b.id, b.code, b.name, b.sort_order
    ORDER BY b.sort_order, b.code
  `;
  const { rows } = await query(sql, [fieldFixId]);

  if (rows.length === 0) {
    // Fallback: no bucket-mapped countries yet — emit a single synthetic "C00 / Other"
    // scope so the orchestrator can still produce a single QM document set.
    const otherRes = await query(
      `SELECT id, code, name FROM wsc_market_buckets WHERE code = 'C00' LIMIT 1`,
    );
    if (otherRes.rows.length > 0) {
      return [
        {
          wsc_bucket_id: otherRes.rows[0].id,
          bucket_code: otherRes.rows[0].code,
          bucket_name: otherRes.rows[0].name,
          country_ids: [],
          country_names: [],
          vin_count: 0,
        },
      ];
    }
    return [];
  }

  return rows.map((r) => ({
    wsc_bucket_id: r.wsc_bucket_id,
    bucket_code: r.bucket_code,
    bucket_name: r.bucket_name,
    country_ids: Array.isArray(r.country_ids) ? r.country_ids : [],
    country_names: Array.isArray(r.country_names) ? r.country_names : [],
    vin_count: Number(r.vin_count) || 0,
  }));
}

/**
 * CS grouping — one entry per effective region with at least one VIN in this field fix.
 *
 * Effective region = COALESCE(field_fix_vins.vin_region_id, countries.region_id).
 *
 * @param {string} fieldFixId
 * @param {{ regionId?: string|null }} [options]  Optional filter to a single region (CS regional generate).
 * @returns {Promise<CsScope[]>}
 */
export async function resolveCsScopes(fieldFixId, options = {}) {
  if (!fieldFixId) return [];

  const params = [fieldFixId];
  let whereRegion = '';
  if (options.regionId) {
    params.push(String(options.regionId));
    whereRegion = `AND r.id = $${params.length}`;
  }

  const sql = `
    WITH scoped AS (
      SELECT
        COALESCE(fv.vin_region_id, c.region_id) AS region_id,
        c.id   AS country_id,
        c.name AS country_name,
        fv.id  AS ffv_id
      FROM field_fix_vins fv
      LEFT JOIN vins vm    ON UPPER(TRIM(vm.vin)) = UPPER(TRIM(fv.vin))
      LEFT JOIN countries c ON c.id = COALESCE(fv.country_id, vm.country_id)
      WHERE fv.field_fix_id = $1
    )
    SELECT
      r.id   AS region_id,
      r.code AS region_code,
      r.name AS region_name,
      COUNT(DISTINCT s.ffv_id)             AS vin_count,
      ARRAY_AGG(DISTINCT s.country_id::text)
        FILTER (WHERE s.country_id IS NOT NULL)     AS country_ids,
      ARRAY_AGG(DISTINCT s.country_name)
        FILTER (WHERE s.country_name IS NOT NULL)   AS country_names
    FROM scoped s
    JOIN regions r ON r.id = s.region_id
    WHERE s.region_id IS NOT NULL
      ${whereRegion}
    GROUP BY r.id, r.code, r.name
    ORDER BY r.code
  `;
  const { rows } = await query(sql, params);

  return rows.map((r) => ({
    region_id: r.region_id,
    region_code: r.region_code,
    region_name: r.region_name,
    country_ids: Array.isArray(r.country_ids) ? r.country_ids : [],
    country_names: Array.isArray(r.country_names) ? r.country_names : [],
    vin_count: Number(r.vin_count) || 0,
  }));
}

/**
 * Returns true if the WSC bucket has any VINs for this field fix.
 * Used by the orchestrator to short-circuit generate-by-bucket on empty buckets.
 */
export async function bucketHasVins(fieldFixId, wscBucketId) {
  const { rows } = await query(
    `
    SELECT 1
    FROM field_fix_vins fv
    LEFT JOIN vins vm    ON UPPER(TRIM(vm.vin)) = UPPER(TRIM(fv.vin))
    LEFT JOIN countries c ON c.id = COALESCE(fv.country_id, vm.country_id)
    ${SQL_EFFECTIVE_BUCKET_JOIN}
    WHERE fv.field_fix_id = $1 AND b.id = $2
    LIMIT 1
    `,
    [fieldFixId, wscBucketId],
  );
  return rows.length > 0;
}

/**
 * Convenience: resolve the appropriate scopes for the requested flow.
 * @param {{ flow: 'QM'|'CS', fieldFixId: string, regionId?: string|null }} args
 * @returns {Promise<Array<QmScope|CsScope>>}
 */
export async function resolveScopes({ flow, fieldFixId, regionId }) {
  if (flow === 'CS') return resolveCsScopes(fieldFixId, { regionId });
  return resolveQmScopes(fieldFixId);
}

export default {
  resolveQmScopes,
  resolveCsScopes,
  resolveScopes,
  bucketHasVins,
};
