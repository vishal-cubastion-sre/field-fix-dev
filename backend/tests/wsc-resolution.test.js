import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isLegacyOthersWsc,
  pickOthersWscFromList,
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
