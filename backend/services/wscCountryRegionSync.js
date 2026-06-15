import { query } from '../config/database.js';

/**
 * Sync WSC `countries.region_id` from active `country_rc_mapping` for a gd_countries row.
 * Keeps CS-HQ VIN segregation aligned with Country Mapping module changes.
 *
 * @param {number} gdCountryId - gd_countries.country_id
 * @returns {Promise<{ updated: boolean, countryCode?: string, regionCode?: string }>}
 */
export async function syncWscCountryRegionFromMapping(gdCountryId) {
  const countryId = Number(gdCountryId);
  if (!countryId) return { updated: false };

  const mapping = await query(
    `
    SELECT
      UPPER(TRIM(gdc.country_code)) AS country_code,
      gdc.country_name,
      UPPER(TRIM(grc.regioncenter_code)) AS region_code
    FROM gd_countries gdc
    INNER JOIN country_rc_mapping crm
      ON crm.country_id = gdc.country_id AND crm.is_active = true
    INNER JOIN gd_regioncenter grc ON grc.regioncenter_id = crm.rc_id
    WHERE gdc.country_id = $1
    LIMIT 1
    `,
    [countryId]
  );

  const row = mapping.rows?.[0];
  if (!row?.country_code || !row.region_code) {
    return { updated: false };
  }

  const regionRes = await query(
    `SELECT id FROM regions WHERE UPPER(TRIM(code)) = $1 LIMIT 1`,
    [row.region_code]
  );
  const regionId = regionRes.rows?.[0]?.id;
  if (!regionId) {
    return { updated: false, countryCode: row.country_code, regionCode: row.region_code };
  }

  const existing = await query(
    `SELECT id FROM countries WHERE UPPER(TRIM(code)) = $1 ORDER BY updated_at DESC NULLS LAST, created_at DESC LIMIT 1`,
    [row.country_code]
  );

  if ((existing.rows || []).length > 0) {
    await query(
      `UPDATE countries SET region_id = $1, name = $2, updated_at = NOW() WHERE id = $3`,
      [regionId, row.country_name, existing.rows[0].id]
    );
  } else {
    await query(
      `INSERT INTO countries (region_id, code, name) VALUES ($1, $2, $3)`,
      [regionId, row.country_code, row.country_name]
    );
  }

  return { updated: true, countryCode: row.country_code, regionCode: row.region_code };
}
