#!/usr/bin/env node
/**
 * Repair field-fix `countries` for CS region segregation:
 * - remap legacy BRD region FKs (C00→APAC, C12→MEA, …)
 * - upsert full Region_Vs_Country_Mapping sheet
 * - remove duplicate ISO rows (keep newest)
 *
 * Usage: node backend/scripts/repair_country_region_mapping.js
 */
import 'dotenv/config';
import { query } from '../config/database.js';
import { COUNTRY_REGION_SHEET } from '../seeders/user-management/countries.js';
import { verifyCountryRegionMaster } from '../utils/csRegionSegregation.js';

const CANONICAL_REGION_CODES = ['AME', 'APAC', 'EU', 'MEA', 'DOM', 'RIZON'];

async function loadCanonicalRegionIds() {
  const res = await query(
    `SELECT id, code FROM regions WHERE code = ANY($1::text[])`,
    [CANONICAL_REGION_CODES]
  );
  const map = new Map();
  for (const row of res.rows || []) {
    map.set(row.code, row.id);
  }
  return map;
}

async function remapLegacyRegionPointers() {
  await query(`
    UPDATE countries c
    SET region_id = r_canon.id, updated_at = NOW()
    FROM regions r_legacy
    JOIN regions r_canon ON (
      (r_legacy.code = 'C00' AND r_canon.code = 'APAC')
      OR (r_legacy.code = 'C10' AND r_canon.code = 'AME')
      OR (r_legacy.code = 'C11' AND r_canon.code = 'EU')
      OR (r_legacy.code = 'C12' AND r_canon.code = 'MEA')
      OR (r_legacy.code = 'C13' AND r_canon.code = 'DOM')
      OR (r_legacy.code = 'C14' AND r_canon.code = 'RIZON')
    )
    WHERE c.region_id = r_legacy.id
  `);
}

const COUNTRY_FK_TABLES = ['field_fixes', 'field_fix_vins', 'vins'];

async function dedupeCountriesByCode() {
  const dups = await query(`
    SELECT a.id AS old_id, b.id AS keep_id, UPPER(TRIM(a.code)) AS code
    FROM countries a
    JOIN countries b
      ON UPPER(TRIM(a.code)) = UPPER(TRIM(b.code))
     AND a.id <> b.id
     AND a.created_at < b.created_at
  `);
  for (const { old_id, keep_id, code } of dups.rows || []) {
    for (const table of COUNTRY_FK_TABLES) {
      await query(
        `UPDATE ${table} SET country_id = $1 WHERE country_id = $2`,
        [keep_id, old_id]
      ).catch(() => {});
    }
    await query(`DELETE FROM countries WHERE id = $1`, [old_id]);
    console.log(`    deduped country ${code}: ${old_id} → ${keep_id}`);
  }
}

async function upsertSheetCountries(regionByCode) {
  let inserted = 0;
  let updated = 0;
  for (const row of COUNTRY_REGION_SHEET) {
    const code = String(row.country_code || '').trim().toUpperCase();
    const name = String(row.country_name || '').trim();
    const regionCode = String(row.region || '').trim().toUpperCase();
    const regionId = regionByCode.get(regionCode);
    if (!code || !name || !regionId) continue;

    const existing = await query(
      `SELECT id FROM countries WHERE UPPER(TRIM(code)) = $1 ORDER BY updated_at DESC NULLS LAST, created_at DESC LIMIT 1`,
      [code]
    );
    if ((existing.rows || []).length > 0) {
      await query(
        `UPDATE countries SET region_id = $1, name = $2, updated_at = NOW() WHERE id = $3`,
        [regionId, name, existing.rows[0].id]
      );
      updated += 1;
    } else {
      await query(
        `INSERT INTO countries (region_id, code, name) VALUES ($1, $2, $3)`,
        [regionId, code, name]
      );
      inserted += 1;
    }
  }
  return { inserted, updated };
}

async function main() {
  console.log('Repairing country→region mapping for CS segregation…');
  const regionByCode = await loadCanonicalRegionIds();
  const missing = CANONICAL_REGION_CODES.filter((c) => !regionByCode.has(c));
  if (missing.length) {
    console.error('Missing canonical regions:', missing.join(', '));
    console.error('Run migrations 051+ before this repair.');
    process.exit(1);
  }

  await dedupeCountriesByCode();
  console.log('  ✓ Duplicate country codes removed (kept newest)');

  await remapLegacyRegionPointers();
  console.log('  ✓ Legacy region pointers remapped');

  const { inserted, updated } = await upsertSheetCountries(regionByCode);
  console.log(`  ✓ Sheet upsert: ${inserted} inserted, ${updated} updated`);

  await dedupeCountriesByCode();
  console.log('  ✓ Post-upsert dedupe complete');

  const report = await verifyCountryRegionMaster(query);
  if (report.mismatches.length) {
    console.error('\nVerification failed after repair:');
    report.mismatches.forEach((m) => console.error(`  - ${m}`));
    process.exit(1);
  }

  const total = await query('SELECT COUNT(*)::int AS n FROM countries');
  console.log(`\nOK: ${total.rows[0].n} countries; MEA/APAC sample mapping verified.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
