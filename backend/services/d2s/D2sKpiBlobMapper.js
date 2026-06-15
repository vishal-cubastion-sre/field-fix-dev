import XLSX from 'xlsx';

export const D2S_BLOB_SOURCE = 'd2s_blob';

const HEADER_ALIASES = {
  cl: ['cl', 'cl.'],
  sold_to_code: ['customer'],
  customer_name: ['name'],
  kit_part_number: ['material'],
  possible_order_qty: ['possible order qty', 'possible order quantity'],
  orders_created_qty: ['orders created qty', 'orders created quantity'],
  allocated_qty: ['allocated quantity', 'allocated qty'],
  total_shipment_qty: ['total shipment qty', 'total shipment quantity'],
  recall_qty: ['recall quantity', 'recall qty'],
  dealer_stock_qty: ['dealer stock quantit', 'dealer stock quantity', 'dealer stock qty'],
  changed_on: ['changed on', 'chngd on'],
  changed_by: ['changed by'],
};

function normHeader(h) {
  return String(h ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function buildHeaderIndex(headers) {
  const index = {};
  const normalized = headers.map(normHeader);
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    const idx = normalized.findIndex((h) => aliases.includes(h));
    if (idx >= 0) index[field] = idx;
  }
  return index;
}

function toIntOrZero(v) {
  if (v == null || v === '') return 0;
  const n = parseInt(String(v).replace(/,/g, '').trim(), 10);
  return Number.isFinite(n) ? n : 0;
}

export function parseChangedOnDate(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return v.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  if (!s) return null;
  const mdy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mdy) {
    const mm = mdy[1].padStart(2, '0');
    const dd = mdy[2].padStart(2, '0');
    return `${mdy[3]}-${mm}-${dd}`;
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return null;
}

function cellValue(row, idx) {
  if (idx == null || idx < 0) return '';
  return row[idx];
}

/**
 * Parse FFP_KPI_Data xlsx buffer into d2s_parts_allocations insert rows.
 * @param {Buffer} buffer
 * @returns {{ rows: object[], sheetName: string, totalRows: number }}
 */
export function parseKpiXlsxBuffer(buffer) {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return { rows: [], sheetName: '', totalRows: 0 };
  }

  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false });
  if (matrix.length < 2) {
    return { rows: [], sheetName, totalRows: 0 };
  }

  const headers = matrix[0].map((h) => String(h ?? ''));
  const col = buildHeaderIndex(headers);
  if (col.sold_to_code == null || col.kit_part_number == null) {
    throw new Error(
      'D2S KPI sheet missing required columns (Customer, Material). Found headers: ' +
        headers.filter(Boolean).join(', ')
    );
  }

  const rows = [];
  for (let i = 1; i < matrix.length; i++) {
    const line = matrix[i];
    if (!line || line.length === 0) continue;

    const sold_to_code = String(cellValue(line, col.sold_to_code) ?? '').trim();
    const kit_part_number = String(cellValue(line, col.kit_part_number) ?? '').trim();
    if (!sold_to_code || !kit_part_number) continue;

    const changedRaw = cellValue(line, col.changed_on);
    rows.push({
      cl: col.cl != null ? String(cellValue(line, col.cl) ?? '').trim() || null : null,
      sold_to_code,
      customer_name:
        col.customer_name != null
          ? String(cellValue(line, col.customer_name) ?? '').trim() || null
          : null,
      kit_part_number,
      possible_order_qty: toIntOrZero(cellValue(line, col.possible_order_qty)),
      orders_created_qty: toIntOrZero(cellValue(line, col.orders_created_qty)),
      allocated_qty: toIntOrZero(cellValue(line, col.allocated_qty)),
      total_shipment_qty: toIntOrZero(cellValue(line, col.total_shipment_qty)),
      recall_qty: toIntOrZero(cellValue(line, col.recall_qty)),
      dealer_stock_qty: toIntOrZero(cellValue(line, col.dealer_stock_qty)),
      changed_on: parseChangedOnDate(changedRaw),
      changed_by:
        col.changed_by != null
          ? String(cellValue(line, col.changed_by) ?? '').trim() || null
          : null,
      source: D2S_BLOB_SOURCE,
    });
  }

  return { rows, sheetName, totalRows: matrix.length - 1 };
}
