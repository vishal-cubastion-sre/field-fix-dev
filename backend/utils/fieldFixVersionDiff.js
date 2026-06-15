import { FIELD_FIX_SNAPSHOT_SCALAR_KEYS } from './fieldFixVersionSnapshotPayload.js';

const FIELD_LABELS = {
  name: 'Campaign name',
  wsc_code: 'WSC code',
  cft_number: 'CFT number',
  campaign_type: 'Campaign type',
  severity: 'Severity',
  accounting_order_no: 'Accounting order no',
  work_summary: 'Work summary',
  description_of_failure: 'Description of failure',
  reason_for_return: 'Reason for return',
  revision_remarks: 'Revision remarks',
  region_name: 'Region',
  country_name: 'Country',
  vehicle_model_name: 'Vehicle model',
  segment_code: 'Segment code',
  total_vins: 'Total VINs',
  status: 'Status',
  parts_not_applicable: 'Parts not applicable',
  treatment_of_parts: 'Treatment of parts',
  planned_budget: 'Planned budget',
  qm_release_date: 'QM release date',
};

function stableStringify(val) {
  if (val == null) return '';
  if (typeof val === 'object') {
    try {
      return JSON.stringify(val);
    } catch {
      return String(val);
    }
  }
  return String(val);
}

function formatDisplayValue(val) {
  if (val == null || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (val instanceof Date) return val.toISOString();
  return stableStringify(val);
}

function diffScalarFields(before, after) {
  const changedFields = [];
  for (const key of FIELD_FIX_SNAPSHOT_SCALAR_KEYS) {
    const b = before?.[key];
    const a = after?.[key];
    if (stableStringify(b) !== stableStringify(a)) {
      changedFields.push({
        field: key,
        label: FIELD_LABELS[key] || key,
        before: formatDisplayValue(b),
        after: formatDisplayValue(a),
      });
    }
  }
  return changedFields;
}

function listKey(item, kind) {
  if (kind === 'procedures') {
    return String(item.step_number ?? item.description_text ?? '');
  }
  if (kind === 'parts') {
    return String(item.part_number ?? item.id ?? '');
  }
  if (kind === 'vins') {
    return String(item.vin ?? '').toUpperCase();
  }
  return stableStringify(item);
}

function diffCollection(beforeList, afterList, kind, label) {
  const before = Array.isArray(beforeList) ? beforeList : [];
  const after = Array.isArray(afterList) ? afterList : [];
  const beforeMap = new Map(before.map((item) => [listKey(item, kind), item]));
  const afterMap = new Map(after.map((item) => [listKey(item, kind), item]));
  const changes = [];

  for (const [key, aItem] of afterMap) {
    const bItem = beforeMap.get(key);
    if (!bItem) {
      changes.push({
        field: `${kind}.added`,
        label: `${label} added`,
        before: '—',
        after: stableStringify(aItem),
      });
    } else if (stableStringify(bItem) !== stableStringify(aItem)) {
      changes.push({
        field: `${kind}.modified`,
        label: `${label} modified`,
        before: stableStringify(bItem),
        after: stableStringify(aItem),
      });
    }
  }

  for (const [key, bItem] of beforeMap) {
    if (!afterMap.has(key)) {
      changes.push({
        field: `${kind}.removed`,
        label: `${label} removed`,
        before: stableStringify(bItem),
        after: '—',
      });
    }
  }

  return changes;
}

/**
 * @param {object|null} beforeSnapshot - snapshot_json or null for v1.0 baseline
 * @param {object} afterSnapshot
 */
export function diffVersionSnapshots(beforeSnapshot, afterSnapshot) {
  const before = beforeSnapshot || {
    fieldFix: {},
    procedures: [],
    parts: [],
    vins: [],
    documents: [],
  };
  const after = afterSnapshot || before;

  const changedFields = [
    ...diffScalarFields(before.fieldFix, after.fieldFix),
    ...diffCollection(before.procedures, after.procedures, 'procedures', 'Procedure'),
    ...diffCollection(before.parts, after.parts, 'parts', 'Part'),
    ...diffCollection(before.vins, after.vins, 'vins', 'VIN'),
  ];

  const documentChanges = diffDocuments(before.documents, after.documents);
  return { changedFields, documentChanges };
}

function docDisplayName(doc) {
  const type = doc.document_type || 'document';
  const name = doc.file_name || type;
  const region = doc.region_name ? ` (${doc.region_name})` : '';
  return `${name}${region}`;
}

function diffDocuments(beforeDocs, afterDocs) {
  const before = Array.isArray(beforeDocs) ? beforeDocs : [];
  const after = Array.isArray(afterDocs) ? afterDocs : [];
  const beforeById = new Map(before.map((d) => [String(d.id), d]));
  const afterById = new Map(after.map((d) => [String(d.id), d]));
  const documentChanges = [];

  for (const [id, aDoc] of afterById) {
    const bDoc = beforeById.get(id);
    if (!bDoc) {
      documentChanges.push({
        documentId: id,
        name: docDisplayName(aDoc),
        action: 'Added',
      });
    } else if (bDoc.fingerprint !== aDoc.fingerprint) {
      documentChanges.push({
        documentId: id,
        name: docDisplayName(aDoc),
        action: 'Modified',
      });
    }
  }

  for (const [id, bDoc] of beforeById) {
    if (!afterById.has(id)) {
      documentChanges.push({
        documentId: id,
        name: docDisplayName(bDoc),
        action: 'Removed',
      });
    }
  }

  documentChanges.sort((a, b) => a.name.localeCompare(b.name));
  return documentChanges;
}
