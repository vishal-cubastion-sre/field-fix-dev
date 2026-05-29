/*
 * oracleCsv.js — streaming CSV reader for Oracle export CSVs.
 *
 * The FFP 1.0 dumps are RFC-4180-compatible double-quoted CSVs but with
 * a handful of nuisances that we account for here:
 *
 *   - First line is always the header in quoted form.
 *   - Strings may contain embedded commas, newlines, and `""` escapes.
 *   - Empty cells appear as `,,` (no quotes) and must become `null` in
 *     the yielded row object.
 *   - The very large CSVs (SM_VIN_LIST 115 MB, SM_FALCON_DATA 494 MB)
 *     MUST NOT be buffered. We rely on csv-parse in its readable-stream
 *     mode + Node's `for await` to keep memory bounded.
 *
 * Usage:
 *
 *   for await (const { row, rowIndex } of streamCsv(filePath)) {
 *     // row is { COLUMN_A: 'value' | null, ... }
 *   }
 *
 * Also exports `countCsvRows(filePath)` so phases can report a stable
 * `total` to the progress bar before they start consuming data.
 */

import fs from 'fs';
import { parse } from 'csv-parse';

const DEFAULT_CSV_OPTIONS = {
  bom: true,
  columns: true,
  // The dumps are double-quoted with escape="" but no relax_quotes:true
  // is needed because every cell is consistently quoted or empty.
  relax_quotes: true,
  relax_column_count: true,
  skip_empty_lines: true,
  trim: false,
  // Treat empty cells as null instead of empty string.
  cast: (value, ctx) => {
    if (ctx.quoting === false && value === '') return null;
    return value;
  },
};

export async function* streamCsv(filePath, options = {}) {
  const opts = { ...DEFAULT_CSV_OPTIONS, ...options };
  const stream = fs.createReadStream(filePath).pipe(parse(opts));
  let rowIndex = 0;
  for await (const row of stream) {
    yield { row, rowIndex };
    rowIndex += 1;
  }
}

/**
 * Stream the file in batches of `batchSize` rows; yields arrays of
 * `{ row, rowIndex }` instead of one row at a time so callers can do
 * efficient batched UPSERTs without re-implementing the queue.
 */
export async function* streamCsvBatches(filePath, batchSize = 1000, options = {}) {
  let batch = [];
  for await (const item of streamCsv(filePath, options)) {
    batch.push(item);
    if (batch.length >= batchSize) {
      yield batch;
      batch = [];
    }
  }
  if (batch.length > 0) yield batch;
}

/**
 * Counts data rows (header excluded) in a CSV. We use a separate
 * lightweight parse pass that ignores the column values entirely so
 * counting a 494 MB file stays I/O bound, not allocation bound.
 */
export async function countCsvRows(filePath) {
  return new Promise((resolve, reject) => {
    let count = 0;
    fs.createReadStream(filePath)
      .pipe(
        parse({
          bom: true,
          columns: false,
          relax_quotes: true,
          relax_column_count: true,
          skip_empty_lines: true,
        })
      )
      .on('readable', function readable() {
        let rec;
        while ((rec = this.read()) !== null) {
          count += 1;
        }
      })
      .on('end', () => {
        // First row is the header.
        resolve(Math.max(0, count - 1));
      })
      .on('error', (err) => reject(err));
  });
}

/**
 * Reads an entire (small) CSV into an array of row objects. Use ONLY
 * for the master-data CSVs that we know are tiny (~5-300 rows).
 */
export async function readSmallCsv(filePath, options = {}) {
  const rows = [];
  for await (const { row } of streamCsv(filePath, options)) {
    rows.push(row);
  }
  return rows;
}

export default {
  streamCsv,
  streamCsvBatches,
  countCsvRows,
  readSmallCsv,
};
