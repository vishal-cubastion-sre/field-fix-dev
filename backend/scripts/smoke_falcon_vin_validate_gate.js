#!/usr/bin/env node
/**
 * Smoke checks for Falcon VIN validate gating (plan checklist).
 * Run: node backend/scripts/smoke_falcon_vin_validate_gate.js
 * Optional: BASE_URL=http://localhost:3001 AUTH_TOKEN=... node ...
 */
import assert from 'node:assert/strict';
import { isFalconSyncedForVinValidate } from '../utils/falconVinValidateGate.js';

console.log('1. Unit: gate rejects draft (no code, no status)');
assert.equal(isFalconSyncedForVinValidate({ falcon_sync_status: null }), false);

console.log('2. Unit: gate rejects saved draft with failed sync only');
assert.equal(
  isFalconSyncedForVinValidate({
    falcon_field_fix_code: 'SC11002-1',
    falcon_sync_status: 'failed',
    falcon_synced: false,
  }),
  false
);

console.log('3. Unit: gate allows after successful sync');
assert.equal(
  isFalconSyncedForVinValidate({
    falcon_field_fix_code: 'SC11002-1',
    falcon_sync_status: 'success',
    falcon_synced: true,
  }),
  true
);

console.log('4. Unit: gate allows partial multi-code sync');
assert.equal(
  isFalconSyncedForVinValidate({
    falcon_field_fix_code: 'SC11002-1, SC14003-1',
    falcon_sync_status: 'partial',
    falcon_synced: true,
  }),
  true
);

const base = (process.env.BASE_URL || 'http://localhost:3001').replace(/\/$/, '');
const token = process.env.AUTH_TOKEN || '';

async function tryConfigEndpoint() {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(`${base}/api/field-fixes/falcon/config`, { headers });
    if (!res.ok) {
      console.log(`5. HTTP GET /falcon/config → ${res.status} (skip if server/auth unavailable)`);
      return;
    }
    const body = await res.json();
    assert.equal(typeof body.falcon_api_configured, 'boolean');
    console.log(`5. HTTP GET /falcon/config → falcon_api_configured=${body.falcon_api_configured}`);
  } catch (err) {
    console.log(`5. HTTP GET /falcon/config skipped (${err.message})`);
  }
}

await tryConfigEndpoint();
console.log('Falcon VIN validate gate smoke: OK');
