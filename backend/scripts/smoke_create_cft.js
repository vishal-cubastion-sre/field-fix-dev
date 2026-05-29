#!/usr/bin/env node
/*
 * smoke_create_cft.js — verifies that a fully-populated CFT row
 * actually flips `is_complete` to TRUE (and so will show up on the
 * Create Field Fix dropdown).
 *
 * Why: the "no CFTs available" dropdown bug was diagnosed to a chain of
 *      (a) `MasterCftService.findAll(true)` filtering on `is_complete = TRUE`,
 *      (b) the BEFORE INSERT/UPDATE trigger only marking a row complete
 *          when all five of {wsc_code, kit_part_number, mftbc_accounting_order,
 *          region_id, vehicle_model_id} are non-null AND non-empty,
 *      (c) the FFP 1.0 importer's phase 8 creating stubs that never set
 *          the last four fields.
 *
 *      Migration 078 + the phase 8 no-op address the legacy stub side.
 *      This script proves that the Code-Gen create path itself is sound,
 *      i.e. a row inserted with all five fields really does become
 *      `is_complete = true`. If it does NOT we patch
 *      `MasterCftModel.create()` (typically: coalesce empty strings to NULL).
 *
 * Run with: node backend/scripts/smoke_create_cft.js
 */

import '../load-env.js';
import pool from '../config/database.js';
import { MasterCftModel } from '../models/MasterCftModel.js';

function ts() {
  return new Date().toISOString().replace(/[-:T.]/g, '').slice(0, 14);
}

async function pickReferenceIds() {
  // Any region + any vehicle_model — we just need real UUIDs so the
  // FKs are satisfied.
  const region = await pool.query(
    'SELECT id, code, name FROM regions ORDER BY created_at ASC LIMIT 1'
  );
  if (region.rowCount === 0) {
    throw new Error('No rows in `regions` — seed the DB first (npm run seed).');
  }
  const model = await pool.query(
    'SELECT id, model_code, name FROM vehicle_models ORDER BY created_at ASC LIMIT 1'
  );
  if (model.rowCount === 0) {
    throw new Error('No rows in `vehicle_models` — seed the DB first (npm run seed).');
  }
  return { region: region.rows[0], model: model.rows[0] };
}

async function main() {
  const cftNumber = `SMOKE-CFT-${ts()}`;
  console.log(`[smoke_create_cft] using cft_number = ${cftNumber}`);

  const { region, model } = await pickReferenceIds();
  console.log(`[smoke_create_cft] region = ${region.code} (${region.id})`);
  console.log(`[smoke_create_cft] model  = ${model.model_code} / ${model.name} (${model.id})`);

  const hasNewColumns = await MasterCftModel.checkColumnsExist();
  console.log(`[smoke_create_cft] hasNewColumns = ${hasNewColumns}`);

  const payload = {
    cft_number: cftNumber,
    wsc_code: `SMOKE-${ts().slice(-6)}`,
    kit_part_number: `${model.model_code}999A01EX`,
    mftbc_accounting_order: '999999',
    region_id: region.id,
    vehicle_model_id: model.id,
    segment_code: 'TRUCK',
    countries: 'JP',
    parts_json: [{ part_number: 'SMOKE-PART-001', description: 'smoke test', quantity_per_vin: 1 }],
    country_ids: [],
    region_ids: [region.id],
    wsc_codes: [`SMOKE-${ts().slice(-6)}`],
    plant: '5758',
    valid_from_date: new Date().toISOString().split('T')[0],
    bom_usage: '3',
    psa_code: 'PSA_R_KITS',
    distribution_channel: 'FE',
    material_description_id: 1,
    country_of_origin: 'JP',
    seihin_code: 'SMOKE-S',
    hanbai_code: 'SMOKE-H',
    hinmoku_code: 'SMOKE-K',
    yuken_code: '00',
    campaign_type: 'recall',
  };

  let inserted;
  try {
    inserted = await MasterCftModel.create(payload, hasNewColumns);
  } catch (err) {
    console.error('[smoke_create_cft] INSERT FAILED:', err.message);
    process.exitCode = 1;
    return;
  }

  console.log('\n[smoke_create_cft] inserted row:');
  console.log(
    JSON.stringify(
      {
        cft_number: inserted.cft_number,
        wsc_code: inserted.wsc_code,
        kit_part_number: inserted.kit_part_number,
        mftbc_accounting_order: inserted.mftbc_accounting_order,
        region_id: inserted.region_id,
        vehicle_model_id: inserted.vehicle_model_id,
        is_complete: inserted.is_complete,
        d2s_sync_status: inserted.d2s_sync_status,
      },
      null,
      2
    )
  );

  const verify = await pool.query(
    `SELECT is_complete, wsc_code, kit_part_number, mftbc_accounting_order, region_id, vehicle_model_id
       FROM master_cft_data WHERE cft_number = $1`,
    [cftNumber]
  );

  const row = verify.rows[0];
  console.log('\n[smoke_create_cft] post-insert verification:');
  console.log(JSON.stringify(row, null, 2));

  let pass = row?.is_complete === true;
  if (!pass) {
    console.error('\n[smoke_create_cft] FAIL — is_complete did not flip to TRUE');
    console.error('  Likely causes:');
    console.error('    • one of the five required fields was inserted as "" instead of a value');
    console.error('    • MasterCftModel.create()'
      + ' must coalesce empty strings to NULL or fill missing fields');
  } else {
    console.log('\n[smoke_create_cft] PASS — is_complete = TRUE, row will appear on Create Field Fix dropdown.');
  }

  // Also verify it would actually show up in the dropdown query.
  const dropdown = await MasterCftModel.findAll(true);
  const onDropdown = dropdown.some((r) => r.cft_number === cftNumber);
  console.log(
    `[smoke_create_cft] dropdown query (findAll(true)) returned ${dropdown.length} row(s); smoke CFT visible: ${onDropdown}`
  );
  if (pass && !onDropdown) {
    console.error('[smoke_create_cft] WARNING — row is complete but does not appear in findAll(true).');
    pass = false;
  }

  // Cleanup unless KEEP_SMOKE_CFT=1 is set.
  if (process.env.KEEP_SMOKE_CFT !== '1') {
    await pool.query('DELETE FROM master_cft_data WHERE cft_number = $1', [cftNumber]);
    console.log(`[smoke_create_cft] cleaned up smoke row ${cftNumber}`);
  } else {
    console.log(`[smoke_create_cft] KEEP_SMOKE_CFT=1, leaving ${cftNumber} in place`);
  }

  process.exitCode = pass ? 0 : 1;
}

main()
  .catch((err) => {
    console.error('[smoke_create_cft] FATAL:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end().catch(() => {});
  });
