import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQmWorkOrderBlocks } from '../services/documentGeneration/fieldFixDocumentContext.js';
import { brdRegionCodeToWscBucketCode } from '../utils/wscMarketBucket.js';

// Mirror DocumentOrchestrator.isQmFieldLevelDoc — QM WO/VIN list are field-level combined files.
function isQmFieldLevelDoc(documentType) {
  return documentType === 'cover_letter' || documentType === 'work_order' || documentType === 'vin_list';
}

test('QM work order and VIN list are field-level documents', () => {
  assert.equal(isQmFieldLevelDoc('work_order'), true);
  assert.equal(isQmFieldLevelDoc('vin_list'), true);
  assert.equal(isQmFieldLevelDoc('qm_document'), false);
});

test('brdRegionCodeToWscBucketCode maps macro regions', () => {
  assert.equal(brdRegionCodeToWscBucketCode('AME'), 'C10');
  assert.equal(brdRegionCodeToWscBucketCode('MEA'), 'C12');
  assert.equal(brdRegionCodeToWscBucketCode('APAC'), 'C00');
  assert.equal(brdRegionCodeToWscBucketCode(''), null);
});

test('buildQmWorkOrderBlocks keeps WSC rows with VINs and drops empty regions', () => {
  const wsc = [
    { wsc_code: 'SC10025', region_id: 'r-ame', vin_count: 73, countries_label: 'Chile' },
    { wsc_code: 'SC14020', region_id: 'r-eu', vin_count: 0, countries_label: 'Europe' },
  ];
  const regions = [
    { region_id: 'r-ame', region_name: 'Americas', vin_count: 73, countries_label: 'Chile' },
    { region_id: 'r-mea', region_name: 'Middle East Africa', vin_count: 29, countries_label: 'Kenya, Kuwait' },
  ];
  const blocks = buildQmWorkOrderBlocks(wsc, regions);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].wsc_code, 'SC10025');
  assert.equal(blocks[0].vin_count, 73);
  assert.equal(blocks[1].region_name, 'Middle East Africa');
  assert.equal(blocks[1].vin_count, 29);
});

test('buildQmWorkOrderBlocks does not duplicate region covered by WSC', () => {
  const wsc = [{ wsc_code: 'SC10025', region_id: 'r-ame', vin_count: 10 }];
  const regions = [{ region_id: 'r-ame', region_name: 'Americas', vin_count: 10 }];
  assert.equal(buildQmWorkOrderBlocks(wsc, regions).length, 1);
});
