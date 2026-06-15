/**
 * Unit tests for TemplateRenderer — DOCX placeholder substitution and XLSX
 * cell-level interpolation. These tests build minimal in-memory templates and
 * verify that {{tag}} placeholders are replaced by the expected data values.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import PizZip from 'pizzip';
import ExcelJS from 'exceljs';
import { renderDocx, renderXlsx, renderTemplate } from '../services/documentGeneration/TemplateRenderer.js';

function buildMinimalDocx(bodyText) {
  // Minimal valid DOCX = a zip with [Content_Types].xml + word/document.xml + word/_rels/document.xml.rels
  const zip = new PizZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`,
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t xml:space="preserve">${bodyText}</w:t></w:r></w:p>
  </w:body>
</w:document>`,
  );
  return Buffer.from(zip.generate({ type: 'nodebuffer' }));
}

function extractDocxText(buffer) {
  const zip = new PizZip(buffer);
  const xml = zip.file('word/document.xml').asText();
  return xml.replace(/<[^>]+>/g, '').trim();
}

test('renderDocx replaces a simple {{tag}} placeholder', async () => {
  const tpl = buildMinimalDocx('Hello {{name}}, ref {{ref}}.');
  const out = await renderDocx(tpl, { name: 'Charlie', ref: 'FF-001' });
  const txt = extractDocxText(out);
  assert.match(txt, /Hello Charlie, ref FF-001\./);
});

test('renderDocx tolerates missing tags (nullGetter -> empty string)', async () => {
  const tpl = buildMinimalDocx('A={{a}} B={{b}} C={{c}}');
  const out = await renderDocx(tpl, { a: '1', c: '3' });
  const txt = extractDocxText(out);
  assert.match(txt, /A=1 B= C=3/);
});

test('renderDocx flattens signature data into top-level signed_by_* keys', async () => {
  const tpl = buildMinimalDocx('Signed by: {{signed_by_qmm_l3}}');
  const out = await renderDocx(tpl, {
    signatures: { QMM_L3: { signed_by: 'Alice Approver', image_b64: '' } },
  });
  const txt = extractDocxText(out);
  assert.match(txt, /Signed by: Alice Approver/);
});

test('renderXlsx replaces {{tag}} cell values', async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('S');
  ws.getCell('A1').value = 'Title: {{title}}';
  ws.getCell('A2').value = 'Region: {{region}}';
  ws.getCell('A3').value = 5;
  const tplBuf = Buffer.from(await wb.xlsx.writeBuffer());

  const out = await renderXlsx(tplBuf, { title: 'Field Fix 42', region: 'EU' });

  const wb2 = new ExcelJS.Workbook();
  await wb2.xlsx.load(out);
  const ws2 = wb2.worksheets[0];
  assert.equal(ws2.getCell('A1').value, 'Title: Field Fix 42');
  assert.equal(ws2.getCell('A2').value, 'Region: EU');
  assert.equal(ws2.getCell('A3').value, 5);
});

test('renderXlsx supports dotted keys for nested data', async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('S');
  ws.getCell('A1').value = 'Owner: {{owner.name}} ({{owner.email}})';
  const tplBuf = Buffer.from(await wb.xlsx.writeBuffer());
  const out = await renderXlsx(tplBuf, { owner: { name: 'Alice', email: 'a@x.io' } });

  const wb2 = new ExcelJS.Workbook();
  await wb2.xlsx.load(out);
  assert.equal(wb2.worksheets[0].getCell('A1').value, 'Owner: Alice (a@x.io)');
});

test('renderTemplate dispatches DOCX vs XLSX by engine field', async () => {
  const docx = buildMinimalDocx('hi {{x}}');
  const out = await renderTemplate({ engine: 'docx' }, docx, { x: 'world' });
  assert.match(extractDocxText(out), /hi world/);
});
