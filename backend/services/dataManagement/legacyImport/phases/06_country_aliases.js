/*
 * Phase 6 — Auto-seed legacy_country_alias from GD_COUNTRIES.
 *
 * The dump has 130 country rows in GD_COUNTRIES. The 077 migration
 * pre-seeds the obvious aliases (IVORY COAST, U.A.E, NEWZEALAND, …)
 * but every other country needs an upper-case alias entry that points
 * at its FFP 2.0 `countries.id` so the VIN-resolution phase
 * (CountryAliasResolver) can resolve at the speed of a Map lookup.
 *
 * The phase is a pure UPSERT and idempotent. It will never overwrite a
 * row whose `country_id` has been manually corrected by an admin
 * (the COALESCE on update only fills NULLs).
 */

import pool from '../../../../config/database.js';
import { readSmallCsv } from '../oracleCsv.js';

export default async function phase06_country_aliases(ctx) {
  const { csvFiles, state } = ctx;

  if (!csvFiles.GD_COUNTRIES) {
    await state.setPhaseTotal(0);
    await state.setPhaseSummary({ skipped: 'GD_COUNTRIES not present in upload' });
    return;
  }

  const rows = await readSmallCsv(csvFiles.GD_COUNTRIES);
  await state.setPhaseTotal(rows.length);

  const client = await pool.connect();
  try {
    const cRes = await client.query(`SELECT id, code, name FROM countries`);
    const byName = new Map();
    const byCode = new Map();
    for (const r of cRes.rows) {
      byName.set(String(r.name).trim().toUpperCase(), r.id);
      if (r.code) byCode.set(String(r.code).trim().toUpperCase(), r.id);
    }

    await client.query('BEGIN');
    let inserted = 0;
    let updated = 0;
    let unmatched = 0;

    for (const r of rows) {
      if (r.MARK_AS_DELETE === '1') continue;
      const legacyName = (r.COUNTRY_NAME || '').trim();
      if (!legacyName) continue;
      const isoCode = (r.COUNTRY_ISO_ID || '').trim().toUpperCase();
      const key = legacyName.toUpperCase();
      const resolvedId = byCode.get(isoCode) || byName.get(key) || null;
      if (!resolvedId) unmatched += 1;

      const upsert = await client.query(
        `INSERT INTO legacy_country_alias (legacy_name, country_id, country_code, notes)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (legacy_name) DO UPDATE
           SET country_id = COALESCE(legacy_country_alias.country_id, EXCLUDED.country_id),
               country_code = COALESCE(legacy_country_alias.country_code, EXCLUDED.country_code),
               updated_at = NOW()
         RETURNING (xmax = 0) AS inserted`,
        [
          key,
          resolvedId,
          isoCode || null,
          'Auto-seeded from GD_COUNTRIES_DATA_TABLE',
        ]
      );
      if (upsert.rows[0].inserted) inserted += 1;
      else updated += 1;
      await state.bumpPhaseProgress(1);
    }

    await client.query('COMMIT');
    await state.setPhaseSummary({
      total_legacy_countries: rows.length,
      aliases_inserted: inserted,
      aliases_updated: updated,
      legacy_countries_without_ffp2_match: unmatched,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  // Re-load resolver so subsequent phases see the freshly-seeded
  // aliases.
  const client2 = await pool.connect();
  try {
    await ctx.refs.countryAlias.load(client2);
  } finally {
    client2.release();
  }
}
