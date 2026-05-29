/**
 * Aggregates field fix + related rows into a plain object for docxtemplater / Excel fill.
 *
 * Cover letter (recall DOCX) — tag the business template (e.g. 000_Recall Brake Dragging EU_cover letter.docx)
 * with docxtemplater placeholders; see PLACEHOLDER_CONTRACT.txt.
 *
 * Legacy / general DOCX:
 * - cft_number, campaign_title, campaign_type, model, vin_count, work_description, work_summary, …
 * - Loops: {#procedures}…{/procedures} — step_number, description_text, labor_hours, part_number
 * - {#revision_rows}…{/revision_rows} — step, role, action, remarks, acted_at_display, acted_by
 * - {#parts_lines}…{/parts_lines} — part_number, description, quantity_per_vin, order_type
 */

import { FieldFixModel } from '../../models/FieldFixModel.js';
import { PartService } from '../PartService.js';
import { MasterCftModel } from '../../models/MasterCftModel.js';

function fmtDate(val) {
  if (val == null || val === '') return '';
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  try {
    return d.toISOString().split('T')[0];
  } catch {
    return String(val);
  }
}

/** "April 2026" — long month + 4-digit year (matches DocumentPreview.tsx formatMonthYear). */
function fmtMonthYear(val) {
  if (val == null || val === '') return '';
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  try {
    return d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  } catch {
    return String(val);
  }
}

/** DD.MM.YYYY (common on EU recall letters, e.g. 24.12.2025) */
function fmtDateDe(val) {
  if (val == null || val === '') return '';
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  try {
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}.${mm}.${yyyy}`;
  } catch {
    return String(val);
  }
}

/** Default “To” block if the template uses {{recipient_to}} */
const DEFAULT_COVER_LETTER_RECIPIENT =
  'Senior Manager, Customer Services\n(and respective managers in charge of the countries listed below)';

/**
 * Treatment of old parts — booleans for docxtemplater sections.
 * Uses `treatment_of_parts` when present on the row; otherwise all false until the column exists / UI persists it.
 * @param {Record<string, unknown>} ff
 */
function treatmentFlags(ff) {
  const raw = String(ff.treatment_of_parts || ff.treatmentOfParts || '')
    .trim()
    .toLowerCase();
  if (!raw) {
    return { isDisposal: false, isReturn: false, isOther: false };
  }
  if (raw.includes('disposal')) {
    return { isDisposal: true, isReturn: false, isOther: false };
  }
  if (raw.includes('return')) {
    return { isDisposal: false, isReturn: true, isOther: false };
  }
  if (raw.includes('other')) {
    return { isDisposal: false, isReturn: false, isOther: true };
  }
  return { isDisposal: false, isReturn: false, isOther: true };
}

function parseWscCodesFromMaster(master) {
  if (!master) return [];
  const raw = master.wsc_codes;
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function deriveDomExpFromRegionCode(regionCode) {
  const c = String(regionCode || '').trim().toUpperCase();
  if (!c) return '';
  if (c === 'DOM') return 'DOM';
  return 'EXP';
}

function deriveRegionOrderPrefix(regionCode, regionName) {
  const raw = String(regionCode || regionName || 'REGION').trim().toUpperCase();
  return raw.replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'REGION';
}

function fmtDateTime(val) {
  if (val == null || val === '') return '';
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  try {
    return d.toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return String(val);
  }
}

/**
 * @param {string} fieldFixId
 * @param {{ regionId?: string | null }} [options]
 * @returns {Promise<Record<string, unknown>>}
 */
export async function buildFieldFixDocumentContext(fieldFixId, options = {}) {
  const regionFilter = options.regionId ? String(options.regionId) : null;

  const ff = await FieldFixModel.findById(fieldFixId);
  if (!ff) {
    throw new Error('Field fix not found');
  }

  // Apply CS Approver overrides if present
  if (ff.cs_overrides && typeof ff.cs_overrides === 'object') {
    const ov = ff.cs_overrides;
    const apply = (snake, camel) => {
      if (ov[camel] !== undefined) ff[snake] = ov[camel];
      else if (ov[snake] !== undefined) ff[snake] = ov[snake];
    };
    apply('name', 'name');
    apply('ff_qm_code_number', 'ffQmCodeNumber');
    apply('wsc_code', 'wscCode');
    apply('labor_hours', 'laborHours');
    apply('work_description', 'workDescription');
    apply('work_summary', 'workSummary');
    apply('budget_allocated', 'budgetAllocated');
    apply('cft_number', 'cftNumber');
    apply('cft_type', 'cftType');
    apply('mftbc_accounting_order', 'mftbcAccountingOrder');
    apply('kit_part_number', 'kitPartNumber');
    apply('pqr_trp_number', 'pqrTrpNumber');
    apply('manufacturer_key', 'manufacturerKey');
    apply('qm_release_date', 'qmReleaseDate');
    apply('target_end_date', 'targetEndDate');
  }

  let vins = await FieldFixModel.getVins(fieldFixId);
  if (regionFilter) {
    vins = vins.filter((v) => {
      const rid = v.effective_region_id || v.vin_region_id || v.country_region_id || null;
      return rid && String(rid) === regionFilter;
    });
  }

  const procedures = await FieldFixModel.getProcedures(fieldFixId);
  const partsRaw = await PartService.getPartsByFieldFixId(fieldFixId);
  const seenPartKeys = new Set();
  const parts = [];
  for (const p of Array.isArray(partsRaw) ? partsRaw : []) {
    const key = String(p.part_number || '')
      .trim()
      .toUpperCase();
    if (!key || seenPartKeys.has(key)) continue;
    seenPartKeys.add(key);
    parts.push(p);
  }
  let approvalHistory = [];
  try {
    approvalHistory = await FieldFixModel.getApprovalHistory(fieldFixId);
  } catch {
    approvalHistory = [];
  }

  const vinCount = regionFilter ? vins.length : Number(ff.total_vins) || vins.length;

  const procedureRows = procedures.map((p) => ({
    step_number: p.step_number,
    description_text: (p.description || '').toString(),
    labor_hours: Number(p.labor_time) || 0,
    part_number: (p.part_number || '').toString() || '—',
  }));

  const revisionRows = (Array.isArray(approvalHistory) ? approvalHistory : []).map((h) => ({
    step: h.step,
    role: (h.role || '').toString(),
    action: (h.action || '').toString(),
    remarks: (h.remarks || '').toString() || '—',
    acted_at_display: fmtDateTime(h.acted_at || h.created_at),
    acted_by: (h.acted_by || '').toString() || '—',
  }));

  const partsLines = parts.map((p) => ({
    part_number: p.part_number,
    description: (p.description || '').toString() || '—',
    quantity_per_vin: p.quantity_per_vin,
    order_type: p.order_type || '—',
  }));

  const wsc = (ff.wsc_code || '').toString();
  const warranty_reference = wsc ? `WSC ${wsc}` : '';
  const allVinsForBlocks = await FieldFixModel.getVins(fieldFixId);
  const classification = (ff.campaign_type || '').toString() || 'Service Campaign';
  const modelName = (ff.vehicle_model_name || '').toString() || '';
  const failureDescription =
    (ff.work_description || '').toString().trim() ||
    (ff.work_summary || '').toString().trim() ||
    '';
  const warrantyDistributorNo = (ff.mftbc_accounting_order || '').toString();

  // Multi-region work order: build one block per WSC code linked to ff.cft_number.
  // Each block carries its own per-region VIN count and country list, plus per-row
  // MFTBC Internal Order auto-derived as `<wsc_code> <(stepIndex+1)*10>`.
  const wscBlocks = [];
  try {
    const cftNumber = (ff.cft_number || '').toString().trim();
    if (cftNumber) {
      const master = await MasterCftModel.findByCftNumber(cftNumber);
      const wscList = parseWscCodesFromMaster(master);

      // Per-region VIN count from the same effective region (vin_region_id || country.region_id).
      const vinCountByRegion = new Map();
      for (const v of Array.isArray(allVinsForBlocks) ? allVinsForBlocks : []) {
        const rid = v.effective_region_id || v.vin_region_id || v.country_region_id || null;
        if (!rid) continue;
        const key = String(rid);
        vinCountByRegion.set(key, (vinCountByRegion.get(key) || 0) + 1);
      }

      for (const w of wscList) {
        const wscCode = String(w?.wsc_code || '').trim();
        if (!wscCode) continue;
        const regionId = w?.region_id ? String(w.region_id) : null;
        const regionCode = String(w?.region_code || w?.wsc_bucket_code || '').trim();
        const regionName = String(w?.region_name || '').trim();

        let countryNames = [];
        if (regionId) {
          try {
            countryNames = await FieldFixModel.getVinCountryNamesForWscRegions(fieldFixId, [regionId]);
          } catch {
            countryNames = [];
          }
        }
        const countriesLabel = (countryNames.length > 0 ? countryNames.join(', ') : regionName) || '';

        const blockProcedures = procedureRows.map((p, i) => ({
          step_number: p.step_number,
          description_text: p.description_text,
          labor_hours: p.labor_hours,
          part_number: p.part_number,
          mftbc_internal_order: `${wscCode} ${(i + 1) * 10}`,
        }));

        wscBlocks.push({
          wsc_code: wscCode,
          region_id: regionId,
          region_code: regionCode,
          region_name: regionName,
          countries_label: countriesLabel,
          classification,
          model: modelName,
          failure_description: failureDescription,
          dom_exp: deriveDomExpFromRegionCode(regionCode),
          vin_count: regionId ? (vinCountByRegion.get(regionId) || 0) : 0,
          warranty_distributor_no: warrantyDistributorNo,
          procedures: blockProcedures,
        });
      }
    }
  } catch {
    // If the multi-region lookup fails for any reason, fall back to a single-block render
    // by leaving wscBlocks empty; renderWorkOrderXlsx handles that case.
  }

  // CS regional documents are grouped by effective VIN region rather than WSC code.
  // When options.regionId is passed (the CS "Create and upload documents" flow), keep
  // only that released region so the generated cover letter/work order match the CS scope.
  const regionGroupMap = new Map();
  for (const v of Array.isArray(allVinsForBlocks) ? allVinsForBlocks : []) {
    const rid = v.effective_region_id || v.vin_region_id || v.country_region_id || null;
    if (!rid) continue;
    const key = String(rid);
    if (regionFilter && key !== regionFilter) continue;

    if (!regionGroupMap.has(key)) {
      regionGroupMap.set(key, {
        region_id: key,
        region_code: String(v.effective_region_code || v.vin_region_code || '').trim(),
        region_name: String(v.effective_region_name || v.vin_region_name || '').trim(),
        countries: new Set(),
        vin_count: 0,
      });
    }
    const group = regionGroupMap.get(key);
    group.vin_count += 1;
    const countryName = String(v.country_name || v.country_name_raw || '').trim();
    if (countryName) group.countries.add(countryName);
  }

  const regionBlocks = Array.from(regionGroupMap.values())
    .sort((a, b) => String(a.region_name || a.region_code).localeCompare(String(b.region_name || b.region_code)))
    .map((group) => {
      const countries = Array.from(group.countries).sort();
      const regionCode = String(group.region_code || '').trim();
      const regionName = String(group.region_name || '').trim();
      const orderPrefix = deriveRegionOrderPrefix(regionCode, regionName);
      const blockProcedures = procedureRows.map((p, i) => ({
        step_number: p.step_number,
        description_text: p.description_text,
        labor_hours: p.labor_hours,
        part_number: p.part_number,
        mftbc_internal_order: `${orderPrefix} ${(i + 1) * 10}`,
      }));

      return {
        region_id: group.region_id,
        region_code: regionCode,
        region_name: regionName,
        countries_label: (countries.length > 0 ? countries.join(', ') : regionName) || '',
        classification,
        model: modelName,
        failure_description: failureDescription,
        dom_exp: deriveDomExpFromRegionCode(regionCode),
        vin_count: group.vin_count,
        warranty_distributor_no: warrantyDistributorNo,
        region_order_prefix: orderPrefix,
        procedures: blockProcedures,
      };
    });

  const work_steps_formatted = procedureRows
    .map((p) => `${p.step_number}. ${p.description_text} — ${p.labor_hours} hr (Part: ${p.part_number})`)
    .join('\n');

  const revision_history_formatted = revisionRows
    .map((r) => `${r.role} / ${r.action} @ ${r.acted_at_display} — ${r.remarks} (${r.acted_by})`)
    .join('\n');

  const parts_formatted = partsLines
    .map((p) => `${p.part_number}: ${p.description} × ${p.quantity_per_vin} (${p.order_type})`)
    .join('\n');

  const letterDateSource = ff.qm_release_date || ff.target_end_date || new Date();
  const tr = treatmentFlags(ff);

  /** Effective timing line for the cover letter, mirroring DocumentPreview.tsx:
   *   "From the start/end of {Month YYYY} to the end of {Month YYYY}". */
  const effFromMy = fmtMonthYear(ff.qm_release_date) || '[Month, year]';
  const effToMy = fmtMonthYear(ff.target_end_date) || '[Month, year]';
  const cover_letter_effective_line = `From the start/end of ${effFromMy} to the end of ${effToMy}`;

  const coverLetterBlocks = regionFilter && regionBlocks.length > 0 ? regionBlocks : wscBlocks;

  /** Dedup'd list of country labels across the active cover-letter blocks for the "(N countries)" hint. */
  const countryLabelsSet = new Set();
  for (const b of coverLetterBlocks) {
    const lbl = String(b.countries_label || '').trim();
    if (!lbl) continue;
    for (const c of lbl.split(',').map((s) => s.trim()).filter(Boolean)) {
      countryLabelsSet.add(c);
    }
  }
  const cover_letter_countries = [...countryLabelsSet];

  /** Per-procedure warranty-claim rows: each step gets its own
   *  `mftbc_internal_order` derived from the first active block: WSC for QM,
   *  region code/name for CS regional documents. */
  const firstInternalOrderPrefix = regionFilter
    ? (regionBlocks[0]?.region_order_prefix || '')
    : (wscBlocks[0]?.wsc_code || '');
  const cover_letter_procedures = procedureRows.map((p, i) => ({
    step_number: p.step_number,
    description_text: p.description_text,
    labor_hours: p.labor_hours,
    part_number: p.part_number,
    mftbc_internal_order: firstInternalOrderPrefix ? `${firstInternalOrderPrefix} ${(i + 1) * 10}` : '',
  }));

  /** Heading line: "Notification - Service Campaign", "Notification - Recall Campaign", etc. */
  const campaignTypeRaw = String(ff.campaign_type || '').trim();
  const campaignTypeLabel =
    campaignTypeRaw.toLowerCase() === 'recall'
      ? 'Recall Campaign'
      : campaignTypeRaw.toLowerCase() === 'fix before registration'
        ? 'Fix Before Registration Campaign'
        : 'Service Campaign';
  const cover_letter_heading = `Notification - ${campaignTypeLabel}`;

  /** Cover letter recall template tags (see PLACEHOLDER_CONTRACT / Word template). */
  const coverLetter = {
    date: fmtDateDe(letterDateSource),
    reference_id: String(ff.ff_qm_code_number || ff.pqr_trp_number || '').trim(),
    recipient_to: String(ff.cover_letter_recipient || '').trim() || DEFAULT_COVER_LETTER_RECIPIENT,
    cft_no: (ff.cft_number || '').toString(),
    cft_team: (ff.cft_type || '').toString(),
    title: (ff.name || '').toString(),
    model: (ff.vehicle_model_name || '').toString() || '—',
    number_of_affected_vehicles: `Total: ${vinCount} units (subject to master data)`,
    affected_vehicles_summary: `Total: ${vinCount} units (subject to master data)`,
    failure_description: (ff.work_description || '').toString() || '—',
    effective_timing: fmtDateDe(ff.qm_release_date || ff.target_end_date),
    description_of_work: (ff.work_summary || '').toString() || '—',
    manufacturer_key:
      (ff.manufacturer_key || '').toString().trim() ||
      (ff.model_code || '').toString().trim() ||
      '—',
    ec_type_approval: String(ff.ec_type_approval || '').trim(),
    isDisposal: tr.isDisposal,
    isReturn: tr.isReturn,
    isOther: tr.isOther,
    is_disposal: tr.isDisposal,
    is_return: tr.isReturn,
    is_other: tr.isOther,
  };

  return {
    ...coverLetter,
    cover_letter_heading,
    cover_letter_effective_line,
    cover_letter_countries,
    cover_letter_procedures,
    cft_number: (ff.cft_number || '').toString(),
    campaign_title: (ff.name || '').toString(),
    campaign_type: (ff.campaign_type || '').toString(),
    model: (ff.vehicle_model_name || '').toString() || '—',
    vin_count: String(vinCount),
    work_description: (ff.work_description || '').toString() || '—',
    work_summary: (ff.work_summary || '').toString() || '—',
    wsc_code: wsc || '—',
    mftbc_accounting_order: (ff.mftbc_accounting_order || '').toString() || '—',
    labor_hours: Number(ff.labor_hours) || 0,
    qm_release_date: fmtDate(ff.qm_release_date),
    target_end_date: fmtDate(ff.target_end_date),
    effective_date: fmtDate(ff.qm_release_date) || fmtDate(ff.target_end_date),
    aggregate_name: (ff.aggregate_name || '').toString() || '—',
    sub_aggregate_name: (ff.sub_aggregate_name || '').toString() || '—',
    severity: (ff.severity || '').toString() || '—',
    qm_code: (ff.ff_qm_code_number || '').toString() || '—',
    kit_part_number: (ff.kit_part_number || '').toString() || '—',
    warranty_reference: warranty_reference || '—',
    region_name: (ff.region_name || '').toString() || '—',
    region_code: (ff.region_code || '').toString() || '—',
    version: (ff.version || '').toString() || '1.0',
    reason_for_return: (ff.reason_for_return || '').toString() || '',
    revision_remarks: (ff.revision_remarks || '').toString() || '',
    procedures: procedureRows,
    /** Per-WSC-region work order table blocks (used by renderWorkOrderXlsx). */
    wsc_blocks: wscBlocks,
    /** Per-effective-region blocks for CS regional cover letter / work order generation. */
    region_blocks: regionBlocks,
    revision_rows: revisionRows,
    parts_lines: partsLines,
    work_steps_formatted: work_steps_formatted || '—',
    revision_history_formatted: revision_history_formatted || '—',
    parts_formatted: parts_formatted || '—',
    /** Region-scoped generation flag for footers / watermarks */
    region_scoped: Boolean(regionFilter),
  };
}
