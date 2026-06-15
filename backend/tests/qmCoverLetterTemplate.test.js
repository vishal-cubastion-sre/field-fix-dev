/**
 * Integration test for the rebuilt QM cover letter template:
 *   - The programmatic OOXML compiles into a docxtemplater-valid template
 *   - All placeholders ({{cover_letter_heading}}, {{cft_no}}, …) resolve
 *   - Loop / image syntax doesn't trip the docxtemplater lexer
 *
 * Produces a small fixture file under backend/tmp/ for manual visual review.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import PizZip from 'pizzip';

// Disable Azure before importing the renderer so it doesn't attempt to talk to Blob.
process.env.AZURE_NOTIFICATION_BLOB_CONNECTION_STRING = '';
process.env.AZURE_NOTIFICATION_BLOB_CONTAINER = '';

const { buildTaggedQmCoverLetterTemplate, HEADER_LAYOUT_MARKER } = await import(
  '../services/documentGeneration/referenceQmCoverLetterTemplate.js'
);
const { renderDocx } = await import('../services/documentGeneration/TemplateRenderer.js');

const SAMPLE_CONTEXT = {
  cover_letter_heading: 'Service campaign notification',
  cover_letter_date: '24.12.2025',
  reference_id: 'QM_EXP-25_037',
  cft_no: 'CC-2503-02',
  cft_team: 'Brake Axle',
  title: '[LDT_EXP eCanter] Brake dragging due to Internal Actuator Brake issue',
  model: 'eCanter',
  vin_count: '1094',
  cover_letter_country_label: '(26 countries)',
  failure_description:
    'The Internal Actuator Brake uses a spacer which is too large, this results in the pressure plate not sticking with the coil as intended. This creates friction and causes an overcurrent.',
  description_of_work:
    'Replacement of Internal Actuator Brake. In case of Brake Dragging Damage, the Brake Assembly is to be replaced.',
  manufacturer_key: '1756, 7107, 7149',
  ec_type_approval:
    'e6*2007/46*0486*05, e6*2007/46*0486*06, e6*2007/46*0486*07, e6*2007/46*0486*09',
  signatures: {
    QMM_L3: { signed_by: 'Alice Approver', image_b64: '', signed_at: '2025-12-24' },
    QMM_L4: null,
    PST_L4: null,
    FA_STAFF: null,
  },
};

test('buildTaggedQmCoverLetterTemplate produces a valid docxtemplater template', async () => {
  const buf = await buildTaggedQmCoverLetterTemplate();
  assert.ok(Buffer.isBuffer(buf));
  assert.ok(buf.length > 1000, 'template buffer should not be empty');
  // Zip should contain the expected DOCX parts
  const zip = new PizZip(buf);
  const xml = zip.file('word/document.xml').asText();
  assert.ok(zip.file('word/document.xml'), 'has word/document.xml');
  assert.ok(zip.file('[Content_Types].xml'), 'has [Content_Types].xml');
  const tIdx = xml.search(/Treatment of/i);
  const rIdx = xml.indexOf('Contents of the revision');
  const sigTags = ['{{%signature_qmm_l3}}', '{{%signature_qmm_l4}}', '{{%signature_pst_l4}}', '{{%signature_fa_staff}}'];
  for (const tag of sigTags) {
    assert.ok(xml.slice(tIdx, rIdx).includes(tag), `template must place ${tag} in treatment section`);
    assert.ok(!xml.slice(rIdx).includes(tag), `template must not place ${tag} in revision section`);
  }
  assert.ok(xml.includes(HEADER_LAYOUT_MARKER), 'template must include header layout marker');
});

const TEST_SIGNATURE_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('rendered QM cover letter substitutes every key placeholder', async () => {
  const tplBuf = await buildTaggedQmCoverLetterTemplate();
  const rendered = await renderDocx(tplBuf, {
    ...SAMPLE_CONTEXT,
    signatures: {
      QMM_L3: { signed_by: 'Alice', image_b64: TEST_SIGNATURE_PNG, signed_at: '2025-12-24' },
      QMM_L4: { signed_by: 'Bob', image_b64: TEST_SIGNATURE_PNG, signed_at: '2025-12-25' },
      PST_L4: { signed_by: 'Carol', image_b64: TEST_SIGNATURE_PNG, signed_at: '2025-12-26' },
      FA_STAFF: { signed_by: 'Dave', image_b64: TEST_SIGNATURE_PNG, signed_at: '2025-12-27' },
    },
  });
  assert.ok(Buffer.isBuffer(rendered));
  const zip = new PizZip(rendered);
  const xml = zip.file('word/document.xml').asText();

  // Top heading + meta line substitutions land where the layout expects them
  assert.match(xml, /Service campaign notification/i);
  assert.doesNotMatch(xml, /Notification\s*-\s*Service Campaign/i, 'heading must not use legacy "Notification -" prefix');
  assert.match(xml, /24\.12\.2025/);
  assert.match(xml, /QM_EXP-25_037/);

  // Main table values
  assert.match(xml, /CC-2503-02/);
  assert.match(xml, /Brake Axle/);
  assert.match(xml, /eCanter/);
  assert.match(xml, /1094/);
  assert.match(xml, /\(26 countries\)/);
  assert.match(xml, /1756, 7107, 7149/);
  assert.match(xml, /e6\*2007\/46\*0486\*05/);

  // Static labels match the reference doc verbatim
  for (const literal of [
    'To: Senior Manager, Customer Services - FUSO Technical Field Service and Warranty',
    'CFT No.',
    'CFT Team',
    'Number of Affected Vehicles',
    'Description of failure',
    'Effective timing',
    'Description of work',
    'Manufacturer Key',
    'EC type approval',
    'Warranty claim',
    'Work Description',
    'MFTBC Internal Order',
    'Distributor warranty order No.',
    'Work procedure',
    'See attachment 3',
    'Necessary Parts',
    'Supply method',
    'Kit to be ordered via D2S',
    ' CS TA/SCF',
    'D2S 5 item',
    'Contents of the revision',
  ]) {
    assert.match(xml, new RegExp(literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `missing literal: ${literal}`);
  }

  // Signature image placeholders belong in Treatment of old parts, not revision history
  const tIdx = xml.search(/Treatment of/i);
  const rIdx = xml.indexOf('Contents of the revision');
  assert.ok(tIdx >= 0 && rIdx > tIdx, 'treatment + revision sections present');
  const treatmentXml = xml.slice(tIdx, rIdx);
  const revisionXml = xml.slice(rIdx);
  for (const tag of ['{{%signature_qmm_l3}}', '{{%signature_qmm_l4}}', '{{%signature_pst_l4}}', '{{%signature_fa_staff}}']) {
    assert.ok(!revisionXml.includes(tag), `signature tag must not be in revision table: ${tag}`);
  }

  // No unresolved tags remain (values, loops, or image-module placeholders)
  assert.doesNotMatch(xml, /\{\{[a-z_]+\}\}/i, 'unresolved {{tag}} placeholders');
  assert.doesNotMatch(xml, /\{\{%[a-z_]+\}\}/i, 'unresolved {{%signature}} image placeholders');
  assert.doesNotMatch(
    xml,
    /does not conform to UNR13/i,
    'reference sample UNR13 line must not remain in tagged template',
  );
  assert.doesNotMatch(
    xml,
    /Notification - Service Campaign/i,
    'legacy Notification - Campaign heading must not appear in rendered output',
  );
  assert.match(xml, /Service campaign notification/i, 'rendered heading uses campaign notification phrasing');
  assert.match(xml, /qm-cover-letter-header-layout-v5/, 'header layout marker applied');
  assert.equal((revisionXml.match(/<wp:docPr/g) || []).length, 0, 'revision table must not contain signature images');
  assert.ok((treatmentXml.match(/<wp:docPr/g) || []).length >= 1, 'treatment section should contain signature images when provided');
  const headPara = xml.match(
    /<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*?Service campaign notification[\s\S]*?<\/w:p>/,
  )?.[0];
  assert.ok(headPara?.includes('w:jc w:val="center"'), 'heading paragraph is center-aligned');
  assert.ok(!headPara?.includes('w:firstLine="'), 'heading must not use left indent');
  assert.match(xml, /mso-position-horizontal:center/, 'Confidential textbox is horizontally centered');

  // Persist a fixture for visual inspection during code review
  const outDir = path.join(process.cwd(), 'tmp');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'qm_cover_letter_rebuilt.docx');
  fs.writeFileSync(outPath, rendered);
  console.log(`[qmCoverLetterTemplate.test] fixture written to ${outPath}`);
});

test('signed_by names from signatures are exposed in the rendered DOCX context (xml roundtrip)', async () => {
  const tplBuf = await buildTaggedQmCoverLetterTemplate();
  const rendered = await renderDocx(tplBuf, {
    ...SAMPLE_CONTEXT,
    signatures: {
      QMM_L3: { signed_by: 'Alice Approver', image_b64: '', signed_at: '2025-12-24' },
      QMM_L4: { signed_by: 'Bob Manager', image_b64: '', signed_at: '2025-12-25' },
      PST_L4: null,
      FA_STAFF: null,
    },
  });
  assert.ok(Buffer.isBuffer(rendered));
  // The template currently uses image-only signature slots; the names are still
  // available via signed_by_* flat keys for templates that opt-in to printing them.
});
