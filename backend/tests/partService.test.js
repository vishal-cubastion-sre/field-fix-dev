import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDescriptionLookupMap,
  enrichPartsRows,
} from '../services/PartService.js';

describe('PartService description lookup', () => {
  it('resolves kit description from materialDescriptionId only', () => {
    const matById = new Map([
      [5, { description_en: 'Engine gasket kit', description_ja: 'ガスケット' }],
    ]);
    const map = buildDescriptionLookupMap(
      {
        parts_json: [
          {
            kitPartNumber: 'KIT-001',
            materialDescriptionId: 5,
          },
        ],
      },
      matById,
    );
    assert.equal(map.get('KIT-001')?.en, 'Engine gasket kit');
    assert.equal(map.get('KIT-001')?.ja, 'ガスケット');
  });

  it('indexes flat parts_json rows by partNumber', () => {
    const map = buildDescriptionLookupMap(
      {
        parts_json: [{ partNumber: 'PART-A', descriptionEN: 'Flat part A' }],
      },
      new Map(),
    );
    assert.equal(map.get('PART-A')?.en, 'Flat part A');
  });

  it('maps master kit_part_number to CFT-level material description', () => {
    const matById = new Map([
      [1, { description_en: 'CFT kit desc', description_ja: 'CFT JA' }],
    ]);
    const map = buildDescriptionLookupMap(
      {
        kit_part_number: 'MASTER-KIT',
        material_description_id: 1,
        parts_json: [],
      },
      matById,
    );
    assert.equal(map.get('MASTER-KIT')?.en, 'CFT kit desc');
  });

  it('enrichPartsRows only fills empty description fields', () => {
    const lookup = new Map([['PN1', { en: 'From master', ja: 'JA' }]]);
    const out = enrichPartsRows(
      [
        { part_number: 'PN1', description: null, description_jap: null },
        { part_number: 'PN1', description: 'Keep me', description_jap: null },
      ],
      lookup,
    );
    assert.equal(out[0].description, 'From master');
    assert.equal(out[0].description_jap, 'JA');
    assert.equal(out[1].description, 'Keep me');
    assert.equal(out[1].description_jap, 'JA');
  });
});
