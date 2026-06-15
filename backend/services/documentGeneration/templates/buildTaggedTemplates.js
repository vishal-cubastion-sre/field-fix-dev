/**
 * buildTaggedTemplates — emits placeholder-tagged DOCX/XLSX template Buffers
 * used to seed the `template_master` table on first migration.
 *
 * The layouts mirror the existing renderCoverLetterDocx / renderWorkOrderXlsx
 * outputs but every cell carries `{{tag}}` / `{{#loop}}{{/loop}}` markers that
 * docxtemplater + exceljs will substitute at generation time.
 *
 * Why ship these from code (and not bundle real .docx/.xlsx binaries):
 *   - Reproducible across environments (no missing files).
 *   - Admins can OVERRIDE these via the Templates admin UI once they've
 *     polished a Word/Excel version externally.
 */

import PizZip from 'pizzip';
import ExcelJS from 'exceljs';

/* ──────────────────────────────────────────────────────────────────────── *
 * DOCX primitives (compact subset of renderCoverLetterDocx)
 * ──────────────────────────────────────────────────────────────────────── */

function xml(s) {
  // We intentionally do NOT escape `{` and `}` so docxtemplater tags survive.
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function rPr({ bold, italics, underline, sizeHalfPt = 22, fontFamily = 'Calibri', color }) {
  return (
    `<w:rPr>` +
    `<w:rFonts w:ascii="${fontFamily}" w:hAnsi="${fontFamily}" w:cs="${fontFamily}"/>` +
    (bold ? `<w:b/><w:bCs/>` : '') +
    (italics ? `<w:i/><w:iCs/>` : '') +
    (underline ? `<w:u w:val="single"/>` : '') +
    `<w:sz w:val="${sizeHalfPt}"/>` +
    `<w:szCs w:val="${sizeHalfPt}"/>` +
    (color ? `<w:color w:val="${color}"/>` : '') +
    `</w:rPr>`
  );
}

function para(text, opts = {}) {
  const { align = 'left', spacingAfter = 60 } = opts;
  const pPr =
    `<w:pPr>` +
    (align === 'center' ? `<w:jc w:val="center"/>` : align === 'right' ? `<w:jc w:val="right"/>` : '') +
    `<w:spacing w:after="${spacingAfter}"/>` +
    `</w:pPr>`;
  const run = `<w:r>${rPr(opts)}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
  return `<w:p>${pPr}${run}</w:p>`;
}

function borders() {
  const side = '<w:TYPE w:val="single" w:sz="4" w:space="0" w:color="000000"/>';
  return (
    `<w:tcBorders>` +
    ['top', 'left', 'bottom', 'right'].map((s) => side.replace('TYPE', s)).join('') +
    `</w:tcBorders>`
  );
}

function tableBorders() {
  const side = '<w:TYPE w:val="single" w:sz="4" w:space="0" w:color="000000"/>';
  return (
    `<w:tblBorders>` +
    ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
      .map((s) => side.replace('TYPE', s))
      .join('') +
    `</w:tblBorders>`
  );
}

/**
 * Uniform inner padding so cell content is not jammed against the borders and
 * reads as vertically/horizontally centered (matches the client's reference doc).
 */
const CELL_MARGINS =
  `<w:tblCellMar>` +
  `<w:top w:w="60" w:type="dxa"/>` +
  `<w:left w:w="120" w:type="dxa"/>` +
  `<w:bottom w:w="60" w:type="dxa"/>` +
  `<w:right w:w="120" w:type="dxa"/>` +
  `</w:tblCellMar>`;

/** Tighter padding for the 4-up signature grid so signature images get more room. */
const SIG_CELL_MARGINS =
  `<w:tblCellMar>` +
  `<w:top w:w="40" w:type="dxa"/>` +
  `<w:left w:w="40" w:type="dxa"/>` +
  `<w:bottom w:w="40" w:type="dxa"/>` +
  `<w:right w:w="40" w:type="dxa"/>` +
  `</w:tblCellMar>`;

function cell({ widthDxa, body, gridSpan = 1, shadingFill = null, vMerge = null, vAlign = 'center' }) {
  const tcPr =
    `<w:tcPr>` +
    `<w:tcW w:w="${widthDxa}" w:type="dxa"/>` +
    (gridSpan > 1 ? `<w:gridSpan w:val="${gridSpan}"/>` : '') +
    (vMerge === 'restart' ? `<w:vMerge w:val="restart"/>` : vMerge === 'continue' ? `<w:vMerge/>` : '') +
    borders() +
    (shadingFill ? `<w:shd w:val="clear" w:color="auto" w:fill="${shadingFill}"/>` : '') +
    `<w:vAlign w:val="${vAlign}"/>` +
    `</w:tcPr>`;
  return `<w:tc>${tcPr}${body || para('')}</w:tc>`;
}

function row(cellsXml) {
  return `<w:tr>${cellsXml.join('')}</w:tr>`;
}

function table(grid, rowsXml, opts = {}) {
  const { align = 'center', indentDxa = 0 } = opts;
  const gridXml = grid.map((w) => `<w:gridCol w:w="${w}"/>`).join('');
  const totalW = grid.reduce((a, b) => a + b, 0);
  const tblPr =
    `<w:tblPr>` +
    `<w:tblW w:w="${totalW}" w:type="dxa"/>` +
    `<w:jc w:val="${align}"/>` +
    (indentDxa ? `<w:tblInd w:w="${indentDxa}" w:type="dxa"/>` : '') +
    `<w:tblLayout w:type="fixed"/>` +
    tableBorders() +
    CELL_MARGINS +
    `</w:tblPr>`;
  return `<w:tbl>${tblPr}<w:tblGrid>${gridXml}</w:tblGrid>${rowsXml.join('')}</w:tbl>`;
}

const SECT_PR =
  `<w:sectPr>` +
  `<w:pgSz w:w="12240" w:h="15840"/>` +
  `<w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="360" w:footer="360" w:gutter="0"/>` +
  `<w:cols w:space="720"/>` +
  `<w:docGrid w:linePitch="360"/>` +
  `</w:sectPr>`;

const CONTENT_TYPES =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
  `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
  `<Default Extension="xml" ContentType="application/xml"/>` +
  `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
  `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
  `</Types>`;

const ROOT_RELS =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
  `</Relationships>`;

const DOC_RELS =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
  `</Relationships>`;

const STYLES =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
  `<w:docDefaults>` +
  `<w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault>` +
  `<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault>` +
  `</w:docDefaults>` +
  `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
  `</w:styles>`;

function wrapDocument(bodyXml) {
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
    `xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ` +
    `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
    `xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" ` +
    `xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main">` +
    `<w:body>${bodyXml}${SECT_PR}</w:body>` +
    `</w:document>`
  );
}

function zipDocx(documentXml) {
  const zip = new PizZip();
  zip.file('[Content_Types].xml', CONTENT_TYPES);
  zip.file('_rels/.rels', ROOT_RELS);
  zip.file('word/_rels/document.xml.rels', DOC_RELS);
  zip.file('word/document.xml', documentXml);
  zip.file('word/styles.xml', STYLES);
  return Buffer.from(zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }));
}

/* ──────────────────────────────────────────────────────────────────────── *
 * Tagged DOCX — QM cover letter
 * ──────────────────────────────────────────────────────────────────────── */

/**
 * QM cover letter template — mirrors the reference layout from
 * `000_Recall Brake Dragging EU_cover letter.docx`:
 *
 *   ┌────────────────────────────────────────────────────────────────────┐
 *   │                                              ┌─────────┬─────────┐ │
 *   │                                              │  Rev    │  Date   │ │
 *   │                                              ├─────────┼─────────┤ │
 *   │                                              │         │         │ │
 *   │                                              └─────────┴─────────┘ │
 *   │                                                       Confidential │
 *   │                       Notification - Recall Campaign               │
 *   │                                                      {{date}}      │
 *   │                                                      {{ref}}       │
 *   │  To: Senior Manager, Customer Services - FUSO …                    │
 *   │   Please make necessary arrangements for the modification work …   │
 *   │  ┌──────────────────────────────────────────────────────────────┐  │
 *   │  │ CFT No.  │ {{cft_no}} │ CFT Team │ {{cft_team}}              │  │
 *   │  │ Title    │ {{title}}                                          │  │
 *   │  │ Model    │ {{model}}  │ Number…  │ Total: N units (M c.) …    │  │
 *   │  │ Description of failure │ {{failure_description}}              │  │
 *   │  │ Effective timing │ {{date}} │ Description of work │ {{desc}}  │  │
 *   │  │ Manufacturer Key │ {{mfg}}  │ EC type approval   │ {{ec}}     │  │
 *   │  │ Warranty claim │ Work Description │ MFTBC Internal Order │…   │  │
 *   │  │                │ See Attachment 2 │                       │   │  │
 *   │  │ Work procedure │ See Attachment 3                             │  │
 *   │  │ Necessary Parts│ <inner 8-col table — header + 3 blank rows>  │  │
 *   │  │                │ Supply method │ Kit to be ordered via D2S    │  │
 *   │  │ Treatment of   │ 1.Disposal (✔) 2.Return ( ) 3.Other ( ) │ … │  │
 *   │  │ old parts      │                                  │ <signatures>│
 *   │  └──────────────────────────────────────────────────────────────┘  │
 *   │   ☑ CS TA/SCF checked                                              │
 *   │   ☑ D2S 5 items checked                                            │
 *   │  ┌──────────────────────────────────────────────────────────────┐  │
 *   │  │ Rev │ Contents of the revision │ Date │ Signature            │  │
 *   │  │     │                          │      │ L3 │ L4 │ PST │ FA   │  │
 *   │  │ <5 empty rows for manual revision history>                   │  │
 *   │  └──────────────────────────────────────────────────────────────┘  │
 *   └────────────────────────────────────────────────────────────────────┘
 *
 * Placeholders used by docxtemplater:
 *   {{cover_letter_heading}}              "Notification - Recall Campaign" etc.
 *   {{cover_letter_date}}                 DD.MM.YYYY of the QM release/letter
 *   {{reference_id}}                      QM code number (e.g. "QM_EXP-25_037")
 *   {{cft_no}} {{cft_team}} {{title}} {{model}} {{vin_count}}
 *   {{cover_letter_country_label}}        "(N countries)"
 *   {{failure_description}} {{description_of_work}}
 *   {{manufacturer_key}} {{ec_type_approval}}
 *   Image tags via the image module (with `{{ }}` delimiters):
 *     {{%signature_qmm_l3}} {{%signature_qmm_l4}} {{%signature_pst_l4}} {{%signature_fa_staff}}
 */
export function buildQmCoverLetterTemplate() {
  // ── Top-right Rev/Date info table ─────────────────────────────────
  const TI = [900, 900];
  const topInfoTable = table(
    TI,
    [
      row([
        cell({ widthDxa: TI[0], body: para('Rev', { bold: true, align: 'center' }), shadingFill: null }),
        cell({ widthDxa: TI[1], body: para('Date', { bold: true, align: 'center' }), shadingFill: null }),
      ]),
      row([
        cell({ widthDxa: TI[0], body: para('') }),
        cell({ widthDxa: TI[1], body: para('') }),
      ]),
    ],
    { align: 'right' },
  );

  const confidentialLine = para('Confidential', {
    italics: true,
    align: 'right',
    sizeHalfPt: 22,
    spacingAfter: 80,
  });
  const heading = para('{{cover_letter_heading}}', {
    bold: true,
    align: 'center',
    sizeHalfPt: 32,
    spacingAfter: 80,
  });
  const dateLine = para('{{cover_letter_date}}', { align: 'right', spacingAfter: 20 });
  const refLine = para('{{reference_id}}', { align: 'right', spacingAfter: 200 });
  const recipientLine = para(
    'To: Senior Manager, Customer Services - FUSO Technical Field Service and Warranty',
    { bold: true, spacingAfter: 80 },
  );
  const blankLine = para('', { spacingAfter: 0 });
  const introLine = para(' Please make necessary arrangements for the modification work as follows.', {
    spacingAfter: 100,
  });

  // ── Main 5-col detail table ──────────────────────────────────────
  // Grid sums to 10800 dxa = exactly one US-Letter content width at 720dxa margins.
  const W = [1620, 2160, 2160, 2160, 2700];
  const ALL = W.reduce((a, b) => a + b, 0);

  const r1 = row([
    cell({ widthDxa: W[0], body: para('CFT No.', { bold: true }), shadingFill: null }),
    cell({ widthDxa: W[1], body: para('{{cft_no}}') }),
    cell({ widthDxa: W[2], body: para('CFT Team', { bold: true }), shadingFill: null }),
    cell({ widthDxa: W[3] + W[4], gridSpan: 2, body: para('{{cft_team}}') }),
  ]);

  const r2 = row([
    cell({ widthDxa: W[0], body: para('Title', { bold: true }), shadingFill: null }),
    cell({ widthDxa: W[1] + W[2] + W[3] + W[4], gridSpan: 4, body: para('{{title}}') }),
  ]);

  const r3 = row([
    cell({ widthDxa: W[0], body: para('Model', { bold: true }), shadingFill: null }),
    cell({ widthDxa: W[1], body: para('{{model}}') }),
    cell({ widthDxa: W[2], body: para('Number of Affected Vehicles', { bold: true }), shadingFill: null }),
    cell({
      widthDxa: W[3] + W[4],
      gridSpan: 2,
      body: para('Total: {{vin_count}} units {{cover_letter_country_label}}   See attachment 1'),
    }),
  ]);

  const r4 = row([
    cell({ widthDxa: W[0], body: para('Description of failure', { bold: true }), shadingFill: null }),
    cell({ widthDxa: W[1] + W[2] + W[3] + W[4], gridSpan: 4, body: para('{{failure_description}}') }),
  ]);

  const r5 = row([
    cell({ widthDxa: W[0], body: para('Effective timing', { bold: true }), shadingFill: null }),
    cell({ widthDxa: W[1], body: para('{{cover_letter_date}}') }),
    cell({ widthDxa: W[2], body: para('Description of work', { bold: true }), shadingFill: null }),
    cell({ widthDxa: W[3] + W[4], gridSpan: 2, body: para('{{description_of_work}}') }),
  ]);

  const r6 = row([
    cell({ widthDxa: W[0], body: para('Manufacturer Key', { bold: true }), shadingFill: null }),
    cell({ widthDxa: W[1], body: para('{{manufacturer_key}}') }),
    cell({ widthDxa: W[2], body: para('EC type approval', { bold: true }), shadingFill: null }),
    cell({ widthDxa: W[3] + W[4], gridSpan: 2, body: para('{{ec_type_approval}}') }),
  ]);

  // ── Warranty claim block (header + 3 data rows; "Warranty claim" cell spans all) ──
  const warrantyHeader = row([
    cell({
      widthDxa: W[0],
      vMerge: 'restart',
      vAlign: 'center',
      shadingFill: null,
      body: para('Warranty claim', { bold: true, align: 'center' }),
    }),
    cell({
      widthDxa: W[1],
      shadingFill: null,
      vAlign: 'center',
      body: para('Work Description', { bold: true, align: 'center' }),
    }),
    cell({
      widthDxa: W[2],
      shadingFill: null,
      vAlign: 'center',
      body: para('MFTBC Internal Order', { bold: true, align: 'center' }),
    }),
    cell({
      widthDxa: W[3],
      shadingFill: null,
      vAlign: 'center',
      body: para('Allowable Labor Time', { bold: true, align: 'center' }) +
        para('[Hour/unit]', { bold: true, align: 'center' }),
    }),
    cell({
      widthDxa: W[4],
      shadingFill: null,
      vAlign: 'center',
      body: para('Distributor warranty order No.', { bold: true, align: 'center' }),
    }),
  ]);

  // Row with "See Attachment 2" pointer + 2 blank manual-fill rows, matching the
  // reference docx. Field-fix procedures are detailed in the separate work order.
  const warrantyDataPointer = row([
    cell({ widthDxa: W[0], vMerge: 'continue', body: '' }),
    cell({ widthDxa: W[1], vAlign: 'center', body: para('See Attachment 2', { align: 'center' }) }),
    cell({ widthDxa: W[2], body: para('') }),
    cell({ widthDxa: W[3], body: para('') }),
    cell({ widthDxa: W[4], body: para('') }),
  ]);
  const warrantyDataBlank = row([
    cell({ widthDxa: W[0], vMerge: 'continue', body: '' }),
    cell({ widthDxa: W[1], body: para('') }),
    cell({ widthDxa: W[2], body: para('') }),
    cell({ widthDxa: W[3], body: para('') }),
    cell({ widthDxa: W[4], body: para('') }),
  ]);

  // ── Work procedure (single pointer row) ───────────────────────────
  const r8 = row([
    cell({ widthDxa: W[0], body: para('Work procedure', { bold: true }), shadingFill: null }),
    cell({
      widthDxa: W[1] + W[2] + W[3] + W[4],
      gridSpan: 4,
      vAlign: 'center',
      body: para('See Attachment 3', { align: 'center' }),
    }),
  ]);

  // ── Necessary Parts: inner 8-col table with header + 3 blank numbered rows ─
  const PIN = [600, 1400, 1600, 1200, 1200, 1000, 1320, 1320]; // sum = 9640
  const partsHeader = row([
    cell({ widthDxa: PIN[0], body: para('No', { bold: true, align: 'center' }), shadingFill: null }),
    cell({ widthDxa: PIN[1], body: para('Parts no.', { bold: true, align: 'center' }), shadingFill: null }),
    cell({ widthDxa: PIN[2], body: para('Parts name', { bold: true, align: 'center' }), shadingFill: null }),
    cell({ widthDxa: PIN[3], body: para('Quantity/vehicle', { bold: true, align: 'center' }), shadingFill: null }),
    cell({ widthDxa: PIN[4], body: para('Number of units', { bold: true, align: 'center' }), shadingFill: null }),
    cell({ widthDxa: PIN[5], body: para('Quantity', { bold: true, align: 'center' }), shadingFill: null }),
    cell({ widthDxa: PIN[6], body: para('Delivery time', { bold: true, align: 'center' }), shadingFill: null }),
    cell({ widthDxa: PIN[7], body: para('note', { bold: true, align: 'center' }), shadingFill: null }),
  ]);
  const partsRowBlank = (n, parts_name = '') =>
    row([
      cell({ widthDxa: PIN[0], body: para(String(n), { align: 'center' }) }),
      cell({ widthDxa: PIN[1], body: para('') }),
      cell({
        widthDxa: PIN[2],
        body: para(parts_name, parts_name ? { align: 'center' } : {}),
        vAlign: parts_name ? 'center' : 'top',
      }),
      cell({ widthDxa: PIN[3], body: para('') }),
      cell({ widthDxa: PIN[4], body: para('') }),
      cell({ widthDxa: PIN[5], body: para('') }),
      cell({ widthDxa: PIN[6], body: para('') }),
      cell({ widthDxa: PIN[7], body: para('') }),
    ]);
  const partsInnerWidth = PIN.reduce((a, b) => a + b, 0);
  const partsInner =
    `<w:tbl>` +
    `<w:tblPr><w:tblW w:w="${partsInnerWidth}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${tableBorders()}${CELL_MARGINS}</w:tblPr>` +
    `<w:tblGrid>${PIN.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
    partsHeader +
    partsRowBlank(1, 'See Attachment 3') +
    partsRowBlank(2) +
    partsRowBlank(3) +
    `</w:tbl>` +
    para('', { spacingAfter: 0 });

  const r9 = row([
    cell({
      widthDxa: W[0],
      body: para('Necessary Parts', { bold: true, align: 'center' }),
      shadingFill: null,
      vAlign: 'center',
      vMerge: 'restart',
    }),
    cell({ widthDxa: W[1] + W[2] + W[3] + W[4], gridSpan: 4, body: partsInner }),
  ]);

  const r10 = row([
    cell({ widthDxa: W[0], vMerge: 'continue', body: '' }),
    cell({ widthDxa: W[1], body: para('Supply method', { bold: true }), shadingFill: null }),
    cell({
      widthDxa: W[2] + W[3] + W[4],
      gridSpan: 3,
      body: para('Kit to be ordered via D2S'),
    }),
  ]);

  // ── Treatment of old parts + signatures (inner 4-col, 2-row sig table) ──
  const treatmentList =
    para('1.Disposal  (\u2003\u2714\u2003 )', { sizeHalfPt: 22 }) +
    para('2.Return    (\u2003 \u2003 )', { sizeHalfPt: 22 }) +
    para('3.Other     (\u2003 \u2003 )', { sizeHalfPt: 22 });

  const SIG = [1215, 1215, 1215, 1215]; // sum = 4860 = W[3]+W[4]
  const sigHeader = row([
    cell({
      widthDxa: SIG[0],
      shadingFill: null,
      vAlign: 'center',
      body: para('QMM L3', { bold: true, align: 'center' }),
    }),
    cell({
      widthDxa: SIG[1],
      shadingFill: null,
      vAlign: 'center',
      body: para('QMM L4', { bold: true, align: 'center' }),
    }),
    cell({
      widthDxa: SIG[2],
      shadingFill: null,
      vAlign: 'center',
      body: para('PST L4', { bold: true, align: 'center' }),
    }),
    cell({
      widthDxa: SIG[3],
      shadingFill: null,
      vAlign: 'center',
      body: para('FA staff', { bold: true, align: 'center' }),
    }),
  ]);
  // Image-module placeholders MUST match the renderer's delimiter config
  // (`{{ }}` → `{{%tag}}`). Empty-string values fall through to a blank cell.
  const sigDataRow = row([
    cell({ widthDxa: SIG[0], vAlign: 'center', body: para('{{%signature_qmm_l3}}', { align: 'center' }) }),
    cell({ widthDxa: SIG[1], vAlign: 'center', body: para('{{%signature_qmm_l4}}', { align: 'center' }) }),
    cell({ widthDxa: SIG[2], vAlign: 'center', body: para('{{%signature_pst_l4}}', { align: 'center' }) }),
    cell({ widthDxa: SIG[3], vAlign: 'center', body: para('{{%signature_fa_staff}}', { align: 'center' }) }),
  ]);
  const sigInnerWidth = SIG.reduce((a, b) => a + b, 0);
  const sigInner =
    `<w:tbl>` +
    `<w:tblPr><w:tblW w:w="${sigInnerWidth}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${tableBorders()}${SIG_CELL_MARGINS}</w:tblPr>` +
    `<w:tblGrid>${SIG.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
    sigHeader +
    sigDataRow +
    `</w:tbl>` +
    para('', { spacingAfter: 0 });

  const r11 = row([
    cell({
      widthDxa: W[0],
      shadingFill: null,
      vAlign: 'center',
      body: para('Treatment of', { bold: true, align: 'center' }) +
        para('old parts', { bold: true, align: 'center' }),
    }),
    cell({ widthDxa: W[1] + W[2], gridSpan: 2, vAlign: 'center', body: treatmentList }),
    cell({ widthDxa: W[3] + W[4], gridSpan: 2, body: sigInner }),
  ]);

  const mainTable = table(W, [
    r1, r2, r3, r4, r5, r6,
    warrantyHeader,
    warrantyDataPointer,
    warrantyDataBlank,
    warrantyDataBlank,
    r8,
    r9, r10,
    r11,
  ]);

  // ── Checklist (matches the attached doc's two checked items) ──────
  const checklist =
    para('\u2611 CS TA/SCF checked', { bold: true, sizeHalfPt: 22, spacingAfter: 40 }) +
    para('\u2611 D2S 5 items checked', { bold: true, sizeHalfPt: 22, spacingAfter: 200 });

  // ── Revision history table (header + sub-header + 5 empty rows) ───
  const REV = [720, 4500, 1440, 1035, 1035, 1035, 1035]; // sum = 10800
  const revHeader = row([
    cell({
      widthDxa: REV[0],
      shadingFill: null,
      vAlign: 'center',
      vMerge: 'restart',
      body: para('Rev', { bold: true, align: 'center' }),
    }),
    cell({
      widthDxa: REV[1],
      shadingFill: null,
      vAlign: 'center',
      vMerge: 'restart',
      body: para('Contents of the revision', { bold: true, align: 'center' }),
    }),
    cell({
      widthDxa: REV[2],
      shadingFill: null,
      vAlign: 'center',
      vMerge: 'restart',
      body: para('Date', { bold: true, align: 'center' }),
    }),
    cell({
      widthDxa: REV[3] + REV[4] + REV[5] + REV[6],
      gridSpan: 4,
      shadingFill: null,
      vAlign: 'center',
      body: para('Signature', { bold: true, align: 'center' }),
    }),
  ]);
  const revSubHeader = row([
    cell({ widthDxa: REV[0], vMerge: 'continue', body: '' }),
    cell({ widthDxa: REV[1], vMerge: 'continue', body: '' }),
    cell({ widthDxa: REV[2], vMerge: 'continue', body: '' }),
    cell({ widthDxa: REV[3], shadingFill: null, body: para('QMM L3', { bold: true, align: 'center' }) }),
    cell({ widthDxa: REV[4], shadingFill: null, body: para('QMM L4', { bold: true, align: 'center' }) }),
    cell({ widthDxa: REV[5], shadingFill: null, body: para('PST L4', { bold: true, align: 'center' }) }),
    cell({ widthDxa: REV[6], shadingFill: null, body: para('FA staff', { bold: true, align: 'center' }) }),
  ]);
  const revBlankRow = row([
    cell({ widthDxa: REV[0], body: para('') }),
    cell({ widthDxa: REV[1], body: para('') }),
    cell({ widthDxa: REV[2], body: para('') }),
    cell({ widthDxa: REV[3], body: para('') }),
    cell({ widthDxa: REV[4], body: para('') }),
    cell({ widthDxa: REV[5], body: para('') }),
    cell({ widthDxa: REV[6], body: para('') }),
  ]);
  const revTable = table(REV, [
    revHeader,
    revSubHeader,
    revBlankRow,
    revBlankRow,
    revBlankRow,
    revBlankRow,
    revBlankRow,
  ]);

  return zipDocx(
    wrapDocument(
      topInfoTable +
      confidentialLine +
      heading +
      dateLine +
      refLine +
      recipientLine +
      blankLine +
      introLine +
      mainTable +
      blankLine +
      checklist +
      revTable,
    ),
  );
}

/* ──────────────────────────────────────────────────────────────────────── *
 * Tagged DOCX — CS regional cover letter (extra recipient fields, region label)
 * ──────────────────────────────────────────────────────────────────────── */

/**
 * CS cover letter — adds RC Market Manager / RC Managers / CFD Number /
 * region-specific recipients above the QM-style table.
 *
 * Extra placeholders:
 *   {{rc_market_manager}} {{rc_managers}} {{cfd_number}}
 *   {{region_code}} {{region_name}} {{notification_type}}
 *   {{recipients_to}} {{recipients_cc}}
 */
export function buildCsCoverLetterTemplate() {
  const W = [1080, 2376, 2376, 2376, 2592];
  const ALL = W.reduce((a, b) => a + b, 0);

  const topBlock =
    para('Service Campaign Notification', { bold: true, align: 'center', sizeHalfPt: 28 }) +
    para('Region: {{region_name}} ({{region_code}})', { bold: true, align: 'center' }) +
    para('Notification Type: {{notification_type}}', { align: 'center', spacingAfter: 100 }) +
    para('To: {{recipients_to}}', { bold: true }) +
    para('Cc: {{recipients_cc}}', { spacingAfter: 100 }) +
    para('RC Market Manager: {{rc_market_manager}}', {}) +
    para('RC Managers: {{rc_managers}}', {}) +
    para('CFD Number: {{cfd_number}}', { spacingAfter: 200 });

  // Reuse the QM table layout; placeholders are identical
  const headerLine = para('{{cover_letter_heading}}', { bold: true, align: 'center', sizeHalfPt: 22 });

  const r1 = row([
    cell({ widthDxa: W[0] + W[1], gridSpan: 2, body: para('CFT No.', { bold: true }) + para('{{cft_no}}') }),
    cell({ widthDxa: W[2] + W[3] + W[4], gridSpan: 3, body: para('CFT Team', { bold: true }) + para('{{cft_team}}') }),
  ]);
  const r2 = row([
    cell({ widthDxa: ALL, gridSpan: 5, body: para('Title', { bold: true }) + para('{{title}}') }),
  ]);
  const r3 = row([
    cell({ widthDxa: W[0], body: para('Model', { bold: true }) + para('{{model}}') }),
    cell({ widthDxa: W[1], body: para('Number of Affected Vehicles', { bold: true }) }),
    cell({
      widthDxa: W[2] + W[3] + W[4],
      gridSpan: 3,
      body: para('Total: {{vin_count}} units {{cover_letter_country_label}}'),
    }),
  ]);
  const r4 = row([
    cell({
      widthDxa: ALL,
      gridSpan: 5,
      body: para('Description of failure', { bold: true }) + para('{{failure_description}}'),
    }),
  ]);
  const r5 = row([
    cell({ widthDxa: W[0], body: para('Effective timing', { bold: true }) }),
    cell({ widthDxa: W[1] + W[2], gridSpan: 2, body: para('{{cover_letter_effective_line}}') }),
    cell({
      widthDxa: W[3] + W[4],
      gridSpan: 2,
      body: para('Description of work', { bold: true }) + para('{{description_of_work}}'),
    }),
  ]);

  const mainTable = table(W, [r1, r2, r3, r4, r5]);

  return zipDocx(wrapDocument(topBlock + headerLine + mainTable));
}

/* ──────────────────────────────────────────────────────────────────────── *
 * Tagged XLSX — work order (QM / CS share the same shape; selection by region)
 * ──────────────────────────────────────────────────────────────────────── */

async function buildWorkOrderXlsxBase({ titleLabel }) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Work Order');

  // B4 = title placeholder (renderWorkOrderXlsx detects this layout via "Title" in B4)
  ws.getCell('B4').value = 'Title';
  ws.getCell('C4').value = '{{campaign_title}}';

  // Row 6 = countries banner (renderWorkOrderXlsx rewrites this per block)
  ws.getCell('B6').value = '{{cover_letter_country_label}}';
  ws.mergeCells('B6:K6');

  // Row 7 = column headers — the existing renderer overwrites these, but having
  // them present is important for the shape detection in TemplateRenderer.
  const headers = [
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
  headers.forEach((h, i) => {
    ws.getCell(7, 2 + i).value = h;
  });

  // A1 caption to help admins know what they're looking at
  ws.getCell('A1').value = titleLabel;

  // Reasonable column widths so the file looks sensible when opened
  for (let c = 1; c <= 12; c++) {
    ws.getColumn(c).width = 18;
  }
  ws.getColumn(2).width = 20;
  ws.getColumn(6).width = 26;

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export async function buildQmWorkOrderTemplate() {
  return buildWorkOrderXlsxBase({ titleLabel: 'QM Work Order Template (v1)' });
}

export async function buildCsWorkOrderTemplate() {
  return buildWorkOrderXlsxBase({ titleLabel: 'CS Regional Work Order Template (v1)' });
}

/* ──────────────────────────────────────────────────────────────────────── *
 * Tagged XLSX — VIN list (generic placeholder header; rows generated by code)
 * ──────────────────────────────────────────────────────────────────────── */

export async function buildVinListTemplate() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('VIN List');
  ws.getCell('A1').value = 'VIN List Template (v1)';
  const cols = ['VIN', 'Type', 'Production Date', 'Region', 'Country', 'Status', 'Labor Hours', 'Target Date'];
  cols.forEach((c, i) => {
    const cell = ws.getCell(3, 1 + i);
    cell.value = c;
    cell.font = { bold: true };
  });
  for (let c = 1; c <= cols.length; c++) {
    ws.getColumn(c).width = 18;
  }
  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export default {
  buildQmCoverLetterTemplate,
  buildCsCoverLetterTemplate,
  buildQmWorkOrderTemplate,
  buildCsWorkOrderTemplate,
  buildVinListTemplate,
};
