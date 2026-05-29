import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';

/**
 * Optional dev fallback: append tagged paragraphs when templates have no {{placeholders}} yet.
 * **Off by default** so production uses the real Word file as authored.
 * Set `FIELD_FIX_DOCX_APPEND_PLACEHOLDERS=true` to enable.
 * @param {string} documentXml
 * @returns {string}
 */
function ensurePlaceholderBlock(documentXml) {
  if (documentXml.includes('{{work_steps_formatted}}')) {
    return documentXml;
  }
  const block = `
<w:p><w:r><w:t xml:space="preserve">CFT: </w:t></w:r><w:r><w:t>{{cft_number}}</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Campaign: </w:t></w:r><w:r><w:t>{{campaign_title}}</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Type: </w:t></w:r><w:r><w:t>{{campaign_type}}</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Model: </w:t></w:r><w:r><w:t>{{model}}</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Affected units (VIN count): </w:t></w:r><w:r><w:t>{{vin_count}}</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">WSC: </w:t></w:r><w:r><w:t>{{wsc_code}}</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Accounting order: </w:t></w:r><w:r><w:t>{{mftbc_accounting_order}}</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">QM code: </w:t></w:r><w:r><w:t>{{qm_code}}</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Labor hours (total): </w:t></w:r><w:r><w:t>{{labor_hours}}</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">QM release: </w:t></w:r><w:r><w:t>{{qm_release_date}}</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Target end: </w:t></w:r><w:r><w:t>{{target_end_date}}</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Work summary: </w:t></w:r><w:r><w:t>{{work_summary}}</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Failure / work description: </w:t></w:r><w:r><w:t>{{work_description}}</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Warranty ref: </w:t></w:r><w:r><w:t>{{warranty_reference}}</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Version: </w:t></w:r><w:r><w:t>{{version}}</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Work steps:</w:t></w:r></w:p>
<w:p><w:r><w:t>{{work_steps_formatted}}</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Revision history:</w:t></w:r></w:p>
<w:p><w:r><w:t>{{revision_history_formatted}}</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Parts:</w:t></w:r></w:p>
<w:p><w:r><w:t>{{parts_formatted}}</w:t></w:r></w:p>
`;
  return documentXml.replace('</w:body>', `${block}</w:body>`);
}

/**
 * @param {Buffer} templateBuffer
 * @param {Record<string, unknown>} data — from buildFieldFixDocumentContext
 * @returns {Buffer}
 */
export function renderDocxTemplate(templateBuffer, data) {
  const zip = new PizZip(templateBuffer);
  const docPath = 'word/document.xml';
  const file = zip.file(docPath);
  if (!file) {
    throw new Error('Invalid DOCX: missing word/document.xml');
  }
  let xml = file.asText();
  if (String(process.env.FIELD_FIX_DOCX_APPEND_PLACEHOLDERS || '').toLowerCase() === 'true') {
    xml = ensurePlaceholderBlock(xml);
  }
  zip.file(docPath, xml);

  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: '{{', end: '}}' },
    nullGetter() {
      return '';
    },
  });
  doc.render(data);
  const out = doc.getZip().generate({ type: 'nodebuffer' });
  return Buffer.from(out);
}
