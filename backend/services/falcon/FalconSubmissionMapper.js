import { createLogger } from '../../utils/logger.js';
import { FieldFixDocumentModel } from '../../models/FieldFixDocumentModel.js';
import { PartService } from '../PartService.js';
import { FieldFixModel } from '../../models/FieldFixModel.js';
import { MasterCftModel } from '../../models/MasterCftModel.js';
import {
  downloadBlobToBuffer,
  getFieldFixContainerName,
  isAzureBlobConfigured,
} from '../AzureBlobStorageService.js';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { buildFalconFieldFixCode } from '../../utils/falconFieldFixCode.js';

const log = createLogger('FalconSubmissionMapper');

/** Falcon UAT sample uses values like `Jisyu-taiou - J`. */
const FALCON_DEFAULT_FIELD_FIX_CLASS = 'Jisyu-taiou - J';

const FALCON_FIELD_FIX_CLASS_MAP = {
  powertrain: FALCON_DEFAULT_FIELD_FIX_CLASS,
  service: FALCON_DEFAULT_FIELD_FIX_CLASS,
  campaign: FALCON_DEFAULT_FIELD_FIX_CLASS,
  'jisyu-taiou - j': FALCON_DEFAULT_FIELD_FIX_CLASS,
  'jisyu-taiou-j': FALCON_DEFAULT_FIELD_FIX_CLASS,
};

const FALCON_LABOR_CODE_RE = /^\d{2}-\d{3}-\d{2}-\d{2}$/;

/** Falcon rejects `unitPriceLimit` ≤ 0; FFP parts often omit price until CS planning. */
const FALCON_DEFAULT_UNIT_PRICE_LIMIT =
  Number(process.env.FALCON_DEFAULT_UNIT_PRICE_LIMIT) > 0
    ? Number(process.env.FALCON_DEFAULT_UNIT_PRICE_LIMIT)
    : 250;

/** Fallback JIMUHI service cost when the optional form field is empty. */
const FALCON_DEFAULT_JIMUHI_COST =
  Number(process.env.FALCON_DEFAULT_JIMUHI_COST) > 0
    ? Number(process.env.FALCON_DEFAULT_JIMUHI_COST)
    : 1;

function resolveUnitPriceLimit(p, fallback = FALCON_DEFAULT_UNIT_PRICE_LIMIT) {
  const raw = Number(
    p?.unit_price_limit ?? p?.unitPriceLimit ?? p?.unit_price ?? p?.unitPrice ?? NaN
  );
  return Number.isFinite(raw) && raw > 0 ? raw : fallback;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(__dirname, '../..');

function isoDateOnly(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const s = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : null;
}

const FALCON_ALLOWED_STATUSES = new Set(['active', 'draft']);

/** Map FFP workflow status to Falcon API #1 status (`Active` | `Draft` only). */
export function resolveFalconStatus(ff, inline = {}) {
  const raw = String(inline.status ?? ff?.status ?? '').trim();
  if (!raw) return 'Active';
  const lower = raw.toLowerCase();
  if (FALCON_ALLOWED_STATUSES.has(lower)) {
    return lower === 'draft' ? 'Draft' : 'Active';
  }
  return mapPortalStatusToFalcon(lower);
}

function mapPortalStatusToFalcon(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'draft') return 'Draft';
  return 'Active';
}

/**
 * Falcon `fieldFixDescription` — FFP field fix title (name) + QM work order number.
 * @param {object} ff
 * @param {object} [inline]
 */
export function resolveFieldFixDescriptionForFalcon(ff, inline = {}) {
  const title = String(inline.name || inline.fieldFixName || ff?.name || '').trim();
  const workOrder = String(
    inline.ff_qm_code_number || inline.ffQmCodeNumber || ff?.ff_qm_code_number || ''
  ).trim();
  if (title && workOrder) return `${title} ${workOrder}`;
  return title || workOrder || '';
}

function resolveFieldFixCode(ff, inline = {}) {
  const fromInline = inline.fieldFixCode || inline.field_fix_code;
  if (fromInline && String(fromInline).trim()) return String(fromInline).trim();
  const wsc = String(ff?.wsc_code || '').trim();
  if (wsc.includes(',')) {
    const first = wsc.split(',')[0].trim();
    const orderNo = inline.procedureStepNumber ?? inline.procedure_step_number;
    if (first && orderNo != null && Number(orderNo) >= 1) {
      return buildFalconFieldFixCode(first, orderNo);
    }
    return first;
  }
  if (wsc) {
    const orderNo = inline.procedureStepNumber ?? inline.procedure_step_number;
    if (orderNo != null && Number(orderNo) >= 1) {
      return buildFalconFieldFixCode(wsc, orderNo);
    }
    return wsc;
  }
  return String(ff?.ff_qm_code_number || ff?.cft_number || ff?.name || '').trim();
}

function parseSubmissionResults(ff) {
  const raw = ff?.falcon_submission_results ?? ff?.falconSubmissionResults;
  return Array.isArray(raw) ? raw : [];
}

/** Resolve fieldFixCode for API #1 — inline preview row wins over stored aggregate code. */
export function resolveSubmissionFieldFixCode(ff, inline = {}) {
  const fromInline = inline.fieldFixCode || inline.field_fix_code;
  if (fromInline && String(fromInline).trim()) return String(fromInline).trim();

  const wscHint = inline._previewWscCode ?? inline.wsc_code;
  const orderHint = inline._previewOrderNumber ?? inline.order_number ?? inline.procedureStepNumber;
  if (wscHint && orderHint != null) {
    const hit = parseSubmissionResults(ff).find(
      (r) =>
        String(r?.wsc_code || '') === String(wscHint) &&
        Number(r?.order_number) === Number(orderHint) &&
        r?.field_fix_code
    );
    if (hit?.field_fix_code) return String(hit.field_fix_code).trim();
  }

  return resolveFieldFixCode(ff, inline);
}

function resolveFieldFixClass(ff, inline = {}) {
  if (inline.fieldFixClass && /jisyu-taiou/i.test(String(inline.fieldFixClass))) {
    return String(inline.fieldFixClass).trim();
  }
  const raw = String(
    ff?.cft_type || inline.cftTeam || inline.cft_type || ff?.campaign_type || inline.campaignType || ''
  ).trim();
  if (/jisyu-taiou/i.test(raw)) return raw;
  const mapped = FALCON_FIELD_FIX_CLASS_MAP[raw.toLowerCase()];
  if (mapped) return mapped;
  if (raw) {
    log.warn('Unmapped fieldFixClass for Falcon; using default', { raw });
  }
  return FALCON_DEFAULT_FIELD_FIX_CLASS;
}

/**
 * MFTBC accounting orders use the Code Gen format `M7-{segment}-**-{series}` where `**`
 * is a fixed literal segment per product spec — not a user wildcard placeholder.
 */
export function validateAccountingOrderForFalcon(order) {
  const value = String(order || '').trim();
  if (!value) {
    return { ok: false, message: 'MFTBC accounting order is required before syncing to Falcon.' };
  }
  return { ok: true, value };
}

export function formatAccountingOrderForFalcon(order) {
  return String(order || '').trim();
}

/** Trim and uppercase only — preserve internal spacing (Falcon uses e.g. `FK71R  0700550`). */
function normalizeChassisNumber(vinOrChassis) {
  return String(vinOrChassis || '').trim().toUpperCase();
}

/**
 * Collect chassis/VIN identifiers for Falcon from persisted rows or inline upload maps.
 */
export function collectChassisNumbers({ vins = [], inline = {} }) {
  const set = new Set();
  for (const row of vins) {
    const v = normalizeChassisNumber(row?.vin ?? row?.chassis_number ?? row?.chassisNumber);
    if (v) set.add(v);
  }
  const vinByProcedure = inline.vinByProcedure || inline.vin_by_procedure || {};
  const vinDetailByProcedure = inline.vinDetailByProcedure || inline.vin_detail_by_procedure || {};
  for (const key of Object.keys(vinByProcedure)) {
    const list = vinByProcedure[key];
    if (Array.isArray(list)) {
      for (const item of list) {
        const v = normalizeChassisNumber(typeof item === 'string' ? item : item?.vin);
        if (v) set.add(v);
      }
    }
  }
  for (const key of Object.keys(vinDetailByProcedure)) {
    const list = vinDetailByProcedure[key];
    if (Array.isArray(list)) {
      for (const row of list) {
        const v = normalizeChassisNumber(row?.vin ?? row?.chassisNumber);
        if (v) set.add(v);
      }
    }
  }
  if (Array.isArray(inline.vin_list)) {
    for (const row of inline.vin_list) {
      const v = normalizeChassisNumber(typeof row === 'string' ? row : row?.vin);
      if (v) set.add(v);
    }
  }
  return [...set];
}

function buildChassisSelection(chassisNumbers, action = 'ADD') {
  return {
    selectionMethod: 'UPLOAD_LIST',
    action,
    chassisNumbers,
  };
}

function mapOemPartRow(p) {
  const partNumber = String(p?.part_number || p?.partNumber || '').trim();
  if (!partNumber) return null;
  return {
    partNumber,
    partDescription: String(p.description || p.partDescription || '').trim() || 'Part',
    quantity: Number(p.quantity_per_vin ?? p.quantity ?? 1) || 1,
    shippedByOem: Boolean(p.shipped_by_oem ?? p.shippedByOem ?? false),
    unitPriceLimit: resolveUnitPriceLimit(p),
    partType: String(p.part_type || p.partType || 'INSTALLED').trim() || 'INSTALLED',
  };
}

function mapOemParts(parts = []) {
  return parts.map(mapOemPartRow).filter(Boolean);
}

function splitProcedurePartNumbers(proc) {
  const fromArray = proc?.partNumbers || proc?.part_numbers;
  if (Array.isArray(fromArray) && fromArray.length > 0) {
    return fromArray.map((x) => String(x).trim()).filter(Boolean);
  }
  const joined = String(proc?.part_number || proc?.partNumber || '').trim();
  if (!joined) return [];
  return joined
    .split(/[,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Kit headers + child lines from create-flow `kitParts` (inline sync payload). */
export function mapOemPartsFromKitParts(inline = {}) {
  const kits = inline.kitParts || inline.kit_parts || [];
  const rows = [];
  for (const kit of kits) {
    const kitDesc =
      String(kit.descriptionEN || kit.descriptionJAP || kit.description || '').trim() || 'Kit part';
    const kitPn = String(kit.kitPartNumber || kit.kit_part_number || '').trim();
    const children = kit.childParts || kit.child_parts || [];
    if (children.length === 0 && kitPn) {
      const headerRow = mapOemPartRow({
        part_number: kitPn,
        description: kitDesc,
        quantity: kit.noOfUnits ?? 1,
        shipped_by_oem: false,
        part_type: 'INSTALLED',
      });
      if (headerRow) rows.push(headerRow);
    }
    for (const child of children) {
      const row = mapOemPartRow({
        part_number: child.partNumber || child.part_number,
        description: child.description || kitDesc,
        quantity: child.quantity ?? kit.noOfUnits ?? 1,
        shipped_by_oem: false,
        part_type: 'INSTALLED',
      });
      if (row) rows.push(row);
    }
  }
  return rows;
}

/** Kit part numbers on work procedures (often stored instead of Falcon labor codes). */
export function mapOemPartsFromProcedures(procedures = []) {
  const rows = [];
  const seen = new Set();
  for (const proc of procedures) {
    const desc = String(proc.description || proc.laborDescription || 'Work procedure part').trim();
    for (const pn of splitProcedurePartNumbers(proc)) {
      if (FALCON_LABOR_CODE_RE.test(pn)) continue;
      const key = pn.toUpperCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const row = mapOemPartRow({
        part_number: pn,
        description: desc,
        quantity: 1,
        shipped_by_oem: false,
        part_type: 'INSTALLED',
      });
      if (row) rows.push(row);
    }
  }
  return rows;
}

function plannedOemBudget(ff, inline = {}) {
  return Number(ff?.planned_oem_parts_cost ?? inline.partsCost ?? inline.parts_cost ?? 0);
}

/** Spread QM planned OEM budget across lines; Falcon requires each `unitPriceLimit` &gt; 0. */
export function applyOemUnitPriceLimits(rows, ff, inline = {}) {
  const budget = plannedOemBudget(ff, inline);
  const n = Math.max(rows.length, 1);
  const perPart = budget > 0 ? Math.max(budget / n, 0.01) : FALCON_DEFAULT_UNIT_PRICE_LIMIT;

  return rows.map((row) => {
    const existing = Number(row.unitPriceLimit);
    const resolved =
      Number.isFinite(existing) && existing > 0
        ? existing
        : resolveUnitPriceLimit(row, perPart);
    return {
      ...row,
      unitPriceLimit: Math.max(resolved, 0.01),
    };
  });
}

function dedupeOemParts(rows) {
  const byPart = new Map();
  for (const row of rows) {
    const key = row.partNumber.toUpperCase();
    if (!byPart.has(key)) byPart.set(key, row);
  }
  return [...byPart.values()];
}

function parseMasterPartsJson(partsJson) {
  if (!partsJson) return [];
  if (Array.isArray(partsJson)) return partsJson;
  if (typeof partsJson === 'string') {
    try {
      const parsed = JSON.parse(partsJson);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/** Prefer master CFT BOM child part numbers (same source as D2S upload). */
export async function mapOemPartsFromMasterBom(cftNumber) {
  const master = await MasterCftModel.findByCftNumber(String(cftNumber || '').trim());
  if (!master) return [];
  const kits = parseMasterPartsJson(master.parts_json);
  const rows = [];
  for (const kit of kits) {
    const kitDesc =
      String(kit.descriptionEN || kit.descriptionJAP || kit.description || '').trim() || 'Kit part';
    for (const child of kit.childParts || kit.child_parts || []) {
      const row = mapOemPartRow({
        part_number: child.partNumber || child.part_number,
        description: child.description || child.descriptionEN || kitDesc,
        quantity: child.quantity ?? kit.noOfUnits ?? 1,
        shipped_by_oem: false,
        part_type: 'INSTALLED',
      });
      if (row) rows.push(row);
    }
  }
  return dedupeOemParts(rows);
}

function falconCatalogFallbackEnabled() {
  const flag = String(process.env.FALCON_USE_CATALOG_FALLBACK_PARTS || '').toLowerCase();
  if (flag === 'false' || flag === '0') return false;
  if (flag === 'true' || flag === '1') return true;
  const base = String(process.env.FALCON_API_BASE_URL || '');
  return /test|uat/i.test(base);
}

function catalogPartAllowlist() {
  const raw =
    process.env.FALCON_CATALOG_PART_NUMBERS ||
    process.env.FALCON_CATALOG_FALLBACK_PART_NUMBER ||
    'QC000002';
  return new Set(
    raw
      .split(/[,;\s]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
  );
}

/**
 * UAT: FFP kit numbers (e.g. LDT008A01EX) are often absent from Falcon catalog.
 * Consolidate to one known catalog part (smoke test uses QC000002).
 */
export function applyCatalogFallbackForFalcon(rows) {
  const fallbackPn =
    String(process.env.FALCON_CATALOG_FALLBACK_PART_NUMBER || '').trim() || 'QC000002';
  const labels = [...new Set(rows.map((r) => r.partNumber).filter(Boolean))];
  return [
    {
      partNumber: fallbackPn,
      partDescription: labels.length
        ? `FFP parts: ${labels.join(', ')}`.slice(0, 200)
        : 'OEM installed parts',
      quantity: 1,
      shippedByOem: false,
      unitPriceLimit: FALCON_DEFAULT_UNIT_PRICE_LIMIT,
      partType: 'INSTALLED',
    },
  ];
}

function oemRowsNeedCatalogFallback(rows) {
  if (!rows.length) return false;
  const allow = catalogPartAllowlist();
  return rows.some((r) => !allow.has(String(r.partNumber || '').toUpperCase()));
}

/** Master BOM → optional UAT catalog fallback → planned cost limits. */
export async function resolveOemInstalledPartsForFalcon(ff, inline, rows) {
  let oem = dedupeOemParts(rows);
  const cftNumber = String(ff?.cft_number || inline.cftNumber || '').trim();

  if (cftNumber) {
    const bomRows = await mapOemPartsFromMasterBom(cftNumber);
    if (bomRows.length > 0) {
      oem = bomRows;
    }
  }

  if (falconCatalogFallbackEnabled() && oem.length > 0 && oemRowsNeedCatalogFallback(oem)) {
    log.warn('Mapping FFP OEM parts to Falcon catalog fallback part for submission', {
      cftNumber,
      originalPartNumbers: oem.map((r) => r.partNumber),
      fallback: process.env.FALCON_CATALOG_FALLBACK_PART_NUMBER || 'QC000002',
    });
    oem = applyCatalogFallbackForFalcon(oem);
  }

  return applyOemUnitPriceLimits(oem, ff, inline);
}

function mapStandardLabor(procedures = [], ff = {}, inline = {}) {
  const rows = [];
  for (const proc of procedures) {
    const candidate = String(
      proc.labor_code || proc.laborCode || proc.part_number || proc.partNumber || ''
    ).trim();
    if (!FALCON_LABOR_CODE_RE.test(candidate)) continue;
    rows.push({
      laborCode: candidate,
      useLaborStandards: Boolean(proc.use_labor_standards ?? proc.useLaborStandards ?? false),
      specifiedLaborHours:
        Number(proc.labor_time ?? proc.laborTime ?? proc.labor_hours ?? ff.labor_hours ?? 0) || 0,
      laborDescription: String(proc.description || proc.laborDescription || 'Labor').trim(),
    });
  }
  const totalHours =
    Number(ff.labor_hours) ||
    Number(inline.laborHours) ||
    procedures.reduce(
      (sum, p) => sum + Number(p.labor_time ?? p.laborTime ?? 0),
      0
    );
  const laborCost = Number(ff.planned_labour_cost ?? inline.laborCost ?? 0);
  if (rows.length === 0 && (totalHours > 0 || laborCost > 0)) {
    rows.push({
      laborCode: '01-001-01-10',
      useLaborStandards: false,
      specifiedLaborHours: totalHours > 0 ? totalHours : 1,
      laborDescription: String(
        ff.work_summary || inline.workSummary || 'Standard labor'
      ).trim(),
    });
  }
  return rows;
}

function mapNonOemParts(ff, inline = {}) {
  const fromInline = inline.nonOemParts;
  if (Array.isArray(fromInline) && fromInline.length > 0) {
    return fromInline.map((row) => ({
      ...row,
      quantity: Math.max(Number(row.quantity) || 1, 1),
      unitPriceLimit: Math.max(Number(row.unitPriceLimit) || 0, 0.01),
    }));
  }
  const cost = Number(ff.planned_non_oem_cost ?? inline.nonOemPartsCost ?? 0);
  if (cost <= 0) return [];
  const label = String(
    inline.treatmentOfParts || ff.treatment_of_parts || inline.description || 'Non-OEM parts (planned)'
  ).trim();
  return [
    {
      description: label.slice(0, 200) || 'Non-OEM parts (planned)',
      quantity: 1,
      unitPriceLimit: cost,
    },
  ];
}

/**
 * Jimuhi cost for Falcon `services[]` JIMUHI line (optional FFP field; dummy when unset).
 * @param {object} ff
 * @param {object} [inline]
 */
export function resolveJimuhiCostForFalcon(ff, inline = {}) {
  const raw = ff?.planned_jimuhi_cost ?? inline.jimuhiCost ?? inline.jimuhi_cost;
  if (raw == null || raw === '') return FALCON_DEFAULT_JIMUHI_COST;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : FALCON_DEFAULT_JIMUHI_COST;
}

function mapServices(ff, inline = {}) {
  const fromInline = inline.services;
  if (Array.isArray(fromInline) && fromInline.length > 0) return fromInline;

  const services = [
    {
      serviceDescription: 'JIMUHI',
      serviceType: 'Administrative Cost',
      unitPriceLimit: { JPY: Math.max(resolveJimuhiCostForFalcon(ff, inline), 0.01) },
    },
  ];

  const serviceCost = Number(ff.planned_services_cost ?? inline.serviceCost ?? 0);
  if (serviceCost > 0) {
    const label = String(
      inline.description || ff.work_description || ff.work_summary || inline.workSummary || 'Services'
    ).trim();
    services.push({
      serviceDescription: label.slice(0, 200) || 'Services',
      serviceType: 'Administrative Cost',
      unitPriceLimit: { JPY: Math.max(serviceCost, 0.01) },
    });
  }

  return services;
}

/**
 * Ensure API #1 payload satisfies Falcon validators using FFP create-form fields.
 * @param {object} body
 * @param {object} ff
 * @param {object} inline
 */
export async function finalizeFalconSubmissionBody(body, ff, inline = {}) {
  let oem = await resolveOemInstalledPartsForFalcon(ff, inline, body.oemInstalledParts || []);

  if (oem.length === 0) {
    const kitPn = String(inline.kitPartNumber || ff.kit_part_number || '').trim();
    if (kitPn) {
      const row = mapOemPartRow({
        part_number: kitPn,
        description: ff.work_summary || inline.workSummary || 'Kit part',
        quantity: 1,
      });
      if (row) oem = applyOemUnitPriceLimits([row], ff, inline);
    }
  }

  const labor = body.standardLabor || [];
  const laborCost = Number(ff.planned_labour_cost ?? inline.laborCost ?? 0);
  const standardLabor =
    labor.length > 0
      ? labor.map((row) => ({
          ...row,
          specifiedLaborHours: Math.max(Number(row.specifiedLaborHours) || 0, 0.01),
        }))
      : laborCost > 0
        ? mapStandardLabor([], ff, inline)
        : [];

  return {
    ...body,
    fieldFixDescription:
      body.fieldFixDescription || resolveFieldFixDescriptionForFalcon(ff, inline),
    comments:
      body.comments ||
      String(inline.remarks || ff.remarks || inline.description || 'Submitted from Field Fix Portal').trim(),
    oemInstalledParts: oem,
    standardLabor,
    nonOemParts: mapNonOemParts(ff, inline),
    services: mapServices(ff, inline),
  };
}

async function readDocumentBase64(doc) {
  if (doc?.file_content_base64) return String(doc.file_content_base64);
  if (doc?.fileContent) return String(doc.fileContent);

  const filePath = doc?.file_path || doc?.local_path;
  if (filePath && !String(filePath).startsWith('http')) {
    const abs = path.isAbsolute(filePath)
      ? filePath
      : path.join(BACKEND_ROOT, filePath.replace(/^\/+/, ''));
    try {
      const buf = await fs.readFile(abs);
      return buf.toString('base64');
    } catch {
      /* fall through */
    }
  }

  if (doc?.file_path && isAzureBlobConfigured()) {
    try {
      const buf = await downloadBlobToBuffer(getFieldFixContainerName(), doc.file_path);
      return buf.toString('base64');
    } catch {
      return null;
    }
  }
  return null;
}

async function mapDocuments(fieldFixId, inline = {}) {
  if (Array.isArray(inline.documents) && inline.documents.length > 0) {
    return inline.documents.map((d) => ({
      fileName: d.fileName || d.file_name || 'document.pdf',
      documentType: d.documentType || d.document_type || 'Invoice',
      fileContent: d.fileContent || d.file_content || '',
      mandatory: Boolean(d.mandatory ?? true),
      fileSize: d.fileSize || d.file_size || '',
      mimeType: d.mimeType || d.mime_type || 'application/pdf',
    }));
  }

  const docs = await FieldFixDocumentModel.listByFieldFixId(fieldFixId);
  const out = [];
  for (const doc of docs.slice(0, 5)) {
    const fileContent = await readDocumentBase64(doc);
    if (!fileContent) continue;
    out.push({
      fileName: doc.file_name || 'document.pdf',
      documentType: mapDocumentType(doc.document_type),
      fileContent,
      mandatory: true,
      fileSize: doc.file_size ? String(doc.file_size) : '',
      mimeType: doc.mime_type || 'application/pdf',
    });
  }
  return out;
}

function mapDocumentType(docType) {
  const t = String(docType || '').toLowerCase();
  if (t.includes('invoice')) return 'Invoice';
  if (t.includes('bulletin') || t.includes('technical')) return 'Technical Bulletin';
  return 'Invoice';
}

/**
 * Build API #1 submission body from a persisted field fix + optional inline create payload.
 */
export async function buildFieldFixSubmissionRequest(
  ff,
  { actingUser = null, inline = {}, chassisNumbers = null, includeChassis = false } = {}
) {
  const fieldFixId = ff.id;
  const [allProcedures, parts] = await Promise.all([
    FieldFixModel.getProcedures(fieldFixId),
    PartService.getPartsByFieldFixId(fieldFixId),
  ]);
  const stepFilter = inline.procedureStepNumber ?? inline.procedure_step_number;
  const procedures =
    stepFilter != null && Number.isFinite(Number(stepFilter))
      ? allProcedures.filter((p) => Number(p.step_number) === Number(stepFilter))
      : allProcedures;
  let chassis = [];
  if (includeChassis) {
    const vins = await FieldFixModel.getVins(fieldFixId);
    chassis =
      chassisNumbers ??
      collectChassisNumbers({
        vins,
        inline,
      });
  }

  const uploadedBy =
    process.env.FALCON_API_USERNAME ||
    inline.uploadedBy ||
    actingUser?.employee_id ||
    actingUser?.name ||
    actingUser?.email ||
    'FFP';

  const startDate =
    isoDateOnly(inline.startDate || ff.qm_release_date) || isoDateOnly(new Date());
  const endDate =
    isoDateOnly(inline.endDate || ff.target_end_date) ||
    isoDateOnly(new Date(Date.now() + 365 * 24 * 60 * 60 * 1000));

  const fieldFixCode = resolveSubmissionFieldFixCode(ff, inline);

  const body = {
    fieldFixCode,
    fieldFixClass: resolveFieldFixClass(ff, inline),
    startDate,
    endDate,
    uploadedBy: String(uploadedBy).slice(0, 50),
    fieldFixDescription: resolveFieldFixDescriptionForFalcon(ff, inline),
    status: resolveFalconStatus(ff, inline),
    accountingOrder: formatAccountingOrderForFalcon(
      inline.accountingOrder || ff.mftbc_accounting_order || ff.cft_number || ''
    ),
    industrialEngineFieldFix: Boolean(inline.industrialEngineFieldFix ?? false),
    cftDiscussionNumber: String(inline.cftDiscussionNumber || ff.cft_number || '').trim(),
    fotaCampaign: Boolean(inline.fotaCampaign ?? false),
    fotaCampaignId: String(inline.fotaCampaignId || '').trim(),
    comments: String(inline.comments || ff.remarks || 'Submitted from Field Fix Portal').trim(),
    ...(includeChassis && chassis.length > 0
      ? { chassisSelection: buildChassisSelection(chassis) }
      : {}),
    oemInstalledParts: dedupeOemParts([
      ...mapOemParts(parts),
      ...mapOemPartsFromKitParts(inline),
      ...mapOemPartsFromProcedures(procedures),
    ]),
    nonOemParts: mapNonOemParts(ff, inline),
    standardLabor: mapStandardLabor(procedures, ff, inline),
    services: mapServices(ff, inline),
    documents: await mapDocuments(fieldFixId, inline),
  };

  return await finalizeFalconSubmissionBody(body, ff, inline);
}

/**
 * Build API #2 VIN association body.
 */
export function buildVinAssociationRequest(fieldFixCode, chassisNumbers, action = 'ADD') {
  return {
    fieldFixCode: String(fieldFixCode).trim(),
    chassisSelection: buildChassisSelection(chassisNumbers, action),
  };
}
