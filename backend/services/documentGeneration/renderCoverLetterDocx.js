/**
 * Builds a DOCX cover letter for a Field Fix from the rendered document context.
 *
 * Why this exists:
 * The legacy approach loaded a real-world Word file (e.g. `C00985 SC Notification eCanter
 * Flasher bulb_KTB.docx`) and ran docxtemplater on it — but that file has no `{{placeholders}}`,
 * so the user data never got merged and downloads showed the unrelated eCanter content.
 * This renderer replaces that pipeline by emitting a fresh, valid DOCX whose layout mirrors
 * the in-app preview in `DocumentPreview.tsx#renderCoverLetter`.
 *
 * @param {Record<string, unknown>} ctx — output of {@link buildFieldFixDocumentContext}
 * @returns {Buffer} DOCX file bytes
 */

import PizZip from 'pizzip';

const SECTION_FILL_NONE = 'auto';

/** XML escape for text node values and attribute values. */
function xml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Wraps a string in a single-run paragraph with the given options. */
function para(text, opts = {}) {
  const {
    bold = false,
    underline = false,
    align = 'left',           // 'left' | 'center' | 'right'
    sizeHalfPt = 22,           // 22 = 11pt (preview uses 11px ~= 11pt)
    fontFamily = 'Calibri',
    color = null,
    spacingAfter = 60,         // 60 = 3pt; small gap between paragraphs in cells
    keepNext = false,
  } = opts;
  const rPr =
    `<w:rPr>` +
    `<w:rFonts w:ascii="${xml(fontFamily)}" w:hAnsi="${xml(fontFamily)}" w:cs="${xml(fontFamily)}"/>` +
    (bold ? `<w:b/><w:bCs/>` : '') +
    (underline ? `<w:u w:val="single"/>` : '') +
    `<w:sz w:val="${sizeHalfPt}"/>` +
    `<w:szCs w:val="${sizeHalfPt}"/>` +
    (color ? `<w:color w:val="${xml(color)}"/>` : '') +
    `</w:rPr>`;
  const pPr =
    `<w:pPr>` +
    (align === 'center'
      ? `<w:jc w:val="center"/>`
      : align === 'right'
        ? `<w:jc w:val="right"/>`
        : '') +
    `<w:spacing w:after="${spacingAfter}"/>` +
    (keepNext ? `<w:keepNext/>` : '') +
    rPr.replace('<w:rPr>', '<w:rPr>') /* paragraph rPr too */ +
    `</w:pPr>`;
  // Split on \n so newlines render as soft line breaks within the same paragraph
  const lines = String(text == null ? '' : text).split(/\r?\n/);
  const runs = lines
    .map((line, i) => {
      const tail = i < lines.length - 1 ? '<w:br/>' : '';
      return `<w:r>${rPr}<w:t xml:space="preserve">${xml(line)}</w:t>${tail}</w:r>`;
    })
    .join('');
  return `<w:p>${pPr}${runs || `<w:r>${rPr}</w:r>`}</w:p>`;
}

/**
 * Multi-run paragraph (allows mixing styles within one line, e.g. underlined "Total: 100 units"
 * followed by a separately-underlined "(2 countries)").
 * @param {Array<{ text:string, bold?:boolean, underline?:boolean, color?:string }>} runs
 */
function paraRich(runs, opts = {}) {
  const {
    align = 'left',
    sizeHalfPt = 22,
    fontFamily = 'Calibri',
    spacingAfter = 60,
  } = opts;
  const pPr =
    `<w:pPr>` +
    (align === 'center'
      ? `<w:jc w:val="center"/>`
      : align === 'right'
        ? `<w:jc w:val="right"/>`
        : '') +
    `<w:spacing w:after="${spacingAfter}"/>` +
    `</w:pPr>`;
  const xmlRuns = runs
    .map((r) => {
      const rPr =
        `<w:rPr>` +
        `<w:rFonts w:ascii="${xml(fontFamily)}" w:hAnsi="${xml(fontFamily)}" w:cs="${xml(fontFamily)}"/>` +
        (r.bold ? `<w:b/><w:bCs/>` : '') +
        (r.underline ? `<w:u w:val="single"/>` : '') +
        `<w:sz w:val="${sizeHalfPt}"/>` +
        `<w:szCs w:val="${sizeHalfPt}"/>` +
        (r.color ? `<w:color w:val="${xml(r.color)}"/>` : '') +
        `</w:rPr>`;
      return `<w:r>${rPr}<w:t xml:space="preserve">${xml(r.text || '')}</w:t></w:r>`;
    })
    .join('');
  return `<w:p>${pPr}${xmlRuns}</w:p>`;
}

/** Standard 4-sided black single-line border block for a cell or table. */
function borders(sz = 4) {
  const side = `<w:${''}TYPE w:val="single" w:sz="${sz}" w:space="0" w:color="000000"/>`;
  return (
    `<w:tcBorders>` +
    side.replace('TYPE', 'top') +
    side.replace('TYPE', 'left') +
    side.replace('TYPE', 'bottom') +
    side.replace('TYPE', 'right') +
    `</w:tcBorders>`
  );
}

/** Table-level borders (insideH/V too so nested rows draw lines). */
function tableBorders(sz = 4) {
  const side = `<w:TYPE w:val="single" w:sz="${sz}" w:space="0" w:color="000000"/>`;
  return (
    `<w:tblBorders>` +
    ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
      .map((s) => side.replace('TYPE', s))
      .join('') +
    `</w:tblBorders>`
  );
}

/**
 * Cell builder.
 * @param {object} args
 * @param {number} args.widthDxa — cell width in DXA (1/20 pt). Sum of widths in a row must
 *   equal the table grid width; for merged cells use the merged width.
 * @param {string} args.body — pre-rendered XML for paragraph(s) / nested tables inside the cell.
 * @param {number} [args.gridSpan=1] — colspan equivalent.
 * @param {'restart'|'continue'|null} [args.vMerge=null] — vertical merge (rowspan).
 * @param {'btLr'|'tbRl'|null} [args.textDirection=null] — vertical text direction.
 * @param {'top'|'center'|'bottom'} [args.vAlign='top']
 * @param {string} [args.shadingFill] — hex bg color (e.g. 'F2F2F2').
 */
function cell(args) {
  const {
    widthDxa,
    body,
    gridSpan = 1,
    vMerge = null,
    textDirection = null,
    vAlign = 'top',
    shadingFill = null,
  } = args;
  const tcPr =
    `<w:tcPr>` +
    `<w:tcW w:w="${widthDxa}" w:type="dxa"/>` +
    (gridSpan > 1 ? `<w:gridSpan w:val="${gridSpan}"/>` : '') +
    (vMerge === 'restart'
      ? `<w:vMerge w:val="restart"/>`
      : vMerge === 'continue'
        ? `<w:vMerge/>`
        : '') +
    borders(4) +
    (shadingFill
      ? `<w:shd w:val="clear" w:color="auto" w:fill="${xml(shadingFill)}"/>`
      : '') +
    (textDirection ? `<w:textDirection w:val="${textDirection}"/>` : '') +
    `<w:vAlign w:val="${vAlign}"/>` +
    `</w:tcPr>`;
  // Word requires at least one block-level child (paragraph or table) inside <w:tc>.
  const inner = body && body.trim() ? body : para('');
  return `<w:tc>${tcPr}${inner}</w:tc>`;
}

/** Row from an ordered list of cell XML strings. */
function row(cellsXml, { heightDxa } = {}) {
  const trPr = heightDxa
    ? `<w:trPr><w:trHeight w:val="${heightDxa}" w:hRule="atLeast"/></w:trPr>`
    : '';
  return `<w:tr>${trPr}${cellsXml.join('')}</w:tr>`;
}

/** Top-level table with explicit grid widths (DXA each). */
function table(gridWidthsDxa, rowsXml, { layoutFixed = true } = {}) {
  const grid = gridWidthsDxa
    .map((w) => `<w:gridCol w:w="${w}"/>`)
    .join('');
  const totalW = gridWidthsDxa.reduce((a, b) => a + b, 0);
  const tblPr =
    `<w:tblPr>` +
    `<w:tblW w:w="${totalW}" w:type="dxa"/>` +
    `<w:jc w:val="center"/>` +
    (layoutFixed ? `<w:tblLayout w:type="fixed"/>` : '') +
    tableBorders(4) +
    `</w:tblPr>`;
  return (
    `<w:tbl>` +
    tblPr +
    `<w:tblGrid>${grid}</w:tblGrid>` +
    rowsXml.join('') +
    `</w:tbl>`
  );
}

/** Vertical bottom-up text used for "Warranty claim", "Necessary Parts", "Treatment of old parts" labels. */
function verticalLabel(text, widthDxa) {
  return cell({
    widthDxa,
    body: para(text, { bold: true, sizeHalfPt: 18, align: 'center' }),
    textDirection: 'btLr',
    vAlign: 'center',
  });
}

/* ──────────────────────────────────────────────────────────────────────────────
 * Document body
 * ────────────────────────────────────────────────────────────────────────────── */

function buildDocumentXml(ctx) {
  // 5-col grid total = 10800 DXA (≈7.5"). Proportions match the preview:
  // 10% / 22% / 22% / 22% / 24% → 1080 / 2376 / 2376 / 2376 / 2592.
  const W1 = 1080;
  const W2 = 2376;
  const W3 = 2376;
  const W4 = 2376;
  const W5 = 2592;
  const ALL = [W1, W2, W3, W4, W5];

  const safe = (v, fallback = '') => {
    const s = String(v == null ? '' : v).trim();
    return s || fallback;
  };

  const cftNo = safe(ctx.cft_no || ctx.cft_number);
  const cftTeam = safe(ctx.cft_team);
  const title = safe(ctx.title);
  const model = safe(ctx.model, '—');
  const vinCount = Number(ctx.vin_count) || 0;
  const isRegionScoped = Boolean(ctx.region_scoped);
  const regionBlocks = Array.isArray(ctx.region_blocks) ? ctx.region_blocks : [];
  const regionScopedCountries = [];
  if (isRegionScoped) {
    const seen = new Set();
    for (const block of regionBlocks) {
      const label = safe(block?.countries_label || block?.region_name);
      if (!label) continue;
      for (const part of label.split(',').map((s) => s.trim()).filter(Boolean)) {
        const key = part.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        regionScopedCountries.push(part);
      }
    }
  }
  const countries = isRegionScoped && regionScopedCountries.length > 0
    ? regionScopedCountries
    : (Array.isArray(ctx.cover_letter_countries) ? ctx.cover_letter_countries : []);
  const countryLabel = countries.length > 0
    ? `(${countries.join(', ')})`
    : '(x countries)';
  const failureDesc = safe(
    ctx.failure_description || ctx.work_description || ctx.work_summary,
    '—',
  );
  const workDesc = safe(ctx.description_of_work || ctx.work_summary || failureDesc, failureDesc);
  const effectiveLine = safe(
    ctx.cover_letter_effective_line,
    'From the start/end of [Month, year] to the end of [Month, year]',
  );
  const heading = safe(ctx.cover_letter_heading, 'Notification - Service Campaign');
  const procedures = Array.isArray(ctx.cover_letter_procedures) ? ctx.cover_letter_procedures : [];
  const partsLines = Array.isArray(ctx.parts_lines) ? ctx.parts_lines : [];
  const distributorWarrantyNo = safe(ctx.mftbc_accounting_order, '—');
  const allowableLaborTime = ctx.labor_hours == null || ctx.labor_hours === ''
    ? '—'
    : String(ctx.labor_hours);

  /* Top: heading line (centered, underlined, bold) + subline. */
  const topHeader = [
    para('To: Senior Manager, Customer Services - FUSO Technical Field Service and Warranty', {
      bold: true,
      underline: true,
      align: 'center',
      sizeHalfPt: 24,
    }),
    para(heading, { bold: true, align: 'center', sizeHalfPt: 22 }),
    para('Please make necessary arrangements for the modification work as follows.', {
      align: 'center',
      sizeHalfPt: 22,
      spacingAfter: 200,
    }),
  ].join('');

  /* Row 1: CFT No. (cols 1–2) | CFT Team (cols 3–5) */
  const row1 = row([
    cell({
      widthDxa: W1 + W2,
      gridSpan: 2,
      body: para('CFT No.', { bold: true }) + para(cftNo || '\u00a0'),
    }),
    cell({
      widthDxa: W3 + W4 + W5,
      gridSpan: 3,
      body: para('CFT Team', { bold: true }) + para(cftTeam || '\u00a0'),
    }),
  ]);

  /* Row 2: Title (cols 1–5) */
  const row2 = row([
    cell({
      widthDxa: ALL.reduce((a, b) => a + b, 0),
      gridSpan: 5,
      body: para('Title', { bold: true }) + para(title || '\u00a0'),
    }),
  ]);

  /* Row 3: Model | Number of Affected Vehicles | Total: X units (countries) [See attachment 1] */
  const row3 = row([
    cell({
      widthDxa: W1,
      body: para('Model', { bold: true }) + para(model),
    }),
    cell({
      widthDxa: W2,
      body: para('Number of Affected Vehicles', { bold: true }),
    }),
    cell({
      widthDxa: W3 + W4 + W5,
      gridSpan: 3,
      body: paraRich(
        [
          { text: `Total: ${vinCount} units `, underline: true, color: 'C00000' },
          { text: countryLabel + ' ', underline: true, color: '0070C0' },
          { text: '[See attachment 1]', bold: false },
        ],
        {},
      ),
    }),
  ]);

  /* Row 4: Description of failure (cols 1–5) */
  const row4 = row([
    cell({
      widthDxa: ALL.reduce((a, b) => a + b, 0),
      gridSpan: 5,
      body: para('Description of failure', { bold: true }) + para(failureDesc),
    }),
  ]);

  /* Row 5: Effective timing (col 1) | effective line (cols 2-3) | Description of work (cols 4-5) */
  const row5 = row([
    cell({ widthDxa: W1, body: para('Effective timing', { bold: true }) }),
    cell({
      widthDxa: W2 + W3,
      gridSpan: 2,
      body: para(effectiveLine),
    }),
    cell({
      widthDxa: W4 + W5,
      gridSpan: 2,
      body: para('Description of work', { bold: true }) + para(workDesc),
    }),
  ]);

  /* Rows 6-7: Warranty claim (vertical, rowSpan=2 in col 1) */
  /* Row 6 — header row of the warranty-claim sub-table: Work Description | MFTBC Internal Order |
              Allowable Labor Time | Distributor warranty order No. */
  const warrantyHeaderCells = [
    verticalLabel('Warranty claim', W1),
    cell({
      widthDxa: W2,
      body: para('Work Description', { bold: true, align: 'center' }),
      vMerge: null,
      vAlign: 'center',
      shadingFill: 'F2F2F2',
    }),
    cell({
      widthDxa: W3,
      body: para('MFTBC Internal Order', { bold: true, align: 'center' }),
      vAlign: 'center',
      shadingFill: 'F2F2F2',
    }),
    cell({
      widthDxa: W4,
      body: para('Allowable Labor Time [Hour/unit]', { bold: true, align: 'center' }),
      vAlign: 'center',
      shadingFill: 'F2F2F2',
    }),
    cell({
      widthDxa: W5,
      body: para('Distributor warranty order No.', { bold: true, align: 'center' }),
      vAlign: 'center',
      shadingFill: 'F2F2F2',
    }),
  ];
  // Override the first cell so it carries vMerge="restart"
  warrantyHeaderCells[0] = cell({
    widthDxa: W1,
    body: para('Warranty claim', { bold: true, sizeHalfPt: 18, align: 'center' }),
    textDirection: 'btLr',
    vAlign: 'center',
    vMerge: 'restart',
  });

  const row6 = row(warrantyHeaderCells);

  /* Row 7 — warranty data: one row per work step. Falls back to a single "[See attachment 2]" row
            when no procedures exist. */
  let warrantyRows;
  if (procedures.length > 0) {
    warrantyRows = procedures
      .map((p) =>
        row([
          cell({ widthDxa: W1, vMerge: 'continue', body: '' }),
          cell({
            widthDxa: W2,
            body: para(safe(p.description_text, '—')),
          }),
          cell({
            widthDxa: W3,
            body: para(safe(p.mftbc_internal_order, '—'), { align: 'center' }),
            vAlign: 'center',
          }),
          cell({
            widthDxa: W4,
            body: para(
              p.labor_hours == null || p.labor_hours === '' ? '—' : String(p.labor_hours),
              { align: 'center' },
            ),
            vAlign: 'center',
          }),
          cell({
            widthDxa: W5,
            body: para(distributorWarrantyNo, { align: 'center' }),
            vAlign: 'center',
          }),
        ]),
      )
      .join('');
  } else {
    warrantyRows = row([
      cell({ widthDxa: W1, vMerge: 'continue', body: '' }),
      cell({
        widthDxa: W2,
        body: para('—', { align: 'center' }),
        vAlign: 'center',
      }),
      cell({
        widthDxa: W3,
        body: para('—', { align: 'center' }),
        vAlign: 'center',
      }),
      cell({
        widthDxa: W4,
        body: para(allowableLaborTime, { align: 'center' }),
        vAlign: 'center',
      }),
      cell({
        widthDxa: W5,
        body: para(distributorWarrantyNo, { align: 'center' }),
        vAlign: 'center',
      }),
    ]);
  }

  /* Row 8: Work procedure | [See attachment 3] */
  const row8 = row([
    cell({
      widthDxa: W1 + W2,
      gridSpan: 2,
      body: para('Work procedure', { bold: true }),
    }),
    cell({
      widthDxa: W3 + W4 + W5,
      gridSpan: 3,
      body: para('[See attachment 3]', { align: 'center' }),
      vAlign: 'center',
    }),
  ]);

  /* Row 9: Necessary Parts (vertical, rowSpan=2, col 1) | nested 8-col parts table (cols 2–5) */
  // Inner table widths must sum to the outer cell width (W2 + W3 + W4 + W5 = 9720).
  const PINNER = [540, 1500, 1700, 1300, 1300, 900, 1280, 1200];
  const partsHeaderRow = row([
    cell({ widthDxa: PINNER[0], body: para('No', { bold: true, align: 'center' }), vAlign: 'center', shadingFill: 'F2F2F2' }),
    cell({ widthDxa: PINNER[1], body: para('Parts no.', { bold: true, align: 'center' }), vAlign: 'center', shadingFill: 'F2F2F2' }),
    cell({ widthDxa: PINNER[2], body: para('Parts name', { bold: true, align: 'center' }), vAlign: 'center', shadingFill: 'F2F2F2' }),
    cell({ widthDxa: PINNER[3], body: para('Quantity/vehicle', { bold: true, align: 'center' }), vAlign: 'center', shadingFill: 'F2F2F2' }),
    cell({ widthDxa: PINNER[4], body: para('Number of units', { bold: true, align: 'center' }), vAlign: 'center', shadingFill: 'F2F2F2' }),
    cell({ widthDxa: PINNER[5], body: para('Quantity', { bold: true, align: 'center' }), vAlign: 'center', shadingFill: 'F2F2F2' }),
    cell({ widthDxa: PINNER[6], body: para('Delivery time', { bold: true, align: 'center' }), vAlign: 'center', shadingFill: 'F2F2F2' }),
    cell({ widthDxa: PINNER[7], body: para('note', { bold: true, align: 'center' }), vAlign: 'center', shadingFill: 'F2F2F2' }),
  ]);

  const partsDataRows =
    partsLines.length > 0
      ? partsLines
          .map((p, i) =>
            row([
              cell({ widthDxa: PINNER[0], body: para(String(i + 1), { align: 'center' }), vAlign: 'center' }),
              cell({ widthDxa: PINNER[1], body: para(safe(p.part_number, '—')) }),
              cell({ widthDxa: PINNER[2], body: para(safe(p.description, '—')) }),
              cell({ widthDxa: PINNER[3], body: para(p.quantity_per_vin == null ? '' : String(p.quantity_per_vin), { align: 'center' }), vAlign: 'center' }),
              cell({ widthDxa: PINNER[4], body: para(String(vinCount || 0), { align: 'center' }), vAlign: 'center' }),
              cell({
                widthDxa: PINNER[5],
                body: para(
                  p.quantity_per_vin && vinCount
                    ? String(Number(p.quantity_per_vin) * Number(vinCount))
                    : '',
                  { align: 'center' },
                ),
                vAlign: 'center',
              }),
              cell({ widthDxa: PINNER[6], body: para('') }),
              cell({ widthDxa: PINNER[7], body: para(safe(p.order_type, '')) }),
            ]),
          )
          .join('')
      : // Fallback to the same 3 placeholder rows the preview shows when parts haven't been entered.
        ['1', '2', '3']
          .map((idx) =>
            row([
              cell({ widthDxa: PINNER[0], body: para(idx, { align: 'center' }), vAlign: 'center' }),
              cell({
                widthDxa: PINNER.slice(1, 7).reduce((a, b) => a + b, 0),
                gridSpan: 6,
                body: idx === '1'
                  ? para('See attachment 3', { align: 'center' })
                  : para(''),
                vAlign: 'center',
              }),
              cell({ widthDxa: PINNER[7], body: para('') }),
            ]),
          )
          .join('');

  const partsInner =
    `<w:tbl>` +
    `<w:tblPr><w:tblW w:w="${PINNER.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${tableBorders(4)}</w:tblPr>` +
    `<w:tblGrid>${PINNER.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
    partsHeaderRow +
    partsDataRows +
    `</w:tbl>` +
    para('', { spacingAfter: 0 }); // tables in cells must be followed by a paragraph

  const row9 = row([
    cell({
      widthDxa: W1,
      body: para('Necessary Parts', { bold: true, sizeHalfPt: 18, align: 'center' }),
      textDirection: 'btLr',
      vAlign: 'center',
      vMerge: 'restart',
    }),
    cell({
      widthDxa: W2 + W3 + W4 + W5,
      gridSpan: 4,
      body: partsInner,
    }),
  ]);

  /* Row 10: (rowSpan continuation in col 1) | Supply method | (cols 3–5 empty) */
  const row10 = row([
    cell({ widthDxa: W1, vMerge: 'continue', body: '' }),
    cell({ widthDxa: W2, body: para('Supply method', { bold: true }) }),
    cell({ widthDxa: W3 + W4 + W5, gridSpan: 3, body: para('') }),
  ]);

  /* Row 11: Treatment of old parts (vertical) | 1. Disposal 2. Return 3. Other (cols 2-3) | nested QMM grid (cols 4-5) */
  const treatmentList =
    para('1. Disposal (___________)') +
    para('2. Return (___________)') +
    para('3. Other (No replacement parts)');

  // Inner 2x2 QMM signoff grid; widths sum to W4 + W5 = 4968 → 2484 / 2484
  const QMM = [2484, 2484];
  const qmmRow1 = row([
    cell({
      widthDxa: QMM[0],
      body: para('QMM L3', { bold: true, align: 'center' }),
      textDirection: 'btLr',
      vAlign: 'center',
    }),
    cell({
      widthDxa: QMM[1],
      body: para('QMM L4', { bold: true, align: 'center' }),
      textDirection: 'btLr',
      vAlign: 'center',
    }),
  ]);
  const qmmRow2 = row([
    cell({
      widthDxa: QMM[0],
      body: para('PST L4', { bold: true, align: 'center' }),
      textDirection: 'btLr',
      vAlign: 'center',
    }),
    cell({
      widthDxa: QMM[1],
      body: para('FA staff', { bold: true, align: 'center' }),
      textDirection: 'btLr',
      vAlign: 'center',
    }),
  ]);
  const qmmInner =
    `<w:tbl>` +
    `<w:tblPr><w:tblW w:w="${QMM.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${tableBorders(4)}</w:tblPr>` +
    `<w:tblGrid>${QMM.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
    qmmRow1 + qmmRow2 +
    `</w:tbl>` +
    para('', { spacingAfter: 0 });

  const row11 = row([
    cell({
      widthDxa: W1,
      body: para('Treatment of old parts', { bold: true, sizeHalfPt: 18, align: 'center' }),
      textDirection: 'btLr',
      vAlign: 'center',
    }),
    cell({
      widthDxa: W2 + W3,
      gridSpan: 2,
      body: treatmentList,
    }),
    cell({
      widthDxa: W4 + W5,
      gridSpan: 2,
      body: qmmInner,
    }),
  ]);

  const mainTable = table(ALL, [row1, row2, row3, row4, row5, row6, warrantyRows, row8, row9, row10, row11]);

  /* Footer-style sign-off boxes, right-aligned. */
  const signoff = paraRich(
    [
      { text: '\u2610  CS TA/SCF checked       ', bold: true },
      { text: '\u2610  D2S 5 items checked', bold: true },
    ],
    { align: 'right', spacingAfter: 0 },
  );

  /* Section properties (page size + margins). 12240×15840 = US Letter portrait. */
  const sectPr =
    `<w:sectPr>` +
    `<w:pgSz w:w="12240" w:h="15840"/>` +
    `<w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="360" w:footer="360" w:gutter="0"/>` +
    `<w:cols w:space="720"/>` +
    `<w:docGrid w:linePitch="360"/>` +
    `</w:sectPr>`;

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:body>` +
    topHeader +
    mainTable +
    para('', { spacingAfter: 60 }) +
    signoff +
    sectPr +
    `</w:body>` +
    `</w:document>`
  );
}

/* ──────────────────────────────────────────────────────────────────────────────
 * DOCX shell (the minimum set of OOXML parts Word requires to open the file).
 * ────────────────────────────────────────────────────────────────────────────── */

const CONTENT_TYPES_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
  `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
  `<Default Extension="xml" ContentType="application/xml"/>` +
  `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
  `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
  `</Types>`;

const ROOT_RELS_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
  `</Relationships>`;

const DOCUMENT_RELS_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
  `</Relationships>`;

const STYLES_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
  `<w:docDefaults>` +
  `<w:rPrDefault><w:rPr>` +
  `<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>` +
  `<w:sz w:val="22"/><w:szCs w:val="22"/>` +
  `</w:rPr></w:rPrDefault>` +
  `<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault>` +
  `</w:docDefaults>` +
  `<w:style w:type="paragraph" w:default="1" w:styleId="Normal">` +
  `<w:name w:val="Normal"/><w:qFormat/></w:style>` +
  `</w:styles>`;

/** Touch-up: silences `SECTION_FILL_NONE` lint by referencing it at module scope. */
void SECTION_FILL_NONE;

/**
 * Public entry point — see file header.
 * @param {Record<string, unknown>} ctx
 * @returns {Buffer}
 */
export function renderCoverLetterDocx(ctx) {
  const documentXml = buildDocumentXml(ctx || {});
  const zip = new PizZip();
  zip.file('[Content_Types].xml', CONTENT_TYPES_XML);
  zip.file('_rels/.rels', ROOT_RELS_XML);
  zip.file('word/_rels/document.xml.rels', DOCUMENT_RELS_XML);
  zip.file('word/document.xml', documentXml);
  zip.file('word/styles.xml', STYLES_XML);
  const out = zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
  return Buffer.from(out);
}
