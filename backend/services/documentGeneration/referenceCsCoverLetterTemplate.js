/**
 * CS regional cover letter — uses the authored KTB Service Campaign notification
 * Word file (C00985…) as the layout source, with docxtemplater placeholders injected.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import PizZip from 'pizzip';
import { loadFieldFixTemplateBuffer } from '../fieldFixTemplateLoader.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const REFERENCE_CS_COVER_LETTER_FILE_NAMES = [
  'C00985 SC Notification eCanter Flasher bulb_KTB (1).docx',
  'C00985 SC Notification eCanter Flasher bulb_KTB 1.docx',
  'C00985 SC Notification eCanter Flasher bulb_KTB.docx',
];

/** Longest-first literal replacements inside word/document.xml (sample → placeholder). */
const XML_TAG_REPLACEMENTS = [
  [
    'Vehicles equipped with turn signals integrated into the headlights were produced using defective bulb sockets. As a result, there is a risk that the flasher bulb contacts of the turn signals will melt due to vibrations while driving, causing the turn signals at the front of the vehicle to not light up',
    '{{failure_description}}',
  ],
  ['lasher bulb terminal burnt, Turn signal lamp does not work', '{{campaign_title}}'],
  ['Flasher bulb in the headlight assembly', '{{cs_subject_part}}'],
  [
    'Regarding captioned matter, we, Mitsubishi Fuso Truck and ',
    '{{cs_opening_paragraph}}',
  ],
  ['Bus Corporation (MFTBC) decided to implement the ', ''],
  ['Model : FEAVK eCanter', 'Model : {{model}}'],
  ['Total affected units ', 'Total affected units '],
  ['(Please refer VIN list in FFP.)', '(Please refer VIN list in FFP.)'],
  ['Abhishek Abhiranjan', '{{cs_from_name}}'],
  ['JLBFEAVKERKU00003', ''],
  ['JLBFEAVKERKU00004', ''],
  ['JLBFEAVKERKU00005', ''],
  ['JLBFEAVKERKU00006', ''],
  ['JLBFEAVKERKU00007', ''],
  ['FEAVKERDSDKB', ''],
  ['2024/5/24', ''],
  ['Replacement of Socket', ''],
  ['Replacement of Headlight Assembly', ''],
  ['Other miscellaneous cost ', ''],
  ['(wiring harness replacement)', ''],
  ['Subject part(s) of this ', 'Subject part(s) of this '],
  ['campaign', 'campaign'],
  [' is ', ' is '],
];

function replaceRegionMarketBlock(xml) {
  // "in Indonesia market." is split across runs in the reference DOCX.
  return xml.replace(
    /(<w:t(?:\s[^>]*)?>in <\/w:t><\/w:r>)([\s\S]{0,800}?<w:t(?:\s[^>]*)?>)(Indonesia)(<\/w:t><\/w:r>)([\s\S]{0,400}?<w:t(?:\s[^>]*)?xml:space="preserve"> market\.<\/w:t>)/,
    '$1$2{{region_name}}$4$5',
  );
}

function tagProcedureTableRows(xml) {
  const sampleRow = findTableRowContaining(xml, 'Inspection Only');
  if (!sampleRow) return xml;

  let row = sampleRow;
  row = row.replace(
    '<w:t>Inspection Only</w:t>',
    '<w:t>{{#cover_letter_procedures}}{{description_text}}</w:t>',
  );
  row = row.replace(
    '<w:t>0.9</w:t>',
    '<w:t>{{labor_hours}}{{/cover_letter_procedures}}</w:t>',
  );

  let out = xml.replace(sampleRow, row);
  for (const label of ['Replacement of Socket', 'Replacement of Headlight Assembly']) {
    const extra = findTableRowContaining(out, label);
    if (extra) out = out.replace(extra, '');
  }
  return out;
}

function findTableRowContaining(xml, needle) {
  const rowRe = /<w:tr\b[^>]*>(?:(?!<\/w:tr>)[\s\S])*?<\/w:tr>/g;
  let match;
  while ((match = rowRe.exec(xml)) !== null) {
    if (match[0].includes(needle)) return match[0];
  }
  return null;
}

function tagVinTableFirstRow(xml) {
  const sampleRow = findTableRowContaining(xml, 'JLBFEAVKERKU00003');
  if (!sampleRow) return xml;

  let row = sampleRow;
  row = row.replace(/<w:t>1<\/w:t>/, '<w:t>{{#cs_vin_rows}}1</w:t>');
  row = row.replace('FEAVKERDSDKB', '{{vehicle_type}}');
  row = row.replace('JLBFEAVKERKU00003', '{{vin}}');
  row = row.replace('2024/5/24', '{{production_date}}');
  // Only tag the country cell in the VIN table row (last "Indonesia" in that row).
  row = row.replace(/Indonesia(?=[\s\S]*<\/w:tr>)/, '{{country}}{{/cs_vin_rows}}');

  let out = xml.replace(sampleRow, row);

  for (const vinSuffix of ['00004', '00005', '00006', '00007']) {
    const extra = findTableRowContaining(out, `JLBFEAVKERKU${vinSuffix}`);
    if (extra) out = out.replace(extra, '');
  }
  return out;
}

/** Bare paragraph carrying a single docxtemplater section tag (its own block). */
function sectionTagParagraph(tag) {
  return (
    '<w:p><w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>' +
    '<w:sz w:val="22"/></w:rPr></w:pPr><w:r><w:rPr>' +
    '<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="22"/></w:rPr>' +
    `<w:t>${tag}</w:t></w:r></w:p>`
  );
}

/**
 * Gate the whole VIN table behind `{{#show_cs_vin_list}}`. docxtemplater treats a
 * section whose open/close tags sit in paragraphs surrounding a table as a
 * multi-paragraph loop: when the flag is false the table AND both tag paragraphs
 * are removed (leaving the preceding "(Please refer VIN list in FFP.)" line
 * untouched); when true the table renders once and the tag paragraphs drop out.
 * Must run AFTER tagVinTableFirstRow so the table already carries {{#cs_vin_rows}}.
 */
function wrapVinTableInCondition(xml) {
  const marker = '{{#cs_vin_rows}}';
  const markerIdx = xml.indexOf(marker);
  if (markerIdx < 0) return xml;

  const tblOpenIdx = xml.lastIndexOf('<w:tbl>', markerIdx);
  if (tblOpenIdx < 0) return xml;
  const tblCloseRel = xml.indexOf('</w:tbl>', markerIdx);
  if (tblCloseRel < 0) return xml;
  const tblCloseEnd = tblCloseRel + '</w:tbl>'.length;

  return (
    xml.slice(0, tblOpenIdx) +
    sectionTagParagraph('{{#show_cs_vin_list}}') +
    xml.slice(tblOpenIdx, tblCloseEnd) +
    sectionTagParagraph('{{/show_cs_vin_list}}') +
    xml.slice(tblCloseEnd)
  );
}

// A run carrying a single placeholder, styled to match the surrounding Arial text.
function placeholderRun(inner, preserveSpace = false) {
  const space = preserveSpace ? ' xml:space="preserve"' : '';
  return `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="22"/></w:rPr><w:t${space}>${inner}</w:t></w:r>`;
}

// IMPORTANT: each header field (Date/To/Cc/Subject) and its sample value live inside
// table cells/paragraphs. Replacements must stay WITHIN the field's own paragraph (and
// cell) — deleting across `</w:p>`/`</w:tc>`/`</w:tr>` boundaries silently merges or
// drops cells, producing malformed XML that breaks docx-preview while mammoth (lenient)
// still renders a misaligned fallback.

function replaceDateBlock(xml) {
  // "Date:" and the fragmented sample date (Apr . 11 , 2025) share one paragraph.
  return xml.replace(
    /(<w:t[^>]*>Date:<\/w:t><\/w:r>)([\s\S]*?)(<\/w:p>)/,
    `$1${placeholderRun('{{cover_letter_date}}')}$3`,
  );
}

function replaceToBlock(xml) {
  // "To:" and all of its recipients share one paragraph.
  return xml.replace(
    /(<w:t[^>]*>To:<\/w:t><\/w:r>)([\s\S]*?)(<\/w:p>)/,
    `$1${placeholderRun('{{recipients_to}}', true)}$3`,
  );
}

function replaceCcBlock(xml) {
  // "Cc:" recipients span several paragraphs inside one cell. Keep the Cc paragraph
  // close ($3) and the cell close ($5); drop the recipient runs ($2) and the extra
  // recipient paragraphs ($4).
  return xml.replace(
    /(<w:t[^>]*>Cc:<\/w:t><\/w:r>)([\s\S]*?)(<\/w:p>)([\s\S]*?)(<\/w:tc>)/,
    `$1${placeholderRun('{{recipients_cc}}', true)}$3$5`,
  );
}

function replaceSubjectRefBlock(xml) {
  // The Sender/Ref numbers sit in the paragraph AFTER the "Subject:" paragraph, still
  // inside the header table. Replace that paragraph's content only.
  return xml.replace(
    /(<w:t[^>]*>Subject:<\/w:t><\/w:r><\/w:p>\s*<w:p\b[^>]*>)([\s\S]*?)(<\/w:p>)/,
    `$1${placeholderRun('{{cs_subject_ref}}')}$3`,
  );
}

function replaceVinCount(xml) {
  return xml.replace(
    /(Total affected units[\s\S]{0,400}?<w:t[^>]*>)(\d+)(<\/w:t>)/,
    '$1{{vin_count}}$3',
  );
}

/**
 * Inject docxtemplater placeholders into the reference CS notification DOCX.
 * @param {Buffer} buffer
 * @returns {Buffer}
 */
export function tagCsCoverLetterBuffer(buffer) {
  const zip = new PizZip(buffer);
  const docPath = 'word/document.xml';
  const file = zip.file(docPath);
  if (!file) throw new Error('Invalid CS cover letter DOCX: missing word/document.xml');

  let xml = file.asText();
  xml = replaceDateBlock(xml);
  xml = replaceToBlock(xml);
  xml = replaceCcBlock(xml);
  xml = replaceSubjectRefBlock(xml);
  xml = replaceVinCount(xml);
  xml = replaceRegionMarketBlock(xml);
  xml = tagProcedureTableRows(xml);
  xml = tagVinTableFirstRow(xml);
  xml = wrapVinTableInCondition(xml);

  const sorted = [...XML_TAG_REPLACEMENTS].sort((a, b) => b[0].length - a[0].length);
  for (const [from, to] of sorted) {
    if (from && xml.includes(from)) {
      xml = xml.split(from).join(to);
    }
  }

  zip.file(docPath, xml);
  return Buffer.from(zip.generate({ type: 'nodebuffer' }));
}

export async function loadReferenceCsCoverLetterTemplateBuffer() {
  let lastErr;
  for (const fileName of REFERENCE_CS_COVER_LETTER_FILE_NAMES) {
    try {
      return await loadFieldFixTemplateBuffer(fileName);
    } catch (e) {
      lastErr = e;
    }
  }

  const localRoot = path.join(__dirname, '..', '..', 'template_master_files', 'v1');
  const fallback = path.join(localRoot, 'cs_cover_letter_v1.docx');
  if (fs.existsSync(fallback)) {
    return fs.readFileSync(fallback);
  }

  const err = new Error(
    'CS cover letter reference template not found. Expected C00985 SC Notification… in create_ff_documents.',
  );
  err.code = 'TEMPLATE_NOT_FOUND';
  err.cause = lastErr;
  throw err;
}

/**
 * A tagged template is only reusable if it carries every placeholder AND is still
 * well-formed. Earlier tagging revisions orphaned the To/Cc/From label runs
 * (`</w:r><w:t>To:</w:t>` with no opening `<w:r>`), which parses in mammoth but
 * throws in docx-preview. Detect that corruption so stale seeds are re-tagged.
 */
function isReusableTaggedCsTemplate(buffer) {
  if (!buffer) return false;
  let xml = '';
  try {
    xml = new PizZip(buffer).file('word/document.xml')?.asText() || '';
  } catch {
    return false;
  }
  const hasPlaceholders =
    xml.includes('{{campaign_title}}') &&
    xml.includes('{{failure_description}}') &&
    xml.includes('{{#cs_vin_rows}}') &&
    xml.includes('{{#show_cs_vin_list}}') &&
    xml.includes('{{#cover_letter_procedures}}') &&
    xml.includes('{{recipients_to}}') &&
    xml.includes('{{recipients_cc}}');
  if (!hasPlaceholders) return false;
  // Orphaned label run = malformed XML produced by the old regex replacements.
  const orphaned = /<\/w:r><w:t[^>]*>(?:To:|Cc:|From)<\/w:t>/.test(xml);
  return !orphaned;
}

/** Tagged template ready for docxtemplater. */
export async function buildTaggedCsCoverLetterTemplate() {
  const raw = await loadReferenceCsCoverLetterTemplateBuffer();
  if (isReusableTaggedCsTemplate(raw)) return raw;
  return tagCsCoverLetterBuffer(raw);
}

/**
 * Use the uploaded template when it already matches the C00985 tagged layout AND is
 * well-formed; otherwise swap in a freshly tagged reference file (handles stale or
 * corrupt Azure seeds).
 */
export async function ensureTaggedCsCoverLetterTemplate(buffer) {
  if (isReusableTaggedCsTemplate(buffer)) return buffer;
  return buildTaggedCsCoverLetterTemplate();
}
