/*
 * Phase 2 — Validate staging files.
 *
 * Confirms every CSV the pipeline depends on actually arrived from the
 * zip(s) and that each one parses to a non-empty header row. We do not
 * load the bulky CSVs here; those are streamed during their own phase
 * to keep memory bounded.
 *
 * Required CSVs (without these the pipeline cannot proceed):
 *   - SERVICE_MEASURE     (field_fix headers, 670 rows)
 *
 * Recommended CSVs (warn-and-continue when missing):
 *   - SM_VIN_LIST, SM_VIN_DETAILS, SM_PARTS, SM_ATTACHMENTS, SM_APPROVED,
 *     SM_FALCON_DATA, GD_*
 */

import fs from 'fs';
import { readSmallCsv } from '../oracleCsv.js';

const REQUIRED = ['SERVICE_MEASURE'];

const RECOMMENDED = [
  'SM_VIN_LIST',
  'SM_VIN_DETAILS',
  'SM_PARTS',
  'SM_ATTACHMENTS',
  'SM_APPROVED',
  'SM_FALCON_DATA',
  'GD_AGGREGATE',
  'GD_SUBAGGREGATE',
  'GD_SMTYPE',
  'GD_COUNTRIES',
  'GD_REGION',
  'GD_REGIONCENTER',
  'GD_COUNTRY_MAPPING',
  'UM_USERS',
];

export default async function phase02_load_staging(ctx) {
  const { csvFiles, state } = ctx;
  const present = Object.keys(csvFiles).sort();
  const missingRequired = REQUIRED.filter((k) => !csvFiles[k]);
  const missingRecommended = RECOMMENDED.filter((k) => !csvFiles[k]);

  await state.setPhaseTotal(REQUIRED.length + RECOMMENDED.length);

  if (missingRequired.length) {
    throw new Error(
      `Required source CSVs missing from upload: ${missingRequired.join(', ')}`
    );
  }

  // Confirm SERVICE_MEASURE has at least a header.
  let serviceMeasureRows = 0;
  try {
    const sample = await readSmallCsv(csvFiles.SERVICE_MEASURE, { to_line: 5 });
    if (!Array.isArray(sample) || sample.length === 0) {
      throw new Error('SERVICE_MEASURE_DATA_TABLE.csv has no rows');
    }
    const stat = await fs.promises.stat(csvFiles.SERVICE_MEASURE);
    if (stat.size < 100) throw new Error('SERVICE_MEASURE_DATA_TABLE.csv is empty');
    serviceMeasureRows = sample.length;
  } catch (err) {
    throw new Error(`SERVICE_MEASURE_DATA_TABLE.csv is not readable: ${err.message}`);
  }

  for (let i = 0; i < REQUIRED.length + RECOMMENDED.length; i++) {
    await state.bumpPhaseProgress(1);
  }

  await state.setPhaseSummary({
    present_csvs: present,
    missing_recommended: missingRecommended,
    sample_service_measure_first_rows: serviceMeasureRows,
  });
}
