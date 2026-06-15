import test from 'node:test';
import assert from 'node:assert/strict';
import {
  brdWscBucketToRegionCode,
  BRD_WSC_BUCKET_TO_REGION_CODE,
  deriveValidRegions,
  resolveRegionIdFromVinRow,
} from '../utils/csRegionSegregation.js';

const ALL_REGIONS = [
  { id: 'r-ame', code: 'AME', name: 'Americas' },
  { id: 'r-apac', code: 'APAC', name: 'Asia Pacific' },
  { id: 'r-dom', code: 'DOM', name: 'Domestic Market (Japan)' },
  { id: 'r-eu', code: 'EU', name: 'Europe' },
  { id: 'r-mea', code: 'MEA', name: 'Middle East Africa' },
  { id: 'r-rizon', code: 'RIZON', name: 'RIZON' },
];

const COUNTRIES = [
  { id: 'c-us', code: 'US', name: 'USA', region_id: 'r-ame' },
  { id: 'c-ke', code: 'KE', name: 'Kenya', region_id: 'r-mea' },
  { id: 'c-de', code: 'DE', name: 'Germany', region_id: 'r-eu' },
];

test('brdWscBucketToRegionCode aligns with migration 051 (not all APAC)', () => {
  assert.equal(brdWscBucketToRegionCode('C10'), 'AME');
  assert.equal(brdWscBucketToRegionCode('C11'), 'EU');
  assert.equal(brdWscBucketToRegionCode('C12'), 'MEA');
  assert.equal(brdWscBucketToRegionCode('C13'), 'DOM');
  assert.equal(brdWscBucketToRegionCode('C14'), 'RIZON');
  assert.equal(brdWscBucketToRegionCode('C00'), 'APAC');
});

test('BRD map does not route C12 to APAC (MEA segregation regression)', () => {
  assert.notEqual(BRD_WSC_BUCKET_TO_REGION_CODE.C12, 'APAC');
  assert.equal(BRD_WSC_BUCKET_TO_REGION_CODE.C12, 'MEA');
});

test('BRD map does not route C11/C13 to APAC', () => {
  assert.equal(BRD_WSC_BUCKET_TO_REGION_CODE.C11, 'EU');
  assert.equal(BRD_WSC_BUCKET_TO_REGION_CODE.C13, 'DOM');
});

test('resolveRegionIdFromVinRow uses country_region_id from API', () => {
  assert.equal(
    resolveRegionIdFromVinRow({ country_region_id: 'r-mea' }, COUNTRIES),
    'r-mea',
  );
});

test('resolveRegionIdFromVinRow resolves via country code master lookup', () => {
  assert.equal(
    resolveRegionIdFromVinRow({ country_code: 'US' }, COUNTRIES),
    'r-ame',
  );
});

test('resolveRegionIdFromVinRow ignores vin_region_id and effective_region_id', () => {
  assert.equal(
    resolveRegionIdFromVinRow(
      { vin_region_id: 'r-apac', effective_region_id: 'r-apac', country_code: 'US' },
      COUNTRIES,
    ),
    'r-ame',
  );
  assert.equal(
    resolveRegionIdFromVinRow({ vin_region_id: 'r-apac', effective_region_id: 'r-apac' }, COUNTRIES),
    null,
  );
});

test('deriveValidRegions returns Americas for US VIN country', () => {
  const result = deriveValidRegions({
    regions: ALL_REGIONS,
    vinAffectedRegionIds: [],
    vinRows: [{ country_code: 'US' }],
    countries: COUNTRIES,
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].code, 'AME');
});

test('deriveValidRegions ignores WSC when vinAffectedRegionIds has EU only', () => {
  const result = deriveValidRegions({
    regions: ALL_REGIONS,
    vinAffectedRegionIds: ['r-eu'],
    vinRows: [],
    countries: COUNTRIES,
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].code, 'EU');
});

test('deriveValidRegions returns empty when no VIN country resolves', () => {
  const result = deriveValidRegions({
    regions: ALL_REGIONS,
    vinAffectedRegionIds: [],
    vinRows: [],
    countries: COUNTRIES,
  });
  assert.equal(result.length, 0);
});

test('deriveValidRegions returns AME and MEA for multiple country-mapped VINs', () => {
  const result = deriveValidRegions({
    regions: ALL_REGIONS,
    vinAffectedRegionIds: [],
    vinRows: [{ country_code: 'US' }, { country_code: 'KE' }],
    countries: COUNTRIES,
  });
  const codes = result.map((r) => r.code).sort();
  assert.deepEqual(codes, ['AME', 'MEA']);
});
