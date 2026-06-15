import { FieldFixModel } from '../models/FieldFixModel.js';
import { FieldFixDocumentModel } from '../models/FieldFixDocumentModel.js';
import { PartService } from '../services/PartService.js';

/** Scalar/header columns compared across versions (stable, user-visible). */
export const FIELD_FIX_SNAPSHOT_SCALAR_KEYS = [
  'name',
  'wsc_code',
  'cft_number',
  'campaign_type',
  'severity',
  'accounting_order_no',
  'work_summary',
  'description_of_failure',
  'reason_for_return',
  'revision_remarks',
  'region_name',
  'country_name',
  'vehicle_model_name',
  'segment_code',
  'total_vins',
  'status',
  'parts_not_applicable',
  'treatment_of_parts',
  'planned_budget',
  'qm_release_date',
];

function pickScalars(ff) {
  const out = {};
  for (const key of FIELD_FIX_SNAPSHOT_SCALAR_KEYS) {
    if (ff[key] !== undefined) {
      out[key] = ff[key];
    }
  }
  return out;
}

function normalizeProcedure(p) {
  return {
    step_number: p.step_number ?? p.stepNumber ?? null,
    description_text: p.description_text ?? p.descriptionText ?? '',
    labor_hours: p.labor_hours ?? p.laborHours ?? null,
    part_number: p.part_number ?? p.partNumber ?? null,
  };
}

function normalizePart(p) {
  return {
    id: p.id ?? null,
    part_number: p.part_number ?? p.partNumber ?? '',
    description: p.description ?? p.description_en ?? '',
    quantity_per_vin: p.quantity_per_vin ?? p.quantityPerVin ?? null,
    order_type: p.order_type ?? p.orderType ?? null,
    kit_part_number: p.kit_part_number ?? p.kitPartNumber ?? null,
  };
}

function normalizeVin(v) {
  return {
    vin: v.vin ?? '',
    status: v.status ?? null,
    country_name: v.country_name ?? v.countryName ?? null,
    wsc_code: v.wsc_code ?? v.wscCode ?? null,
  };
}

function documentFingerprint(doc) {
  const updated = doc.updated_at ?? doc.created_at ?? '';
  const size = doc.file_size ?? doc.blob_size ?? '';
  const path = doc.blob_path ?? doc.storage_path ?? doc.file_path ?? doc.file_name ?? '';
  return `${doc.id}|${doc.document_type}|${doc.region_id ?? ''}|${path}|${size}|${updated}`;
}

function normalizeDocument(doc) {
  return {
    id: doc.id,
    document_type: doc.document_type,
    file_name: doc.file_name ?? doc.original_name ?? null,
    region_id: doc.region_id ?? null,
    region_name: doc.region_name ?? null,
    version: doc.version ?? null,
    status: doc.status ?? null,
    fingerprint: documentFingerprint(doc),
  };
}

/**
 * Build normalized immutable snapshot payload for a field fix at the current DB state.
 * @param {string} fieldFixId
 */
export async function buildFieldFixSnapshotPayload(fieldFixId) {
  const ff = await FieldFixModel.findById(fieldFixId);
  if (!ff) {
    throw new Error('Field fix not found');
  }
  const procedures = await FieldFixModel.getProcedures(fieldFixId);
  const vins = await FieldFixModel.getVins(fieldFixId);
  const parts = await PartService.getPartsByFieldFixId(fieldFixId);
  const documents = (await FieldFixDocumentModel.listByFieldFixId(fieldFixId)).filter(
    (d) => (d.status ?? 'active') === 'active'
  );

  return {
    capturedAt: new Date().toISOString(),
    fieldFix: pickScalars(ff),
    procedures: (procedures || []).map(normalizeProcedure),
    parts: (parts || []).map(normalizePart),
    vins: (vins || []).map(normalizeVin),
    documents: documents.map(normalizeDocument),
  };
}
