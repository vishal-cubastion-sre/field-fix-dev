/**
 * QM cover letter — uses the client Recall/Service Campaign notification
 * Word file (000_Recall…) as the layout source, with docxtemplater placeholders injected.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import PizZip from 'pizzip';
import { loadFieldFixTemplateBuffer } from '../fieldFixTemplateLoader.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const REFERENCE_QM_COVER_LETTER_FILE_NAMES = [
  '000_Recall Brake Dragging EU_cover letter.docx',
  '000_Recall Brake Dragging EU_cover letter (1).docx',
];

const PARA_RE = /<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/g;

/** Longest-first literal replacements inside word/document.xml (sample → placeholder). */
const XML_TAG_REPLACEMENTS = [
  [
    'Replacement of Internal Actuator Brake. In case of Brake Dragging Damage, the Brake Assembly is to be replaced.',
    '{{description_of_work}}',
  ],
  ['1756, 7107, 7149', '{{manufacturer_key}}'],
  ['CC-2503-02', '{{cft_no}}'],
  ['Break Axle', '{{cft_team}}'],
];

function findTableRowContaining(xml, needle) {
  const rowRe = /<w:tr\b[^>]*>(?:(?!<\/w:tr>)[\s\S])*?<\/w:tr>/g;
  let match;
  while ((match = rowRe.exec(xml)) !== null) {
    if (match[0].includes(needle)) return match[0];
  }
  return null;
}

/**
 * The client reference DOCX uses one wide "Treatment of old parts" row:
 * headers in cells 2/4/6/8 (QMM L3, L4, PST L4, FA staff) with empty spacer
 * cells 3/5/7/9 beneath for signature images. The revision table has its own
 * QMM header row later — never tag that block.
 */
function findTreatmentSignatureRow(xml) {
  const revisionPos = xml.indexOf('Contents of the revision');
  const rowRe = /<w:tr\b[^>]*>(?:(?!<\/w:tr>)[\s\S])*?<\/w:tr>/g;
  for (const match of xml.matchAll(rowRe)) {
    if (revisionPos >= 0 && match.index >= revisionPos) break;
    const row = match[0];
    if (!row.includes('Treatment of') || !row.includes('QMM L3')) continue;
    const cellCount = [...row.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].length;
    if (cellCount >= 10) return row;
  }
  return null;
}

/** Spacer cells directly under each QMM / PST / FA header in the treatment row. */
const TREATMENT_SIG_CELL_INDICES = [3, 5, 7, 9];

function placeholderRun(inner, preserveSpace = false, opts = {}) {
  const space = preserveSpace ? ' xml:space="preserve"' : '';
  const bold = opts.bold ? '<w:b/><w:bCs/>' : '';
  const sz = opts.size
    ? `<w:sz w:val="${opts.size}"/><w:szCs w:val="${opts.size}"/>`
    : '<w:sz w:val="22"/>';
  return `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>${bold}${sz}</w:rPr><w:t${space}>${inner}</w:t></w:r>`;
}

function replaceParagraphBody(para, tag, opts = {}) {
  return para.replace(
    /(<w:p\b[^>]*>)([\s\S]*)(<\/w:p>)/,
    `$1${placeholderRun(tag, Boolean(opts.preserveSpace), opts)}$3`,
  );
}

function replaceFirstMatchingParagraph(xml, predicate, tag, opts = {}) {
  for (const m of xml.matchAll(PARA_RE)) {
    const para = m[0];
    if (!predicate(para)) continue;
    return xml.replace(para, replaceParagraphBody(para, tag, opts));
  }
  return xml;
}

function replaceHeadingParagraph(xml) {
  return replaceFirstMatchingParagraph(
    xml,
    (p) =>
      (p.includes('Recall') || p.includes('Service')) &&
      p.includes('notification') &&
      p.length < 1200,
    '{{cover_letter_heading}}',
    { bold: true, size: 28 },
  );
}

function replaceDateParagraph(xml) {
  return replaceFirstMatchingParagraph(
    xml,
    (p) => p.includes('>24<') && p.includes('.2025') && p.length < 1200,
    '{{cover_letter_date}}',
  );
}

function replaceReferenceParagraph(xml) {
  return replaceFirstMatchingParagraph(
    xml,
    (p) => p.includes('QM_EXP') && p.length < 1200,
    '{{reference_id}}',
  );
}

function replaceTitleValueCell(xml) {
  const titleRow = findTableRowContaining(xml, 'ake dragging due to');
  if (!titleRow) return xml;

  const cells = [...titleRow.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map((m) => m[0]);
  if (cells.length < 2) return xml;

  const dataCell = cells[1];
  const taggedData = dataCell.replace(
    /(<w:p\b[^>]*>)([\s\S]*?)(<\/w:p>)/,
    `$1${placeholderRun('{{title}}', true)}$3`,
  );
  return xml.replace(titleRow, titleRow.replace(dataCell, taggedData));
}

function replaceModelInTableRow(xml) {
  const row = findTableRowContaining(xml, 'Number of Affected Vehicles');
  if (!row) return xml;
  const updated = row.replace(/(<w:t[^>]*>)eCanter(<\/w:t>)/, '$1{{model}}$2');
  return xml.replace(row, updated);
}

function replaceVinSummaryCell(xml) {
  const row = findTableRowContaining(xml, '1094');
  if (!row) return xml;

  const cells = [...row.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map((m) => m[0]);
  const vinCell = cells.find((c) => c.includes('1094') && c.includes('Total:'));
  if (!vinCell) return xml;

  const tagged = vinCell.replace(
    /(<w:p\b[^>]*>)([\s\S]*?)(<\/w:p>)/,
    `$1${placeholderRun('Total: {{vin_count}} units {{cover_letter_country_label}}   See attachment 1', true)}$3`,
  );
  return xml.replace(row, row.replace(vinCell, tagged));
}

function replaceEcTypeApprovalCell(xml) {
  const row = findTableRowContaining(xml, 'EC type approval');
  if (!row) return xml;

  const cells = [...row.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map((m) => m[0]);
  const ecCell = cells.find((c) => c.includes('0486*05'));
  if (!ecCell) return xml;

  const paras = [...ecCell.matchAll(PARA_RE)];
  const ecPara = paras.find((m) => m[0].includes('0486*05'))?.[0];
  if (!ecPara) return xml;

  const taggedCell = ecCell.replace(
    ecPara,
    replaceParagraphBody(ecPara, '{{ec_type_approval}}', { preserveSpace: true }),
  );
  return xml.replace(row, row.replace(ecCell, taggedCell));
}

function rebuildCellWithSingleParagraph(cellXml, tag, opts = {}) {
  const open = cellXml.match(/^<w:tc\b[^>]*>/)?.[0] || '<w:tc>';
  const tcPr = cellXml.match(/<w:tcPr>[\s\S]*?<\/w:tcPr>/)?.[0] || '';
  const para = `<w:p>${placeholderRun(tag, Boolean(opts.preserveSpace), opts)}</w:p>`;
  return `${open}${tcPr}${para}</w:tc>`;
}

/** Sample UNR13 line shipped in the reference DOCX — must not appear in generated letters. */
const FAILURE_DESCRIPTION_BOILERPLATE = 'does not conform to UNR13';

function findFailureDescriptionDataCell(row) {
  const cells = [...row.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map((m) => m[0]);
  return cells.find(
    (c) =>
      c.includes('Internal Actuator Brake uses') ||
      c.includes('{{failure_description}}') ||
      c.includes(FAILURE_DESCRIPTION_BOILERPLATE),
  );
}

function replaceFailureDescriptionCell(xml) {
  const row =
    findTableRowContaining(xml, 'Description of failure') ||
    findTableRowContaining(xml, 'Internal Actuator Brake uses');
  if (!row) return xml;

  const dataCell = findFailureDescriptionDataCell(row);
  if (!dataCell) return xml;

  const taggedCell = rebuildCellWithSingleParagraph(dataCell, '{{failure_description}}', {
    preserveSpace: true,
  });
  return xml.replace(row, row.replace(dataCell, taggedCell));
}

/** Marks that Confidential + heading layout matches the reference notification DOCX. */
export const HEADER_LAYOUT_MARKER = 'qm-cover-letter-header-layout-v5';

const LEGACY_HEADER_SPACER_RE =
  /<!-- qm-cover-letter-header-spacer-v1 -->[\s\S]*?<\/w:p>\s*/g;

const HEADER_CENTER_RPR =
  '<w:rPr><w:rFonts w:ascii="Arial" w:eastAsia="MS PGothic" w:hAnsi="Arial"/><w:b/><w:bCs/><w:noProof/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>';

const CONFIDENTIAL_CONTAINER_PR =
  `<w:pPr><w:spacing w:before="240"/><w:jc w:val="center"/>${HEADER_CENTER_RPR}</w:pPr>`;

const HEADING_PR =
  `<w:pPr><w:spacing w:before="240"/><w:jc w:val="center"/>${HEADER_CENTER_RPR}</w:pPr>`;

const CONFIDENTIAL_SHAPE_STYLE_RE =
  /(<v:shape[^>]*id="_x0000_s2112"[^>]*style=")([^"]*)(")/;

/**
 * Centre the Confidential textbox horizontally.
 *
 * The reference DOCX pins the box with a fixed `margin-left` (≈78.6pt) and the
 * earlier "centering" fix removed that offset while only adding the Word-only
 * `mso-position-horizontal:center`. Word honours that hint, but docx-preview
 * (the in-app preview) ignores it and falls back to the leftover `left:0`,
 * which slammed the box against the left margin (overlapping the Rev./Date
 * table). To keep BOTH renderers centred we:
 *   - strip the leftover `left:0` / `text-align:left` / old margin-left,
 *   - set an explicit `margin-left` equal to half the free text-column width
 *     (text column ≈518.8pt, box 113.25pt → (518.8-113.25)/2 ≈ 202.78pt) for
 *     docx-preview, and
 *   - keep `mso-position-horizontal:center` so Word centres relative to margin.
 */
const CONFIDENTIAL_CENTERED_MARGIN_LEFT_PT = 202.78;

function centerConfidentialTextboxShape(paraXml) {
  return paraXml.replace(CONFIDENTIAL_SHAPE_STYLE_RE, (_m, pre, style, post) => {
    let s = style
      .replace(/margin-left:[^;]+;?/g, '')
      .replace(/\bleft:0;?/g, '')
      .replace(/text-align:left;?/g, '')
      .replace(/mso-position-horizontal(?:-relative)?:[^;]+;?/g, '')
      .replace(/;{2,}/g, ';');
    if (s && !s.endsWith(';')) s += ';';
    s += `margin-left:${CONFIDENTIAL_CENTERED_MARGIN_LEFT_PT}pt;mso-position-horizontal:center;mso-position-horizontal-relative:margin;`;
    return `${pre}${s}${post}`;
  });
}

function applyParagraphPr(para, pPrXml) {
  return para.includes('<w:pPr>')
    ? para.replace(/<w:pPr>[\s\S]*?<\/w:pPr>/, pPrXml)
    : para.replace(/(<w:p\b[^>]*>)/, `$1${pPrXml}`);
}

/** Match reference DOCX: Confidential textbox paragraph + spaced heading line below. */
function normalizeConfidentialHeaderParagraph(xml) {
  const match = xml.match(
    /<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?_x0000_s2112(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/,
  );
  if (!match) return xml;
  let updated = applyParagraphPr(match[0], CONFIDENTIAL_CONTAINER_PR)
    .replace(/<w:ind\b[^>]*\/>/g, '')
    .replace(/<w:ind\b[^>]*>[\s\S]*?<\/w:ind>/g, '');
  updated = centerConfidentialTextboxShape(updated);
  return xml.replace(match[0], updated);
}

function normalizeCoverLetterHeaderLayout(xml) {
  let result = xml.replace(LEGACY_HEADER_SPACER_RE, '');
  result = normalizeConfidentialHeaderParagraph(result);

  const match = result.match(
    /<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?\{\{cover_letter_heading\}\}(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/,
  );
  if (!match) return result;

  const updatedPara = applyParagraphPr(match[0], HEADING_PR)
    .replace(/<w:ind\b[^>]*\/>/g, '')
    .replace(/<w:ind\b[^>]*>[\s\S]*?<\/w:ind>/g, '');
  result = result.replace(match[0], updatedPara);

  if (!result.includes(HEADER_LAYOUT_MARKER)) {
    result = result.replace(updatedPara, `<!-- ${HEADER_LAYOUT_MARKER} -->${updatedPara}`);
  }
  return result;
}

/** Apply header layout fixes to an already-tagged template buffer. */
export function applyQmCoverLetterLayoutFixes(buffer) {
  if (!buffer) return buffer;
  try {
    const zip = new PizZip(buffer);
    const file = zip.file('word/document.xml');
    if (!file) return buffer;
    let xml = file.asText();
    if (xml.includes(HEADER_LAYOUT_MARKER)) return buffer;
    // v3 and older markers — re-apply layout (centering fix).
    xml = normalizeCoverLetterHeaderLayout(xml);
    zip.file('word/document.xml', xml);
    return Buffer.from(zip.generate({ type: 'nodebuffer' }));
  } catch {
    return buffer;
  }
}

function normalizeFailureDescriptionCell(xml) {
  const row = findTableRowContaining(xml, 'Description of failure');
  if (!row) return xml;

  const dataCell = findFailureDescriptionDataCell(row);
  if (!dataCell) return xml;

  const paraCount = [...dataCell.matchAll(PARA_RE)].length;
  if (paraCount <= 1 && !dataCell.includes(FAILURE_DESCRIPTION_BOILERPLATE)) return xml;

  const taggedCell = rebuildCellWithSingleParagraph(dataCell, '{{failure_description}}', {
    preserveSpace: true,
  });
  return xml.replace(row, row.replace(dataCell, taggedCell));
}

const SIGNATURE_TAGS = [
  '{{%signature_qmm_l3}}',
  '{{%signature_qmm_l4}}',
  '{{%signature_pst_l4}}',
  '{{%signature_fa_staff}}',
];

function stripSignaturePlaceholders(xml) {
  return xml.replace(/\{\{%signature_[a-z_]+\}\}/gi, '');
}

/**
 * Revision table has QMM/PST/FA columns for manual sign-off — never embed images there.
 * Stale templates may still carry misplaced {{%signature_*}} tags or sample drawings.
 */
export function stripRevisionSectionSignatureArtifacts(xml) {
  const rIdx = xml.indexOf('Contents of the revision');
  if (rIdx < 0) return xml;
  let rev = xml.slice(rIdx);
  rev = rev.replace(/\{\{%signature_[a-z_]+\}\}/gi, '');
  rev = rev.replace(/<w:drawing>[\s\S]*?<\/w:drawing>/g, '');
  rev = rev.replace(/<w:pict>[\s\S]*?<\/w:pict>/g, '');
  return xml.slice(0, rIdx) + rev;
}

function injectSignaturePlaceholders(xml) {
  const treatmentRow = findTreatmentSignatureRow(xml);
  if (!treatmentRow) return xml;

  const cells = [...treatmentRow.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map((m) => m[0]);
  if (cells.length < 10) return xml;

  let taggedRow = treatmentRow;
  for (let i = 0; i < SIGNATURE_TAGS.length; i++) {
    const cell = cells[TREATMENT_SIG_CELL_INDICES[i]];
    const taggedCell = cell.replace(
      /(<w:p\b[^>]*>)([\s\S]*?)(<\/w:p>)/,
      `$1${placeholderRun(SIGNATURE_TAGS[i])}$3`,
    );
    taggedRow = taggedRow.replace(cell, taggedCell);
  }

  return xml.replace(treatmentRow, taggedRow);
}

/**
 * Inject docxtemplater placeholders into the reference QM notification DOCX.
 * @param {Buffer} buffer
 * @returns {Buffer}
 */
export function tagQmCoverLetterBuffer(buffer) {
  const zip = new PizZip(buffer);
  const docPath = 'word/document.xml';
  const file = zip.file(docPath);
  if (!file) throw new Error('Invalid QM cover letter DOCX: missing word/document.xml');

  let xml = file.asText();
  xml = replaceHeadingParagraph(xml);
  xml = replaceDateParagraph(xml);
  xml = replaceReferenceParagraph(xml);
  xml = replaceTitleValueCell(xml);
  xml = replaceModelInTableRow(xml);
  xml = replaceVinSummaryCell(xml);
  xml = replaceFailureDescriptionCell(xml);
  xml = replaceEcTypeApprovalCell(xml);
  xml = stripSignaturePlaceholders(xml);
  xml = injectSignaturePlaceholders(xml);
  xml = stripRevisionSectionSignatureArtifacts(xml);
  xml = normalizeFailureDescriptionCell(xml);
  xml = normalizeCoverLetterHeaderLayout(xml);

  const sorted = [...XML_TAG_REPLACEMENTS].sort((a, b) => b[0].length - a[0].length);
  for (const [from, to] of sorted) {
    if (from && xml.includes(from)) {
      xml = xml.split(from).join(to);
    }
  }

  zip.file(docPath, xml);
  return Buffer.from(zip.generate({ type: 'nodebuffer' }));
}

export async function loadReferenceQmCoverLetterTemplateBuffer() {
  let lastErr;
  for (const fileName of REFERENCE_QM_COVER_LETTER_FILE_NAMES) {
    try {
      return await loadFieldFixTemplateBuffer(fileName);
    } catch (e) {
      lastErr = e;
    }
  }

  const localRoot = path.join(__dirname, '..', '..', 'template_master_files', 'v1');
  const fallback = path.join(localRoot, 'qm_cover_letter_v1.docx');
  if (fs.existsSync(fallback)) {
    return fs.readFileSync(fallback);
  }

  const err = new Error(
    'QM cover letter reference template not found. Expected 000_Recall… in create_ff_documents.',
  );
  err.code = 'TEMPLATE_NOT_FOUND';
  err.cause = lastErr;
  throw err;
}

function signaturesInTreatmentSection(xml) {
  const tIdx = xml.search(/Treatment of/i);
  const rIdx = xml.indexOf('Contents of the revision');
  if (tIdx < 0 || rIdx < 0 || rIdx <= tIdx) return false;
  const section = xml.slice(tIdx, rIdx);
  return SIGNATURE_TAGS.every((tag) => section.includes(tag));
}

function signaturesInRevisionSection(xml) {
  const rIdx = xml.indexOf('Contents of the revision');
  if (rIdx < 0) return false;
  const section = xml.slice(rIdx);
  return SIGNATURE_TAGS.some((tag) => section.includes(tag));
}

function isReusableTaggedQmTemplate(buffer) {
  if (!buffer) return false;
  let xml = '';
  try {
    xml = new PizZip(buffer).file('word/document.xml')?.asText() || '';
  } catch {
    return false;
  }
  return (
    xml.includes('{{cover_letter_heading}}') &&
    xml.includes('{{cover_letter_date}}') &&
    xml.includes('{{reference_id}}') &&
    xml.includes('{{failure_description}}') &&
    !xml.includes(FAILURE_DESCRIPTION_BOILERPLATE) &&
    signaturesInTreatmentSection(xml) &&
    !signaturesInRevisionSection(xml) &&
    xml.includes('{{vin_count}}') &&
    xml.includes('{{cft_no}}') &&
    xml.includes('{{title}}') &&
    xml.includes(HEADER_LAYOUT_MARKER)
  );
}

/** Tagged template ready for docxtemplater. */
export async function buildTaggedQmCoverLetterTemplate() {
  const raw = await loadReferenceQmCoverLetterTemplateBuffer();
  if (isReusableTaggedQmTemplate(raw)) return raw;
  return tagQmCoverLetterBuffer(raw);
}

/**
 * Use the uploaded template when it already matches the tagged layout; otherwise
 * swap in a freshly tagged reference file (handles stale Azure seeds).
 */
export async function ensureTaggedQmCoverLetterTemplate(buffer) {
  let result;
  if (buffer && isReusableTaggedQmTemplate(buffer)) {
    result = buffer;
  } else if (buffer) {
    try {
      result = tagQmCoverLetterBuffer(buffer);
    } catch {
      result = await buildTaggedQmCoverLetterTemplate();
    }
  } else {
    result = await buildTaggedQmCoverLetterTemplate();
  }
  return applyQmCoverLetterLayoutFixes(result);
}
