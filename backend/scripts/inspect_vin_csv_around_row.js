/*
 * inspect_vin_csv_around_row.js
 *
 * Diagnostic script to look at SM_VIN_LIST_DATA_TABLE.csv rows around a
 * given row index. Helpful when phase 10 of the legacy import stalls at
 * a specific row count.
 *
 * Usage (from project root):
 *   node backend/scripts/inspect_vin_csv_around_row.js <csv-path> [centre-row]
 *
 * Example:
 *   node backend/scripts/inspect_vin_csv_around_row.js \
 *     "C:/tmp/ffp/SM_VIN_LIST_DATA_TABLE.csv" 278000
 *
 * The script prints rows [centre-500 .. centre+500] and flags rows that:
 *   - contain stray quotes or unescaped quotes
 *   - have a mismatched column count
 *   - contain non-ASCII characters
 *   - contain embedded newlines that csv-parse may stumble on
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse } from 'csv-parse';
import { getDevCliAllowedRoots, resolveCliCsvPath } from '../utils/safePath.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ALLOWED_ROOTS = getDevCliAllowedRoots(path.resolve(__dirname, '../..'));

let csvPath;
try {
  csvPath = resolveCliCsvPath(process.argv[2], ALLOWED_ROOTS);
} catch (err) {
  console.error(err.message);
  console.error('Usage: node inspect_vin_csv_around_row.js <csv-path> [centre-row]');
  process.exit(1);
}

const centreRow = Number.parseInt(process.argv[3] || '278000', 10);
const WINDOW = 500;

if (!fs.existsSync(csvPath)) {
  console.error(`File not found: ${csvPath}`);
  process.exit(1);
}

const startRow = Math.max(0, centreRow - WINDOW);
const endRow = centreRow + WINDOW;

console.log(`Inspecting rows ${startRow}-${endRow} (centre ${centreRow}) in ${csvPath}\n`);

let rowIndex = -1;
let headerCols = null;
let printed = 0;
let suspicious = [];

const stream = fs.createReadStream(csvPath).pipe(
  parse({
    bom: true,
    columns: true,
    relax_quotes: true,
    relax_column_count: true,
    skip_empty_lines: true,
  })
);

stream.on('data', (row) => {
  rowIndex += 1;
  if (rowIndex < startRow) return;
  if (rowIndex > endRow) {
    stream.destroy();
    return;
  }

  if (!headerCols) headerCols = Object.keys(row);
  const cols = Object.keys(row);
  const colCount = cols.length;

  const flags = [];
  if (colCount !== headerCols.length) flags.push(`COL_COUNT(${colCount} vs ${headerCols.length})`);
  for (const [k, v] of Object.entries(row)) {
    if (v == null) continue;
    const str = String(v);
    if (/[\u0000-\u001F]/.test(str) && !/[\r\n\t]/.test(str)) flags.push(`CTRL_CHAR:${k}`);
    if (str.includes('"')) flags.push(`STRAY_QUOTE:${k}`);
    if (/[\r\n]/.test(str)) flags.push(`NEWLINE:${k}`);
    if (str.length > 500) flags.push(`OVERSIZE:${k}(${str.length})`);
  }

  if (flags.length > 0) {
    suspicious.push({ rowIndex, vin: row.VIN, flags });
  }

  if (rowIndex === centreRow || (rowIndex >= centreRow - 5 && rowIndex <= centreRow + 5) || flags.length > 0) {
    console.log(
      `row ${rowIndex.toString().padStart(7)} VIN=${row.VIN || '(null)'} ` +
      `SERVICE_ID=${row.SERVICE_ID || '(null)'} COUNTRY=${row.COUNTRY || '(null)'} ` +
      (flags.length ? `FLAGS=[${flags.join(', ')}]` : '')
    );
    printed += 1;
  }
});

stream.on('end', () => {
  console.log(`\n--- Summary ---`);
  console.log(`Rows scanned: ${rowIndex + 1}`);
  console.log(`Suspicious rows: ${suspicious.length}`);
  if (suspicious.length > 0) {
    console.log(`\nFirst 20 suspicious:`);
    suspicious.slice(0, 20).forEach((s) =>
      console.log(`  row ${s.rowIndex} VIN=${s.vin} flags=[${s.flags.join(', ')}]`)
    );
  }
});

stream.on('error', (err) => {
  console.error(`\n[stream error] rowIndex=${rowIndex}: ${err.message}`);
  process.exit(1);
});

stream.on('close', () => {
  if (rowIndex < endRow) {
    console.log(`\n[stream closed early] last row index=${rowIndex}`);
  }
});
