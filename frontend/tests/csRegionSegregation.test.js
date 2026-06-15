import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveValidRegions,
  resolveRegionIdFromVinRow,
} from '../../backend/utils/csRegionSegregation.js';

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

test('resolveRegionIdFromVinRow uses country master only', () => {
  assert.equal(resolveRegionIdFromVinRow({ country_code: 'US' }, COUNTRIES), 'r-ame');
  assert.equal(resolveRegionIdFromVinRow({ vin_region_id: 'r-apac' }, COUNTRIES), null);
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

test('deriveValidRegions returns EU only from vinAffectedRegionIds (WSC not used)', () => {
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
