import ExcelJS from 'exceljs';

/**
 * Fills the field-fix Work Order XLSX template.
 *
 * Template ref: 002_Template_order (1).xlsx (sheet "Work Order"). Layout:
 *   B4 = "Title"
 *   Row 6 (B6:K6 merged) = "Countries" banner (we replace with country list per block)
 *   Row 7 = column headers (classification | Model | Description of failure | DOM/EXP |
 *           Work Description | Allowable Labor Time [Hour/unit] | MFTBC Internal Order |
 *           Distributor warranty order No. | Number of units | Administration)
 *   Rows 8–11 = one data block (3 procedure rows + 1 sub-row "Other miscellaneous cost / Actual time / Non OEM parts").
 *
 * QM mode repeats a block for each WSC code linked to the field fix. CS regional mode
 * repeats/uses blocks grouped by effective VIN region instead, so regional CS outputs
 * are based on release region and not WSC code.
 *
 * Backwards compatible: when ctx.wsc_blocks is empty (legacy field fixes), keeps the
 * original single-anchor fill (B2/B3/F2/F3/A10 + procedures from row 15) so older docs
 * still generate without the master_cft_data WSC list.
 *
 * @param {Buffer} templateBuffer
 * @param {Record<string, unknown>} ctx — from buildFieldFixDocumentContext
 * @returns {Promise<Buffer>}
 */
export async function renderWorkOrderXlsx(templateBuffer, ctx) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(templateBuffer);
  const ws = wb.worksheets[0];
  if (!ws) {
    throw new Error('Work order template has no worksheets');
  }

  const regionScoped = Boolean(ctx.region_scoped);
  const blocks = regionScoped && Array.isArray(ctx.region_blocks)
    ? ctx.region_blocks
    : (Array.isArray(ctx.wsc_blocks) ? ctx.wsc_blocks : []);

  if (blocks.length === 0) {
    // Legacy single-block fallback: same anchors as the previous renderer.
    ws.getCell('B2').value = ctx.campaign_title || '';
    ws.getCell('B3').value = ctx.cft_number || '';
    ws.getCell('F2').value = ctx.wsc_code || '';
    ws.getCell('F3').value = Number(ctx.labor_hours) || 0;
    ws.getCell('A10').value = ctx.work_summary || '';

    const procedures = Array.isArray(ctx.procedures) ? ctx.procedures : [];
    let row = 15;
    for (const p of procedures) {
      ws.getCell(`A${row}`).value = p.step_number;
      ws.getCell(`B${row}`).value = p.description_text || '';
      ws.getCell(`C${row}`).value = p.labor_hours;
      row += 1;
    }

    const buf = await wb.xlsx.writeBuffer();
    return Buffer.from(buf);
  }

  // ---- Multi-region path ----
  // Capture style anchors from the template before we clear/rewrite.
  const styleHeader = cloneStyle(ws.getCell('B7'));
  const styleHeaderAdmin = cloneStyle(ws.getCell('K7'));
  const styleData = cloneStyle(ws.getCell('B8'));
  const styleSub = cloneStyle(ws.getCell('F11'));
  const styleCountries = cloneStyle(ws.getCell('B6'));
  const styleTitle = cloneStyle(ws.getCell('B4'));

  // Title row stays at B4.
  ws.getCell('B4').value = String(ctx.campaign_title || ctx.title || '');
  ws.getCell('B4').style = styleTitle;

  // Clear the existing single-block area (rows 6–11) so we can rewrite cleanly.
  unmergeRangesIntersecting(ws, 6, 11);
  for (let r = 6; r <= 11; r++) {
    const row = ws.getRow(r);
    for (let c = 1; c <= 11; c++) {
      const cell = row.getCell(c);
      cell.value = null;
    }
  }

  let cursor = 6;
  for (const block of blocks) {
    cursor = writeBlock(ws, cursor, block, {
      styleHeader,
      styleHeaderAdmin,
      styleData,
      styleSub,
      styleCountries,
    });
    // 1-row gap between blocks for readability (matches the screenshot's spacing).
    cursor += 1;
  }

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

const COLUMN_HEADERS = [
  'classification',
  'Model',
  'Description of failure',
  'DOM/EXP',
  'Work Description',
  'Allowable Labor Time [Hour/unit]',
  'MFTBC Internal Order',
  'Distributor warranty order No.',
  'Number of units',
  'Administration',
];

/**
 * Writes one region table block starting at `startRow`. Returns the next free row.
 */
function writeBlock(ws, startRow, block, styles) {
  const procedures = Array.isArray(block.procedures) && block.procedures.length > 0
    ? block.procedures
    : [{ step_number: 1, description_text: '', labor_hours: 0, mftbc_internal_order: '' }];
  const procRowCount = procedures.length;

  // Layout:
  //   row R     = Countries banner (B:K merged)
  //   row R+1   = column headers
  //   rows R+2..R+1+N = procedure rows
  //   row R+2+N = sub-row (Other miscellaneous cost / Actual time / Non OEM parts)
  const bannerRow = startRow;
  const headerRow = startRow + 1;
  const firstDataRow = startRow + 2;
  const lastDataRow = firstDataRow + procRowCount - 1;
  const subRow = lastDataRow + 1;

  // ---- Countries banner ----
  const bannerCell = ws.getCell(bannerRow, 2);
  bannerCell.value = String(block.countries_label || block.region_name || '');
  bannerCell.style = styles.styleCountries;
  ws.mergeCells(bannerRow, 2, bannerRow, 11);

  // ---- Column headers ----
  for (let i = 0; i < COLUMN_HEADERS.length; i++) {
    const cell = ws.getCell(headerRow, 2 + i);
    cell.value = COLUMN_HEADERS[i];
    cell.style = i === 9 ? styles.styleHeaderAdmin : styles.styleHeader;
  }

  // ---- Data rows (one per procedure) ----
  for (let i = 0; i < procRowCount; i++) {
    const r = firstDataRow + i;
    const p = procedures[i] || {};
    // B classification, C Model, D Description of failure, E DOM/EXP -- only first row carries the value (merged below)
    setCell(ws, r, 2, i === 0 ? String(block.classification || '') : '', styles.styleData);
    setCell(ws, r, 3, i === 0 ? String(block.model || '') : '', styles.styleData);
    setCell(ws, r, 4, i === 0 ? String(block.failure_description || '') : '', styles.styleData);
    setCell(ws, r, 5, i === 0 ? String(block.dom_exp || '') : '', styles.styleData);
    // F Work Description, G Allowable Labor Time, H MFTBC Internal Order -- per-row
    setCell(ws, r, 6, String(p.description_text || ''), styles.styleData);
    setCell(ws, r, 7, p.labor_hours != null ? Number(p.labor_hours) : '', styles.styleData);
    setCell(ws, r, 8, String(p.mftbc_internal_order || ''), styles.styleData);
    // I Distributor warranty No., J Number of units, K Administration -- only first row
    setCell(ws, r, 9, i === 0 ? String(block.warranty_distributor_no || '') : '', styles.styleData);
    setCell(ws, r, 10, i === 0 ? Number(block.vin_count) || 0 : '', styles.styleData);
    setCell(ws, r, 11, i === 0 ? '2,000yen equivalent local currency' : '', styles.styleData);
  }

  // ---- Sub-row ----
  setCell(ws, subRow, 2, '', styles.styleData);
  setCell(ws, subRow, 3, '', styles.styleData);
  setCell(ws, subRow, 4, '', styles.styleData);
  setCell(ws, subRow, 5, '', styles.styleData);
  setCell(ws, subRow, 6, 'Other miscellaneous cost', styles.styleSub);
  setCell(ws, subRow, 7, 'Actual time', styles.styleSub);
  setCell(ws, subRow, 8, '', styles.styleData);
  setCell(ws, subRow, 9, 'Non OEM parts', styles.styleSub);
  setCell(ws, subRow, 10, '', styles.styleData);
  setCell(ws, subRow, 11, '', styles.styleData);

  // ---- Merges ----
  // B/C/D/E/J/K span all data rows + sub-row.
  for (const col of [2, 3, 4, 5, 10, 11]) {
    if (lastDataRow + 1 > firstDataRow) {
      ws.mergeCells(firstDataRow, col, lastDataRow + 1, col);
    }
  }
  // I (Distributor warranty) spans only the procedure rows; sub-row I = "Non OEM parts".
  if (lastDataRow > firstDataRow) {
    ws.mergeCells(firstDataRow, 9, lastDataRow, 9);
  }

  // Set a comfortable row height for procedure rows so wrap text reads cleanly.
  for (let r = firstDataRow; r <= lastDataRow; r++) {
    const row = ws.getRow(r);
    if (!row.height) row.height = 22;
  }

  return subRow + 1; // next free row
}

function setCell(ws, row, col, value, style) {
  const cell = ws.getCell(row, col);
  cell.value = value === '' ? null : value;
  cell.style = style;
}

function cloneStyle(cell) {
  // exceljs styles are plain JSON-serialisable objects; deep clone for safety.
  return JSON.parse(JSON.stringify(cell.style || {}));
}

/**
 * Removes any merge ranges that overlap [startRow, endRow] (1-indexed) so we can
 * rewrite cells freely. exceljs stores merges in `ws.model.merges` as A1 strings
 * like "B6:K6"; the public unmerge API only accepts an A1 range, so we iterate.
 */
function unmergeRangesIntersecting(ws, startRow, endRow) {
  const merges = (ws.model && Array.isArray(ws.model.merges)) ? [...ws.model.merges] : [];
  for (const m of merges) {
    const match = String(m).match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
    if (!match) continue;
    const r1 = Number(match[2]);
    const r2 = Number(match[4]);
    if (r2 >= startRow && r1 <= endRow) {
      try {
        ws.unMergeCells(m);
      } catch {
        // ignore — exceljs throws if the range is already unmerged.
      }
    }
  }
}
