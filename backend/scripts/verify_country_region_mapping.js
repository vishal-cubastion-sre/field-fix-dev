#!/usr/bin/env node
/**
 * Verify CS region segregation prerequisites: migration 053 + MEA/APAC country→region mapping.
 * Usage: node backend/scripts/verify_country_region_mapping.js
 */
import 'dotenv/config';
import { query } from '../config/database.js';
import {
  verifyCountryRegionMaster,
  BRD_WSC_BUCKET_TO_REGION_CODE,
} from '../utils/csRegionSegregation.js';

async function main() {
  console.log('BRD bucket → region map:', BRD_WSC_BUCKET_TO_REGION_CODE);
  const report = await verifyCountryRegionMaster(query);

  console.log('\nMigration 053 applied:', report.migration053Applied ? 'yes' : 'NO');
  console.log('\nMEA sample countries:');
  for (const row of report.meaMappings) {
    console.log(`  ${row.code} → ${row.region_code ?? 'NULL'}`);
  }
  console.log('\nAPAC sample countries:');
  for (const row of report.apacMappings) {
    console.log(`  ${row.code} → ${row.region_code ?? 'NULL'}`);
  }

  if (report.mismatches.length) {
    console.error('\nMismatches:');
    report.mismatches.forEach((m) => console.error(`  - ${m}`));
    if (!report.migration053Applied) {
      console.error('\nHint: run `npm run migrate` to apply 053_sync_countries_region_ids_full_sheet.');
    }
    process.exit(1);
  }

  console.log('\nOK: country→region master data matches expected MEA/APAC mapping.');
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
