/*
 * Phase 3 — Build legacy reference maps + country alias resolver.
 *
 * Cheap (<1 s in practice) but critical: every subsequent phase
 * consults `ctx.refs` for old → new ID resolution.
 */

import pool from '../../../../config/database.js';

export default async function phase03_reference_maps(ctx) {
  const { csvFiles, refs, state } = ctx;

  await state.setPhaseTotal(1);

  const client = await pool.connect();
  try {
    await refs.load(client, csvFiles);
  } finally {
    client.release();
  }

  // Pre-cache regions and countries by code/id for fast region/country
  // resolution during VIN phase.
  const rRes = await pool.query(`SELECT id, code, name FROM regions`);
  for (const row of rRes.rows) {
    ctx.regionByCode.set(String(row.code).toUpperCase(), row);
  }
  const cRes = await pool.query(`SELECT id, code, name, region_id FROM countries`);
  for (const row of cRes.rows) {
    ctx.countryById.set(row.id, row);
  }

  await state.bumpPhaseProgress(1);

  await state.setPhaseSummary({
    aggregates_mapped: refs.aggregateByLegacyId.size,
    sub_aggregates_mapped: refs.subAggregateByLegacyId.size,
    sm_types_mapped: refs.smTypeByLegacyId.size,
    user_display_names: refs.userDisplayByLegacyId.size,
    legacy_countries: refs.legacyCountryByLegacyId.size,
    gd_access_countries: refs.gdAccessByCountry.size,
    region_centers_mapped_to_ffp2: refs.regionCenterToFFP2.size,
  });
}
