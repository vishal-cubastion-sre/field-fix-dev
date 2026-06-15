import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isLegacyOthersWsc,
  pickOthersWscFromList,
  pickWscForMarketBucket,
  resolveWscForVinSync
} from '../services/wscResolutionService.js';

test('BRD C00### is treated as Others bucket', () => {
  assert.equal(isLegacyOthersWsc('C00751'), true);
  assert.equal(isLegacyOthersWsc('C00752'), true);
});

test('BRD C10### is not Others (must not match substring C00)', () => {
  assert.equal(isLegacyOthersWsc('C10752'), false);
  assert.equal(isLegacyOthersWsc('C10001'), false);
});

test('Legacy SC00 / RC00 slot codes still count as Others', () => {
  assert.equal(isLegacyOthersWsc('SC00-001'), true);
  assert.equal(isLegacyOthersWsc('RC00'), true);
});

test('pickOthersWscFromList picks BRD C00 over other buckets', () => {
  const list = [{ wsc_code: 'C10752' }, { wsc_code: 'C00751' }];
  assert.equal(pickOthersWscFromList(list), 'C00751');
});

test('multi-WSC field fix: VIN country region picks matching WSC row', () => {
  const r = resolveWscForVinSync(
    { countryId: 'c1', countryRegionId: 'reg-nafta' },
    [
      { wsc_code: 'C00751', region_id: 'reg-apac' },
      { wsc_code: 'C10752', region_id: 'reg-nafta' }
    ]
  );
  assert.equal(r.resolved_wsc_code, 'C10752');
  assert.equal(r.resolution_source, 'upload_country');
});

test('pickWscForMarketBucket prefers bucket id then bucket code', () => {
  const wscCodes = [
    { wsc_code: 'RC11017', wsc_market_bucket_id: 'b11', wsc_bucket_code: 'C11', region_id: 'reg-apac' },
    { wsc_code: 'RC13019', wsc_market_bucket_id: 'b13', wsc_bucket_code: 'C13', region_id: 'reg-apac' },
  ];
  assert.equal(pickWscForMarketBucket(wscCodes, { bucketId: 'b13' }), 'RC13019');
  assert.equal(pickWscForMarketBucket(wscCodes, { bucketCode: 'C11' }), 'RC11017');
});

test('multi-WSC same region: bucket disambiguates NZ vs TW', () => {
  const sharedRegion = 'reg-apac';
  const wscCodes = [
    { wsc_code: 'RC11017', wsc_bucket_code: 'C11', region_id: sharedRegion },
    { wsc_code: 'RC13019', wsc_bucket_code: 'C13', region_id: sharedRegion },
  ];
  const nz = resolveWscForVinSync(
    {
      countryId: 'c-nz',
      countryRegionId: sharedRegion,
      countryMarketBucketCode: 'C11',
    },
    wscCodes
  );
  const tw = resolveWscForVinSync(
    {
      countryId: 'c-tw',
      countryRegionId: sharedRegion,
      countryMarketBucketCode: 'C13',
    },
    wscCodes
  );
  assert.equal(nz.resolved_wsc_code, 'RC11017');
  assert.equal(nz.resolution_source, 'upload_country_bucket');
  assert.equal(tw.resolved_wsc_code, 'RC13019');
  assert.equal(tw.resolution_source, 'upload_country_bucket');
});
