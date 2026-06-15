/**
 * TemplateRenderer — strategy-based document fill.
 *
 *   .docx  -> docxtemplater + PizZip (placeholder syntax: {{tag}}, {#loop}{/loop})
 *   .xlsx  -> ExcelJS via existing renderWorkOrderXlsx logic when shape matches,
 *             or generic value-replacement for any cell containing "{{tag}}".
 *
 * Signature embedding (DOCX): when the optional `docxtemplater-image-module-free`
 * package is installed and the data contains base64 PNG strings, signature
 * placeholders rendered via the docxtemplater image syntax are replaced with
 * inline images. If the module isn't available, signature tags fall through to
 * an empty string — generation never fails because of an optional dep.
 */

import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import ExcelJS from 'exceljs';
import { renderWorkOrderXlsx } from './renderWorkOrderXlsx.js';
import { ensureStyledWorkOrderTemplate } from './referenceWorkOrderTemplate.js';
import { stripRevisionSectionSignatureArtifacts } from './referenceQmCoverLetterTemplate.js';

/* ──────────────────────────────────────────────────────────────────────────── *
 * Image module (signatures)
 * ──────────────────────────────────────────────────────────────────────────── */

let _imageModuleCache;
async function getImageModule() {
  if (_imageModuleCache !== undefined) return _imageModuleCache;
  try {
    // Use dynamic import so the optional dep doesn't blow up cold loads
    const mod = await import('docxtemplater-image-module-free');
    _imageModuleCache = mod.default || mod;
  } catch {
    _imageModuleCache = null;
  }
  return _imageModuleCache;
}

/**
 * Build a `getImage` handler for docxtemplater-image-module-free.
 * Tag values are expected to be base64 PNG strings (with or without the data URL prefix).
 * Returns null when the tag has no value -> module emits an empty cell.
 */
function makeImageHandler() {
  return {
    getImage(tagValue /*, tagName */) {
      if (!tagValue || typeof tagValue !== 'string') return null;
      const raw = tagValue.replace(/^data:image\/(png|jpe?g|gif|webp);base64,/, '');
      return Buffer.from(raw, 'base64');
    },
    getSize() {
      // The 4 signature columns are equal-width (~0.84" each). Keep the image
      // narrow enough to sit inside one column with margin so all four spread
      // evenly and centered, instead of overflowing into neighbouring cells.
      return [72, 32];
    },
  };
}

/* ──────────────────────────────────────────────────────────────────────────── *
 * DOCX renderer
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Render a DOCX template by replacing `{{placeholders}}` and `{#loops}{/loops}`.
 *
 * Image placeholders use the `docxtemplater-image-module-free` syntax:
 *   ${signature_qmm_l3}      or    {%signature_qmm_l3}
 * Both forms are converted into the same data key (`signature_qmm_l3` etc.).
 *
 * @param {Buffer} buffer - Uncompressed DOCX bytes.
 * @param {Record<string, unknown>} data
 * @returns {Promise<Buffer>}
 */
export async function renderDocx(buffer, data) {
  const zip = new PizZip(buffer);

  // Flatten signatures map into top-level keys for the image module
  const flatData = { ...data };
  const sigs = (data && typeof data.signatures === 'object' && data.signatures) || {};
  flatData.signature_qmm_l3 = sigs.QMM_L3?.image_b64 || '';
  flatData.signature_qmm_l4 = sigs.QMM_L4?.image_b64 || '';
  flatData.signature_pst_l4 = sigs.PST_L4?.image_b64 || '';
  flatData.signature_fa_staff = sigs.FA_STAFF?.image_b64 || '';
  flatData.signed_by_qmm_l3 = sigs.QMM_L3?.signed_by || '';
  flatData.signed_by_qmm_l4 = sigs.QMM_L4?.signed_by || '';
  flatData.signed_by_pst_l4 = sigs.PST_L4?.signed_by || '';
  flatData.signed_by_fa_staff = sigs.FA_STAFF?.signed_by || '';
  flatData.signed_at_qmm_l3 = sigs.QMM_L3?.signed_at || '';
  flatData.signed_at_qmm_l4 = sigs.QMM_L4?.signed_at || '';
  flatData.signed_at_pst_l4 = sigs.PST_L4?.signed_at || '';
  flatData.signed_at_fa_staff = sigs.FA_STAFF?.signed_at || '';

  const ImageModule = await getImageModule();
  const modules = [];
  if (ImageModule) {
    try {
      modules.push(new ImageModule(makeImageHandler()));
    } catch {
      // ignore — fall through without images
    }
  }

  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    modules,
    // Tolerate templates that don't include every tag (e.g. ec_type_approval
    // is only on QM templates). Missing tags resolve to empty strings rather than throw.
    nullGetter: () => '',
    // Use {{ }} / {{# #}} delimiters so our templates can carry literal `{tag}`
    // strings in body copy without conflicting with docxtemplater syntax.
    delimiters: { start: '{{', end: '}}' },
  });

  doc.render(flatData);

  // docxtemplater-image-module-free injects wp:/r: drawing markup but does not
  // add the required namespace declarations on <w:document>. Word refuses to open
  // the file without them (LibreOffice is lenient). Patch the root element when
  // signature drawings are present.
  const outZip = doc.getZip();
  const docXmlFile = outZip.files['word/document.xml'];
  if (docXmlFile) {
    let docXml = docXmlFile.asText();
    const originalXml = docXml;
    const needsDrawingNs =
      (docXml.includes('wp:') || docXml.includes('r:embed')) &&
      !docXml.includes('xmlns:wp=');
    if (needsDrawingNs) {
      docXml = docXml.replace(
        /<w:document\b([^>]*)>/,
        '<w:document$1 xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main">',
      );
    }
    // QM cover letter: signatures belong only under "Treatment of old parts", not revision history.
    if (docXml.includes('Treatment of') && docXml.includes('Contents of the revision')) {
      docXml = stripRevisionSectionSignatureArtifacts(docXml);
    }
    if (docXml !== originalXml) {
      outZip.file('word/document.xml', docXml);
    }
  }

  // CS cover letter: the C00985 layout carries a baked-in sample signature as the
  // sole body image (a floating "Picture 15" -> word/media/imageN). Swap its bytes
  // with the approver's uploaded signature so the exact anchored position/size is
  // preserved. When no signature is available, blank it so the sample handwriting
  // never leaks into generated output.
  if (data && data.__cs_cover_letter) {
    try {
      swapBodySignatureImage(outZip, data.__cs_signature_b64 || '');
    } catch {
      // Never fail document generation because of signature embedding.
    }
  }

  const out = outZip.generate({
    type: 'nodebuffer',
    compression: 'DEFLATE',
  });
  return Buffer.from(out);
}

/* ──────────────────────────────────────────────────────────────────────────── *
 * CS cover-letter signature swap
 * ──────────────────────────────────────────────────────────────────────────── */

// 1x1 transparent PNG — used to blank the sample signature when none is uploaded.
const TRANSPARENT_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function detectImageExt(buf) {
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length >= 3 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'gif';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return 'png';
}

function ensureContentTypeDefault(zip, ext) {
  const ctPath = '[Content_Types].xml';
  const f = zip.file(ctPath);
  if (!f) return;
  let ct = f.asText();
  if (new RegExp(`<Default[^>]*Extension="${ext}"`, 'i').test(ct)) return;
  const mime =
    ext === 'jpeg' ? 'image/jpeg' : ext === 'gif' ? 'image/gif' : ext === 'webp' ? 'image/webp' : 'image/png';
  ct = ct.replace(/(<Types\b[^>]*>)/, `$1<Default Extension="${ext}" ContentType="${mime}"/>`);
  zip.file(ctPath, ct);
}

/**
 * Replace the single body image referenced from word/_rels/document.xml.rels (the
 * CS cover-letter signature) with the supplied base64 image. Headers/footers (logos)
 * are referenced from their own rels parts and are left untouched.
 */
function swapBodySignatureImage(zip, b64) {
  const relsPath = 'word/_rels/document.xml.rels';
  const relsFile = zip.file(relsPath);
  if (!relsFile) return;
  let rels = relsFile.asText();
  const relRe = /<Relationship\b[^>]*Target="(media\/[^"]+\.(?:png|jpe?g|gif|webp))"[^>]*\/>/i;
  const m = rels.match(relRe);
  if (!m) return;

  const target = m[1]; // e.g. media/image1.png
  const hasSig = Boolean(b64 && String(b64).trim());
  const raw = (hasSig ? String(b64) : TRANSPARENT_PNG_B64).replace(/^data:image\/[^;]+;base64,/, '');
  const bytes = Buffer.from(raw, 'base64');
  if (bytes.length === 0) return;

  const ext = hasSig ? detectImageExt(bytes) : 'png';
  const curExt = (target.match(/\.([a-z0-9]+)$/i) || [, 'png'])[1].toLowerCase();
  const sameFormat = ext === curExt || (ext === 'jpeg' && curExt === 'jpg');

  if (sameFormat) {
    zip.file(`word/${target}`, bytes);
    return;
  }

  const newTarget = `media/cs_signature.${ext}`;
  zip.file(`word/${newTarget}`, bytes);
  rels = rels.replace(m[0], m[0].replace(target, newTarget));
  zip.file(relsPath, rels);
  ensureContentTypeDefault(zip, ext);
}

/* ──────────────────────────────────────────────────────────────────────────── *
 * XLSX renderer
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Render an XLSX template. If the template is the legacy "Work Order" shape
 * (B4 title + row 7 headers), defer to the battle-tested renderWorkOrderXlsx.
 * Otherwise apply a generic {{tag}} cell-value replacement.
 *
 * @param {Buffer} buffer
 * @param {Record<string, unknown>} data
 * @returns {Promise<Buffer>}
 */
export async function renderXlsx(buffer, data) {
  let workOrderBuffer = buffer;
  const isWorkOrderShape = await detectWorkOrderShape(buffer);
  if (isWorkOrderShape) {
    workOrderBuffer = await ensureStyledWorkOrderTemplate(buffer);
    return renderWorkOrderXlsx(workOrderBuffer, data);
  }

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  for (const ws of wb.worksheets) {
    ws.eachRow({ includeEmpty: false }, (row) => {
      row.eachCell({ includeEmpty: false }, (cell) => {
        if (typeof cell.value === 'string' && cell.value.includes('{{')) {
          cell.value = interpolate(cell.value, data);
        } else if (
          cell.value &&
          typeof cell.value === 'object' &&
          typeof cell.value.richText === 'object'
        ) {
          // exceljs rich text: only safe to flatten when the whole string contains a single tag
          const flat = cell.value.richText.map((r) => r.text).join('');
          if (flat.includes('{{')) {
            cell.value = interpolate(flat, data);
          }
        }
      });
    });
  }
  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}

async function detectWorkOrderShape(buffer) {
  try {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const ws = wb.worksheets[0];
    if (!ws) return false;
    const titleCell = ws.getCell('B4');
    const header = ws.getCell('B7');
    // Cheap fingerprint: B4 labelled "Title" OR header row contains "classification"
    const t = String(titleCell.value || '').toLowerCase();
    const h = String(header.value || '').toLowerCase();
    return t === 'title' || h.includes('classification');
  } catch {
    return false;
  }
}

/**
 * Replace {{key}} (and dotted paths {{a.b.c}}) in a string with data values.
 * Falls back to empty string for missing keys.
 */
function interpolate(template, data) {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, key) => {
    const parts = key.split('.');
    let v = data;
    for (const p of parts) {
      if (v == null) return '';
      v = v[p];
    }
    return v == null ? '' : String(v);
  });
}

/* ──────────────────────────────────────────────────────────────────────────── *
 * Public entry
 * ──────────────────────────────────────────────────────────────────────────── */

/**
 * Strategy dispatch.
 * @param {{ engine?: 'docx'|'xlsx', file_name?: string, mime_type?: string }} template
 * @param {Buffer} buffer
 * @param {Record<string, unknown>} data
 * @returns {Promise<Buffer>}
 */
export async function renderTemplate(template, buffer, data) {
  const engine =
    template?.engine ||
    (template?.file_name?.toLowerCase().endsWith('.xlsx') ? 'xlsx' : 'docx');
  if (engine === 'xlsx') return renderXlsx(buffer, data);
  return renderDocx(buffer, data);
}

export default {
  renderTemplate,
  renderDocx,
  renderXlsx,
};
