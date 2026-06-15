import test from 'node:test';
import assert from 'node:assert/strict';
import {
  enrichWscCodesForDisplay,
  collectOthersCountryIdsFromVins,
} from '../utils/wscDisplayEnrichment.js';

const displayWscBuckets = [
  { id: 'b11', code: 'C11', name: 'New Zealand', sort_order: 11 },
  { id: 'b13', code: 'C13', name: 'Taiwan', sort_order: 13 },
  { id: 'b00', code: 'C00', name: 'Others', sort_order: 100 },
];

const countries = [
  { id: 'c-nz', code: 'NZ', name: 'New Zealand', region_id: 'reg-apac' },
  { id: 'c-tw', code: 'TW', name: 'Taiwan', region_id: 'reg-apac' },
  { id: 'c-de', code: 'DE', name: 'Germany', region_id: 'reg-eu' },
  { id: 'c-in', code: 'IN', name: 'India', region_id: 'reg-other' },
];

const sharedRegion = 'reg-apac';

test('enrichWscCodesForDisplay: distinct bucket labels for two WSC rows (not shared region list)', () => {
  const wscCodes = [
    { wsc_code: 'RC11017', wsc_bucket_code: 'C11', region_id: sharedRegion },
    { wsc_code: 'RC13019', wsc_bucket_code: 'C13', region_id: sharedRegion },
  ];
  const master = { country_ids: ['c-nz', 'c-tw'], wsc_codes: wscCodes };
  const out = enrichWscCodesForDisplay(wscCodes, master, {
    countries,
    displayWscBuckets,
    vinRows: [],
  });
  assert.equal(out[0].subtext, 'C11 — New Zealand');
  assert.equal(out[1].subtext, 'C13 — Taiwan');
});

test('enrichWscCodesForDisplay: C00 before VIN upload shows bucket label only', () => {
  const wscCodes = [{ wsc_code: 'RC00038', wsc_bucket_code: 'C00', region_id: 'reg-eu' }];
  const master = { country_ids: ['c-de'], wsc_codes: wscCodes };
  const out = enrichWscCodesForDisplay(wscCodes, master, {
    countries,
    displayWscBuckets,
    vinRows: [],
  });
  assert.equal(out[0].subtext, 'C00 — Others');
  assert.ok(!out[0].subtext.includes('Germany'));
});

test('enrichWscCodesForDisplay: C00 after VIN upload lists Others-mapped countries', () => {
  const wscCodes = [
    { wsc_code: 'RC11017', wsc_bucket_code: 'C11', region_id: sharedRegion },
    { wsc_code: 'RC00038', wsc_bucket_code: 'C00', region_id: 'reg-eu' },
  ];
  const master = { country_ids: ['c-nz', 'c-de', 'c-in'], wsc_codes: wscCodes };
  const vinRows = [
    { country_id: 'c-in', region_id: 'reg-other' },
    { country_id: 'c-nz', region_id: sharedRegion },
  ];
  const out = enrichWscCodesForDisplay(wscCodes, master, {
    countries,
    displayWscBuckets,
    vinRows,
  });
  const othersRow = out.find((w) => w.wsc_bucket_code === 'C00');
  assert.ok(othersRow);
  assert.equal(othersRow.subtext, 'India');
  assert.equal(out.find((w) => w.wsc_bucket_code === 'C11')?.subtext, 'C11 — New Zealand');
});

test('collectOthersCountryIdsFromVins: unmatched region falls to Others WSC', () => {
  const wscCodes = [
    { wsc_code: 'RC11017', region_id: 'reg-nafta' },
    { wsc_code: 'C00751', wsc_bucket_code: 'C00', region_id: 'reg-eu' },
  ];
  const ids = collectOthersCountryIdsFromVins(
    [{ country_id: 'c-in', region_id: 'reg-apac' }],
    wscCodes,
    countries
  );
  assert.deepEqual(ids, ['c-in']);
});
