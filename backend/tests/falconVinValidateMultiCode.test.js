import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFalconCodeTargets,
  combineAcrossCodes,
  filterChassisForWscTarget,
} from '../services/FalconApiService.js';

describe('buildFalconCodeTargets', () => {
  it('prefers falcon_submission_results wsc_code and order_number', () => {
    const targets = buildFalconCodeTargets(['SC11002-1', 'SC14003-1'], {
      falcon_submission_results: [
        { field_fix_code: 'SC11002-1', wsc_code: 'SC11002', order_number: 1 },
        { field_fix_code: 'SC14003-1', wsc_code: 'SC14003', order_number: 2 },
      ],
    });
    assert.deepEqual(targets, [
      { fieldFixCode: 'SC11002-1', wscCode: 'SC11002', orderNumber: 1 },
      { fieldFixCode: 'SC14003-1', wscCode: 'SC14003', orderNumber: 2 },
    ]);
  });

  it('parses wsc and order from field fix code when submission results missing', () => {
    const targets = buildFalconCodeTargets(['SC12006-1']);
    assert.deepEqual(targets, [
      { fieldFixCode: 'SC12006-1', wscCode: 'SC12006', orderNumber: 1 },
    ]);
  });
});

describe('filterChassisForWscTarget', () => {
  const dbVins = [
    { vin: 'FK71R  0700550', resolved_wsc_code: 'SC11002', step_number: 1 },
    { vin: 'FK71R  0700551', resolved_wsc_code: 'SC14003', step_number: 1 },
    { vin: 'FK71R  0702321', resolved_wsc_code: 'SC11002', step_number: 2 },
  ];

  it('returns only VINs matching WSC and procedure step', () => {
    const scoped = filterChassisForWscTarget(
      dbVins,
      ['FK71R  0700550', 'FK71R  0700551', 'FK71R  0702321'],
      { wscCode: 'SC11002', orderNumber: 1 }
    );
    assert.deepEqual(scoped, ['FK71R  0700550']);
  });

  it('returns empty when no VINs match the WSC row', () => {
    const scoped = filterChassisForWscTarget(
      dbVins,
      ['FK71R  0700551'],
      { wscCode: 'SC11002', orderNumber: 1 }
    );
    assert.deepEqual(scoped, []);
  });
});

describe('combineAcrossCodes', () => {
  it('unions successes and excludes failed VINs that succeeded on another code', () => {
    const combined = combineAcrossCodes(
      [
        {
          fieldFixCode: 'SC11002-1',
          successVins: ['FK71R  0700550', 'FK71R  0700551'],
          failedVins: ['FK71R  0702321'],
        },
        {
          fieldFixCode: 'SC14003-1',
          successVins: ['FK71R  0702321'],
          failedVins: ['FK71R  0700550'],
        },
      ],
      ['FK71R  0700550', 'FK71R  0700551', 'FK71R  0702321']
    );

    assert.equal(combined.totalSubmitted, 3);
    assert.equal(combined.totalSuccess, 3);
    assert.equal(combined.totalFailed, 0);
    assert.deepEqual(combined.failedVins, []);
  });

  it('keeps unique failed VINs that never succeeded on any code', () => {
    const combined = combineAcrossCodes(
      [
        {
          fieldFixCode: 'SC11002-1',
          successVins: ['FK71R  0700550'],
          failedVins: [{ chassisNumber: 'FK71R  0700551' }],
        },
        {
          fieldFixCode: 'SC14003-1',
          successVins: [],
          failedVins: [{ chassisNumber: 'FK71R  0700551' }],
        },
      ],
      ['FK71R  0700550', 'FK71R  0700551']
    );

    assert.equal(combined.totalSuccess, 1);
    assert.equal(combined.totalFailed, 1);
    assert.equal(combined.failedVins.length, 1);
    assert.equal(
      String(combined.failedVins[0]?.chassisNumber || combined.failedVins[0]).trim().toUpperCase(),
      'FK71R  0700551'
    );
  });

  it('dedupes repeated successes across codes', () => {
    const combined = combineAcrossCodes([
      {
        fieldFixCode: 'SC11002-1',
        successVins: ['FK71R  0700550'],
        failedVins: [],
      },
      {
        fieldFixCode: 'SC14003-1',
        successVins: ['fk71r  0700550'],
        failedVins: [],
      },
    ]);

    assert.equal(combined.totalSuccess, 1);
    assert.deepEqual(combined.failedVins, []);
  });

  it('uses submittedVins length for totalSubmitted when provided', () => {
    const combined = combineAcrossCodes(
      [
        {
          fieldFixCode: 'SC11002-1',
          successVins: ['FK71R  0700550'],
          failedVins: [],
        },
      ],
      ['FK71R  0700550', 'FK71R  0700551', 'FK71R  0702321']
    );

    assert.equal(combined.totalSubmitted, 3);
  });
});
