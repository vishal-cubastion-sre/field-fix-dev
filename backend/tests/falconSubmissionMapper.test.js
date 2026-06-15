import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  collectChassisNumbers,
  buildVinAssociationRequest,
  formatAccountingOrderForFalcon,
  resolveFalconStatus,
  resolveSubmissionFieldFixCode,
  resolveFieldFixDescriptionForFalcon,
  resolveJimuhiCostForFalcon,
  mapOemPartsFromKitParts,
  applyOemUnitPriceLimits,
  applyCatalogFallbackForFalcon,
  finalizeFalconSubmissionBody,
} from '../services/falcon/FalconSubmissionMapper.js';
import {
  FALCON_VIN_ASSOCIATION_REQUEST_SAMPLE,
  FALCON_VIN_ASSOCIATION_RESPONSE_SAMPLE,
} from '../services/falcon/falconApiContracts.js';

describe('FalconSubmissionMapper', () => {
  it('formatAccountingOrderForFalcon preserves Code Gen ** segment', () => {
    assert.equal(formatAccountingOrderForFalcon('  M7-26-**-AB  '), 'M7-26-**-AB');
  });

  it('resolveFieldFixDescriptionForFalcon uses field fix title and QM work order number', () => {
    const ff = {
      name: '[LDT_EXP] Brake dragging issue',
      ff_qm_code_number: 'M7-26-AP-001',
      work_description: 'Procedure step text',
    };
    assert.equal(
      resolveFieldFixDescriptionForFalcon(ff, {}),
      '[LDT_EXP] Brake dragging issue M7-26-AP-001'
    );
    assert.equal(
      resolveFieldFixDescriptionForFalcon(
        {},
        { name: 'Inline title', ffQmCodeNumber: 'M7-26-EU-002' }
      ),
      'Inline title M7-26-EU-002'
    );
  });

  it('resolveJimuhiCostForFalcon uses stored value or dummy default', () => {
    assert.equal(resolveJimuhiCostForFalcon({ planned_jimuhi_cost: 250 }, {}), 250);
    assert.equal(resolveJimuhiCostForFalcon({}, { jimuhiCost: 99 }), 99);
    assert.equal(resolveJimuhiCostForFalcon({}, {}), 1);
    assert.equal(resolveJimuhiCostForFalcon({ planned_jimuhi_cost: 0 }, {}), 1);
  });

  it('finalizeFalconSubmissionBody always includes JIMUHI service line', async () => {
    const out = await finalizeFalconSubmissionBody(
      { fieldFixCode: 'SC11002-1', standardLabor: [], oemInstalledParts: [] },
      { name: 'Campaign', ff_qm_code_number: 'M7-26-JP-003' },
      {}
    );
    assert.equal(out.services.length, 1);
    assert.equal(out.services[0].serviceDescription, 'JIMUHI');
    assert.equal(out.services[0].unitPriceLimit.JPY, 1);
  });

  it('finalizeFalconSubmissionBody sends stored Jimuhi cost to Falcon', async () => {
    const out = await finalizeFalconSubmissionBody(
      { fieldFixCode: 'SC11002-1', standardLabor: [], oemInstalledParts: [] },
      { planned_jimuhi_cost: 420 },
      {}
    );
    assert.equal(out.services[0].unitPriceLimit.JPY, 420);
  });

  it('finalizeFalconSubmissionBody sets fieldFixDescription from title and work order', async () => {
    const out = await finalizeFalconSubmissionBody(
      { fieldFixCode: 'SC11002-1', standardLabor: [], oemInstalledParts: [] },
      {
        name: 'Campaign title',
        ff_qm_code_number: 'M7-26-JP-003',
        work_description: 'Should not be used as Falcon title',
      },
      {}
    );
    assert.equal(out.fieldFixDescription, 'Campaign title M7-26-JP-003');
  });

  it('mapOemPartsFromKitParts accepts short part numbers', () => {
    const parts = mapOemPartsFromKitParts({
      kitParts: [
        {
          kitPartNumber: 'AB',
          childParts: [{ partNumber: 'X1', description: 'child', quantity: 1 }],
        },
      ],
    });
    assert.equal(parts.length, 1);
    assert.equal(parts[0].partNumber, 'X1');
  });

  it('finalizeFalconSubmissionBody allows empty oemInstalledParts when no kit', async () => {
    const prev = process.env.FALCON_USE_CATALOG_FALLBACK_PARTS;
    process.env.FALCON_USE_CATALOG_FALLBACK_PARTS = 'false';
    try {
      const out = await finalizeFalconSubmissionBody(
        { fieldFixCode: 'SC11002-1', standardLabor: [], oemInstalledParts: [] },
        { planned_labour_cost: 0, planned_oem_parts_cost: 0 },
        {}
      );
      assert.deepEqual(out.oemInstalledParts, []);
    } finally {
      if (prev === undefined) delete process.env.FALCON_USE_CATALOG_FALLBACK_PARTS;
      else process.env.FALCON_USE_CATALOG_FALLBACK_PARTS = prev;
    }
  });

  it('mapOemPartsFromKitParts uses positive default unitPriceLimit', () => {
    const parts = mapOemPartsFromKitParts({
      kitParts: [
        {
          childParts: [{ partNumber: 'part567', description: 'part567', quantity: 1 }],
        },
      ],
    });
    assert.equal(parts.length, 1);
    assert.ok(parts[0].unitPriceLimit > 0);
  });

  it('applyOemUnitPriceLimits spreads planned_oem_parts_cost across lines', () => {
    const rows = [
      { partNumber: 'LDT008A01EX', unitPriceLimit: 0 },
      { partNumber: 'part567', unitPriceLimit: 0 },
    ];
    const out = applyOemUnitPriceLimits(rows, { planned_oem_parts_cost: 100 }, {});
    assert.equal(out.length, 2);
    assert.equal(out[0].unitPriceLimit, 50);
    assert.equal(out[1].unitPriceLimit, 50);
  });

  it('applyCatalogFallbackForFalcon consolidates to known catalog part', () => {
    const out = applyCatalogFallbackForFalcon([
      { partNumber: 'LDT008A01EX', partDescription: 'Kit', unitPriceLimit: 0 },
      { partNumber: 'part567', partDescription: 'Child', unitPriceLimit: 0 },
    ]);
    assert.equal(out.length, 1);
    assert.equal(out[0].partNumber, 'QC000002');
    assert.match(out[0].partDescription, /LDT008A01EX/);
    assert.ok(out[0].unitPriceLimit > 0);
  });

  it('finalizeFalconSubmissionBody adds labor when laborCost set but no labor codes', async () => {
    const prev = process.env.FALCON_USE_CATALOG_FALLBACK_PARTS;
    process.env.FALCON_USE_CATALOG_FALLBACK_PARTS = 'true';
    try {
      const out = await finalizeFalconSubmissionBody(
        {
          fieldFixCode: 'SC11002',
          standardLabor: [],
          oemInstalledParts: [
            { partNumber: 'LDT008A01EX', partDescription: 'Kit', unitPriceLimit: 1 },
          ],
        },
        { planned_labour_cost: 200, labor_hours: 10, work_summary: 'step 1', planned_oem_parts_cost: 99 },
        { laborCost: 200, laborHours: 10, kitPartNumber: 'LDT008A01EX', partsCost: 99 }
      );
      assert.equal(out.standardLabor.length, 1);
      assert.equal(out.standardLabor[0].laborCode, '01-001-01-10');
      assert.ok(out.standardLabor[0].specifiedLaborHours > 0);
      assert.equal(out.oemInstalledParts.length, 1);
      assert.equal(out.oemInstalledParts[0].partNumber, 'QC000002');
      assert.ok(out.oemInstalledParts[0].unitPriceLimit > 0);
    } finally {
      if (prev === undefined) delete process.env.FALCON_USE_CATALOG_FALLBACK_PARTS;
      else process.env.FALCON_USE_CATALOG_FALLBACK_PARTS = prev;
    }
  });

  it('resolveSubmissionFieldFixCode prefers inline preview code over stored aggregate', () => {
    const ff = { falcon_field_fix_code: 'SC11002', wsc_code: 'SC11002, SC14003' };
    assert.equal(resolveSubmissionFieldFixCode(ff, { field_fix_code: 'SC14003-1' }), 'SC14003-1');
  });

  it('resolveSubmissionFieldFixCode re-sync looks up falcon_submission_results by WSC and order', () => {
    const ff = {
      falcon_submission_results: [
        { field_fix_code: 'SC11002-1', wsc_code: 'SC11002', order_number: 1 },
        { field_fix_code: 'SC14003-1', wsc_code: 'SC14003', order_number: 1 },
      ],
    };
    assert.equal(
      resolveSubmissionFieldFixCode(ff, { _previewWscCode: 'SC14003', _previewOrderNumber: 1 }),
      'SC14003-1'
    );
  });

  it('resolveFalconStatus maps portal workflow statuses to Active', () => {
    assert.equal(
      resolveFalconStatus({ status: 'pending_fa_staff' }, { status: 'pending_fa_staff' }),
      'Active'
    );
    assert.equal(resolveFalconStatus({ status: 'released' }), 'Active');
    assert.equal(resolveFalconStatus({ status: 'draft' }), 'Draft');
    assert.equal(resolveFalconStatus({}, { status: 'Active' }), 'Active');
  });

  it('collectChassisNumbers preserves internal spacing and dedupes', () => {
    const nums = collectChassisNumbers({
      vins: [{ vin: 'fk71r  0700550' }],
      inline: {
        vinByProcedure: { 1: ['FK71R  0700551'] },
        vinDetailByProcedure: {
          2: [{ vin: 'FK71R  0702321' }, { vin: 'FK71R  0700550' }],
        },
      },
    });
    assert.equal(nums.length, 3);
    assert.ok(nums.includes('FK71R  0700550'));
    assert.ok(nums.includes('FK71R  0700551'));
    assert.ok(nums.includes('FK71R  0702321'));
  });

  it('buildVinAssociationRequest matches UAT2 API #2 request shape', () => {
    const sample = FALCON_VIN_ASSOCIATION_REQUEST_SAMPLE;
    const body = buildVinAssociationRequest(
      sample.fieldFixCode,
      sample.chassisSelection.chassisNumbers,
      sample.chassisSelection.action
    );
    assert.deepEqual(body, sample);
  });

  it('FALCON_VIN_ASSOCIATION_RESPONSE_SAMPLE documents expected API #2 response', () => {
    const r = FALCON_VIN_ASSOCIATION_RESPONSE_SAMPLE.vinAssociationResult;
    assert.equal(r.fieldFixCode, 'A0001958');
    assert.equal(r.totalSuccess, 3);
    assert.equal(r.totalFailed, 0);
    assert.equal(r.totalSubmitted, 3);
    assert.deepEqual(r.failedVins, []);
    assert.equal(r.successVins.length, 3);
  });
});
