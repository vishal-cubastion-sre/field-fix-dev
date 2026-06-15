import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildD2sFfpRequest, formatValidFromForD2s, resolveD2sOriginForPlant } from '../services/d2s/D2sSubmissionMapper.js';
import { D2S_FFP_REQUEST_SAMPLE, D2S_SYNC_ACTION, D2S_SOURCE_SYSTEM } from '../services/d2s/d2sApiContracts.js';

describe('D2sSubmissionMapper', () => {
  it('formatValidFromForD2s converts dotted dates to YYYY-MM-DD', () => {
    assert.equal(formatValidFromForD2s('2026.08.26'), '2026-08-26');
    assert.equal(formatValidFromForD2s('2026-08-26'), '2026-08-26');
  });

  it('formatValidFromForD2s clamps past dates to today (Asia/Tokyo)', () => {
    assert.equal(formatValidFromForD2s('2000-01-01'), formatValidFromForD2s(new Date().toISOString()));
  });

  it('resolveD2sOriginForPlant maps INT to JP for plant 5758', () => {
    assert.equal(resolveD2sOriginForPlant('INT', '5758'), 'JP');
    assert.equal(resolveD2sOriginForPlant('JP', '5758'), 'JP');
    assert.equal(resolveD2sOriginForPlant('INT', '9999'), 'INT');
  });

  it('buildD2sFfpRequest maps preview rows to exact FFP_REQUEST keys', () => {
    const preview = {
      cft_number: '8000',
      bom_data: [
        {
          kit_header_part_no: 'LT013A01EX',
          plant: '5758',
          valid_from: '2026.08.26',
          child_part_number: '789',
          child_part_quantity: 1,
          bom_usage: '3',
          psa: 'PSA_R_KITS',
        },
      ],
      material_master_data: [
        {
          material_number: 'LT013A01EX',
          dist_channel: '6',
          material_description_en: 'Direct',
          material_description_ja: '3',
          country_of_origin: 'INT',
          seihin_code: '',
          hanbai_code: '',
          hinmoku_code: '',
          yuken_code: '00',
        },
      ],
    };

    const body = buildD2sFfpRequest(preview, { requestedBy: 'QM_USER' });
    const req = body.FFP_REQUEST;
    const sample = D2S_FFP_REQUEST_SAMPLE.FFP_REQUEST;

    assert.equal(req.cftNumber, sample.cftNumber);
    assert.equal(req.syncAction, D2S_SYNC_ACTION);
    assert.equal(req.requestMeta.sourceSystem, D2S_SOURCE_SYSTEM);
    assert.equal(req.requestMeta.requestedBy, 'QM_USER');
    assert.equal(req.Status, '');
    assert.equal(req.Message, '');

    assert.equal(req.bomData.length, 1);
    assert.deepEqual(req.bomData[0], {
      kitPartNo: 'LT013A01EX',
      plant: '5758',
      validFrom: '2026-08-26',
      childPartNo: '789',
      quantity: 1,
      bomUsage: '3',
      psa: 'PSA_R_KITS',
      Status: '',
      Message: '',
    });

    assert.equal(req.materialMasterData.length, 1);
    assert.deepEqual(req.materialMasterData[0], {
      materialNumber: 'LT013A01EX',
      distChannel: '6',
      descriptionEn: 'Direct',
      descriptionJa: '3',
      origin: 'JP',
      seihin: '',
      hanbai: '',
      hinmoku: '',
      yuken: '00',
      Status: '',
      Message: '',
    });

    assert.match(req.requestMeta.requestId, /^ffp-\d{8}-\d{4}$/);
    assert.ok(req.requestMeta.timestamp);
  });
});
