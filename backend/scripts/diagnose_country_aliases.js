#!/usr/bin/env node
/*
 * List GD_COUNTRIES rows that phase 6 cannot map to FFP 2.0 `countries`.
 *
 * Usage (CSV from extracted FFP_DUMP):
 *   node scripts/diagnose_country_aliases.js path/to/GD_COUNTRIES_DATA_TABLE.csv
 *
 * Usage (after an import, from DB):
 *   node scripts/diagnose_country_aliases.js --from-db
 */

import '../load-env.js';
import fs from 'fs';
import path from 'path';
import pool from '../config/database.js';
import { readSmallCsv } from '../services/dataManagement/legacyImport/oracleCsv.js';

function diagnoseRows(rows, countries) {
  const byName = new Map();
  const byCode = new Map();
  for (const r of countries) {
    byName.set(String(r.name).trim().toUpperCase(), r);
    if (r.code) byCode.set(String(r.code).trim().toUpperCase(), r);
  }

  const unmatched = [];
  let matched = 0;
  let skippedDeleted = 0;
  let skippedEmpty = 0;

  for (const r of rows) {
    if (r.MARK_AS_DELETE === '1') {
      skippedDeleted += 1;
      continue;
    }
    const legacyName = (r.COUNTRY_NAME || '').trim();
    if (!legacyName) {
      skippedEmpty += 1;
      continue;
    }
    const isoCode = (r.COUNTRY_ISO_ID || '').trim().toUpperCase();
    const key = legacyName.toUpperCase();
    const resolvedId = (isoCode && byCode.get(isoCode)?.id) || byName.get(key)?.id || null;
    if (resolvedId) {
      matched += 1;
      continue;
    }
    const ffp2ByName = byName.get(key) || null;
    const ffp2ByIso = isoCode ? byCode.get(isoCode) || null : null;
    unmatched.push({
      legacy_name: legacyName,
      legacy_iso: isoCode || null,
      legacy_country_id: (r.COUNTRY_ID || '').trim() || null,
      ffp2_name_if_exact: ffp2ByName?.name || null,
      ffp2_code_if_iso: ffp2ByIso?.code || null,
    });
  }

  return {
    total_csv_rows: rows.length,
    skipped_deleted: skippedDeleted,
    skipped_empty_name: skippedEmpty,
    processed: rows.length - skippedDeleted - skippedEmpty,
    matched,
    unmatched_count: unmatched.length,
    unmatched: unmatched.sort((a, b) => a.legacy_name.localeCompare(b.legacy_name)),
  };
}

async function loadCountries(client) {
  const cRes = await client.query(`SELECT id, code, name FROM countries ORDER BY name`);
  return cRes.rows;
}

async function loadFromDb() {
  const client = await pool.connect();
  try {
    const countries = await loadCountries(client);
    const aliasRes = await client.query(
      `SELECT legacy_name, country_code, country_id, notes
         FROM legacy_country_alias
        WHERE country_id IS NULL
        ORDER BY legacy_name`
    );
    const autoRes = await client.query(
      `SELECT legacy_name, country_code, country_id
         FROM legacy_country_alias
        WHERE country_id IS NULL
          AND notes = 'Auto-seeded from GD_COUNTRIES_DATA_TABLE'
        ORDER BY legacy_name`
    );
    return { countries, allNullAliases: aliasRes.rows, autoSeededNull: autoRes.rows };
  } finally {
    client.release();
    await pool.end();
  }
}

async function main() {
  const arg = process.argv[2];
  if (!arg) {
    console.error(
      'Usage: diagnose_country_aliases.js <GD_COUNTRIES_DATA_TABLE.csv> | --from-db'
    );
    process.exit(2);
  }

  if (arg === '--from-db') {
    const { countries, allNullAliases, autoSeededNull } = await loadFromDb();
    console.log(JSON.stringify({ countries_in_ffp2: countries.length, allNullAliases, autoSeededNull }, null, 2));
    return;
  }

  const csvPath = path.resolve(arg);
  if (!fs.existsSync(csvPath)) {
    console.error(`File not found: ${csvPath}`);
    process.exit(1);
  }

  const client = await pool.connect();
  try {
    const countries = await loadCountries(client);
    const rows = await readSmallCsv(csvPath);
    const report = diagnoseRows(rows, countries);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
