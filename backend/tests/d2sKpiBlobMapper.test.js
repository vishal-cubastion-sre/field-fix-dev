import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import XLSX from 'xlsx';
import {
  D2S_BLOB_SOURCE,
  parseChangedOnDate,
  parseKpiXlsxBuffer,
} from '../services/d2s/D2sKpiBlobMapper.js';

describe('D2sKpiBlobMapper', () => {
  it('parseChangedOnDate handles M/D/YYYY', () => {
    assert.equal(parseChangedOnDate('5/22/2026'), '2026-05-22');
  });

  it('parseKpiXlsxBuffer maps Excel headers to allocation rows', () => {
    const sheet = [
      [
        'Customer',
        'Name',
        'Material',
        'Possible Order Qty',
        'Orders Created Qty',
        'Allocated Quantity',
        'Total Shipment Qty',
        'Recall Quantity',
        'Dealer Stock Quantit',
        'Changed On',
        'Changed by',
      ],
      [
        'A0000843',
        'ZAYANI MOTORS W.L.L.',
        'LT154B01',
        '',
        '',
        '',
        '',
        '',
        '1',
        '5/22/2026',
        'JOBADMIN',
      ],
      ['A0000845', 'QATAR AUTOMOBILES COMPANY', 'LT154B02', '2', '1', '0', '0', '0', '3', '5/22/2026', 'JOBADMIN'],
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheet), 'Sheet1');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    const { rows } = parseKpiXlsxBuffer(buffer);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].source, D2S_BLOB_SOURCE);
    assert.equal(rows[0].sold_to_code, 'A0000843');
    assert.equal(rows[0].customer_name, 'ZAYANI MOTORS W.L.L.');
    assert.equal(rows[0].kit_part_number, 'LT154B01');
    assert.equal(rows[0].possible_order_qty, 0);
    assert.equal(rows[0].dealer_stock_qty, 1);
    assert.equal(rows[0].changed_on, '2026-05-22');
    assert.equal(rows[0].changed_by, 'JOBADMIN');
    assert.equal(rows[1].possible_order_qty, 2);
    assert.equal(rows[1].orders_created_qty, 1);
  });
});
