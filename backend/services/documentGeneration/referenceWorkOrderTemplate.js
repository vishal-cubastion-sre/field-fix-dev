/**
 * Loads the styled QM/CS work-order XLSX reference from create_ff_documents.
 * The programmatic seed templates (buildWorkOrderXlsxBase) lack header fills/borders;
 * renderWorkOrderXlsx clones styles from B6–B11, so the source file must carry them.
 */

import ExcelJS from 'exceljs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { loadFieldFixTemplateBuffer } from '../fieldFixTemplateLoader.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Preferred reference files (first match wins). */
export const REFERENCE_WORK_ORDER_FILE_NAMES = [
  'C00985_003 Order 1.xlsx',
  '002_Recall Brake Dragging EU_order.xlsx',
  '002_Template_order (1).xlsx',
  'C00985_003 Order.xlsx',
  'qm_work_order_v1.xlsx',
  'cs_work_order_v1.xlsx',
];

export async function loadReferenceWorkOrderTemplateBuffer() {
  const localRoot = path.join(__dirname, '..', '..', 'template_master_files', 'v1');
  for (const fileName of ['qm_work_order_v1.xlsx', 'cs_work_order_v1.xlsx', ...REFERENCE_WORK_ORDER_FILE_NAMES]) {
    const localPath = path.join(localRoot, fileName);
    if (fs.existsSync(localPath)) {
      const buf = fs.readFileSync(localPath);
      if (await isStyledWorkOrderTemplate(buf)) return buf;
    }
  }

  let lastErr;
  for (const fileName of REFERENCE_WORK_ORDER_FILE_NAMES) {
    try {
      const buf = await loadFieldFixTemplateBuffer(fileName);
      if (await isStyledWorkOrderTemplate(buf)) return buf;
    } catch (e) {
      lastErr = e;
    }
  }
  const err = new Error(
    'Styled work order reference template not found in create_ff_documents. ' +
      `Expected one of: ${REFERENCE_WORK_ORDER_FILE_NAMES.join(', ')}`,
  );
  err.code = 'TEMPLATE_NOT_FOUND';
  err.cause = lastErr;
  throw err;
}

/**
 * True when B7 has the solid fill pattern from the production work-order template.
 */
export async function isStyledWorkOrderTemplate(buffer) {
  try {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const ws = wb.worksheets[0];
    if (!ws) return false;
    const fill = ws.getCell('B7').style?.fill;
    return fill?.type === 'pattern' && fill?.pattern === 'solid';
  } catch {
    return false;
  }
}

/**
 * Use the uploaded template when it already has QM styling; otherwise swap in the reference file.
 */
export async function ensureStyledWorkOrderTemplate(buffer) {
  if (buffer && (await isStyledWorkOrderTemplate(buffer))) {
    return buffer;
  }
  return loadReferenceWorkOrderTemplateBuffer();
}
