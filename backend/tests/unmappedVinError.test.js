import test from 'node:test';
import assert from 'node:assert/strict';
import { formatUnmappedVinError } from '../services/FieldFixService.js';
import { resolveWscForVinSync } from '../services/wscResolutionService.js';

test('formatUnmappedVinError includes country and bucket context', () => {
  const msg = formatUnmappedVinError([
    { vin: 'VIN123', country_name: 'Chile', bucket_code: 'C10' },
    { vin: 'VIN456', country_name: 'New Zealand', bucket_code: 'C11' },
  ]);
  assert.match(msg, /country not covered by selected WSC codes/);
  assert.match(msg, /VIN123 \(Chile → bucket C10\)/);
  assert.match(msg, /VIN456 \(New Zealand → bucket C11\)/);
});

test('formatUnmappedVinError truncates long lists', () => {
  const details = Array.from({ length: 8 }, (_, i) => ({
    vin: `VIN${i}`,
    country_name: 'Chile',
    bucket_code: 'C10',
  }));
  const msg = formatUnmappedVinError(details);
  assert.match(msg, /\.\.\.$/);
  assert.doesNotMatch(msg, /VIN7/);
});

test('Chile C10 bucket does not match C12/C13 WSC rows (bucket resolution)', () => {
  const wscCodes = [
    { wsc_code: 'SC12006', wsc_bucket_code: 'C12', region_id: 'reg-apac' },
    { wsc_code: 'SC13008', wsc_bucket_code: 'C13', region_id: 'reg-apac' },
  ];
  const bucketMatch = resolveWscForVinSync(
    {
      countryId: 'c-cl',
      countryRegionId: 'reg-ame',
      countryMarketBucketCode: 'C10',
    },
    wscCodes
  );
  assert.notEqual(bucketMatch.resolution_source, 'upload_country_bucket');
  const msg = formatUnmappedVinError([
    { vin: 'JLFFN62FK0KJ40103', country_name: 'Chile', bucket_code: 'C10' },
  ]);
  assert.match(msg, /Chile → bucket C10/);
});
