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
import { NotificationRecipientMasterModel } from '../../models/NotificationRecipientMasterModel.js';
import { query as dbQuery } from '../../config/database.js';
import { sqlCaseRegionCodeToWscBucket } from '../../utils/wscMarketBucket.js';

/**
 * QM work order blocks: WSC rows with VINs, plus macro-region rows that have VINs but no WSC on the CFT.
 * @param {Array<Record<string, unknown>>} wscBlocks
 * @param {Array<Record<string, unknown>>} regionBlocks
 */
export function buildQmWorkOrderBlocks(wscBlocks, regionBlocks) {
  const activeWsc = (Array.isArray(wscBlocks) ? wscBlocks : []).filter(
    (b) => Number(b.vin_count) > 0,
  );
  const coveredRegionIds = new Set(
    activeWsc.map((b) => b.region_id).filter(Boolean).map(String),
  );
  const orphanRegions = (Array.isArray(regionBlocks) ? regionBlocks : []).filter(
    (rb) =>
      Number(rb.vin_count) > 0 && rb.region_id && !coveredRegionIds.has(String(rb.region_id)),
  );
  return [...activeWsc, ...orphanRegions];
}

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
/**
 * Title under the Confidential box — e.g. "Service campaign notification".
 * @param {string} campaignType
 */
export function deriveCoverLetterHeading(campaignType) {
  const raw = String(campaignType || '').trim().toLowerCase();
  if (raw === 'recall') return 'Recall campaign notification';
  if (raw === 'fix before registration') return 'Fix before registration campaign notification';
  return 'Service campaign notification';
}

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

function formatNotificationRecipient(r) {
  const name = String(r?.name || '').trim();
  const email = String(r?.email || '').trim();
  return name || email;
}

/** CS cover letter To/From lines use email addresses only. */
function formatCsCoverLetterEmail(r) {
  return String(r?.email || '').trim();
}

/** CS cover letter "From" fallback when no non-primary emails are configured. */
function deriveCsFromName(signaturesIn, approvalHistory, csRoles) {
  const sigName = String(signaturesIn?.CS_APPROVER?.signed_by || '').trim();
  if (sigName) return sigName;

  const hist = Array.isArray(approvalHistory) ? approvalHistory : [];
  for (let i = hist.length - 1; i >= 0; i--) {
    const role = String(hist[i].role || '').toUpperCase();
    if (role.includes('CS HQ') || role.includes('CS_HQ') || role.includes('CS APPROVER')) {
      const name = String(hist[i].acted_by || '').trim();
      if (name) return name;
    }
  }

  const cfd = csRoles?.cfd_signoff?.[0];
  if (cfd) {
    const plain = String(cfd).replace(/\s*<[^>]+>\s*$/, '').trim();
    if (plain) return plain;
  }

  return String(process.env.CS_COVER_LETTER_FROM_NAME || '').trim();
}

/**
 * Map cs_cover_letter rows into To / From / Cc / Bcc lists (email-only).
 * Exported for unit tests.
 * @param {Array<Record<string, unknown>>} rows
 */
export function mapCsCoverLetterRecipients(rows) {
  const csRecipients = { to: [], from: [], cc: [], bcc: [] };
  const sorted = [...(rows || [])]
    .filter((r) => r.active !== false)
    .sort(
      (a, b) =>
        (Number(a.display_order) || 0) - (Number(b.display_order) || 0) ||
        String(a.email || '').localeCompare(String(b.email || '')),
    );
  for (const r of sorted) {
    if (r.category !== 'cs_cover_letter') continue;
    const entry = formatCsCoverLetterEmail(r);
    if (!entry) continue;
    if (r.recipient_type === 'cc') csRecipients.cc.push(entry);
    else if (r.recipient_type === 'bcc') csRecipients.bcc.push(entry);
    else if (r.is_primary === false) csRecipients.from.push(entry);
    else csRecipients.to.push(entry);
  }
  return csRecipients;
}

/**
 * @param {string} fieldFixId
 * @param {{
 *   regionId?: string | null,
 *   wscBucketId?: string | null,
 *   wscBucketCode?: string | null,
 *   wscBucketName?: string | null,
 *   includeVinList?: boolean,
 *   includeMarketName?: boolean,
 *   signatures?: Record<string, { image_b64?: string, signed_by?: string, signed_at?: string }>
 * }} [options]
 * @returns {Promise<Record<string, unknown>>}
 */
export async function buildFieldFixDocumentContext(fieldFixId, options = {}) {
  const regionFilter = options.regionId ? String(options.regionId) : null;
  const wscBucketFilter = options.wscBucketId ? String(options.wscBucketId) : null;
  const wscBucketCode = options.wscBucketCode ? String(options.wscBucketCode) : null;
  const wscBucketName = options.wscBucketName ? String(options.wscBucketName) : null;
  // CS cover letter document preferences (checkboxes on the CS detail screen).
  // Default false so the VIN table only appears when explicitly opted in.
  const includeVinList = options.includeVinList === true;
  const includeMarketName = options.includeMarketName === true;
  const signaturesIn =
    options.signatures && typeof options.signatures === 'object' ? options.signatures : {};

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

  // Resolve per-VIN WSC market bucket id (needed for QM scope filtering and
  // defense-in-depth cross-region leakage prevention). Done once via a single
  // batched query rather than per-row to keep this O(1).
  const vinIds = vins.map((v) => v.id).filter(Boolean);
  /** @type {Map<string, { wsc_bucket_id: string, bucket_code: string, bucket_name: string }>} */
  const vinBucketMap = new Map();
  if (vinIds.length > 0) {
    try {
      const res = await dbQuery(
        `
        SELECT fv.id AS ffv_id,
               b.id AS wsc_bucket_id,
               b.code AS bucket_code,
               b.name AS bucket_name
        FROM field_fix_vins fv
        LEFT JOIN vins vm ON UPPER(TRIM(vm.vin)) = UPPER(TRIM(fv.vin))
        LEFT JOIN countries c ON c.id = COALESCE(fv.country_id, vm.country_id)
        LEFT JOIN regions reg_eff ON reg_eff.id = COALESCE(fv.vin_region_id, c.region_id)
        LEFT JOIN wsc_market_buckets b_direct ON b_direct.id = c.wsc_market_bucket_id
        LEFT JOIN wsc_market_buckets b ON b.id = COALESCE(
          b_direct.id,
          (SELECT wb.id FROM wsc_market_buckets wb
           WHERE wb.code = (${sqlCaseRegionCodeToWscBucket('reg_eff.code')})
           LIMIT 1)
        )
        WHERE fv.id = ANY($1::uuid[])
        `,
        [vinIds],
      );
      for (const r of res.rows || []) {
        if (!r.ffv_id) continue;
        vinBucketMap.set(String(r.ffv_id), {
          wsc_bucket_id: r.wsc_bucket_id || null,
          bucket_code: r.bucket_code || null,
          bucket_name: r.bucket_name || null,
        });
      }
    } catch {
      // If wsc_market_buckets join fails, leave map empty; filters will be permissive.
    }
  }

  if (regionFilter) {
    vins = vins.filter((v) => {
      const rid = v.effective_region_id || v.vin_region_id || v.country_region_id || null;
      return rid && String(rid) === regionFilter;
    });
  }

  if (wscBucketFilter) {
    vins = vins.filter((v) => {
      const b = vinBucketMap.get(String(v.id));
      return b && b.wsc_bucket_id && String(b.wsc_bucket_id) === wscBucketFilter;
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

  const vinCount =
    regionFilter || wscBucketFilter
      ? vins.length
      : Number(ff.total_vins) || vins.length;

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
  let allVinsForBlocks = await FieldFixModel.getVins(fieldFixId);
  // When a single WSC bucket is requested, restrict block-building to its VINs
  // so per-WSC-bucket QM work orders isolate correctly.
  if (wscBucketFilter && vinBucketMap.size > 0) {
    allVinsForBlocks = allVinsForBlocks.filter((v) => {
      const b = vinBucketMap.get(String(v.id));
      return b && b.wsc_bucket_id && String(b.wsc_bucket_id) === wscBucketFilter;
    });
  }
  const classification = (ff.campaign_type || '').toString() || 'Service Campaign';
  const modelName = (ff.vehicle_model_name || '').toString() || '';
  const failureDescription =
    (ff.work_description || '').toString().trim() ||
    (ff.work_summary || '').toString().trim() ||
    '';
  /** Code Gen accounting order → work order column "MFTBC Internal Order" (renderWorkOrderXlsx col H). */
  const warrantyDistributorNo = (ff.mftbc_accounting_order || '').toString();

  // Multi-region work order: build one block per WSC code linked to ff.cft_number.
  // Per procedure row, `mftbc_internal_order` = `<wsc_code> <(step+1)*10>` → work order
  // column "Distributor warranty order No." (renderWorkOrderXlsx col I).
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

  const regionBlocksUnsorted = Array.from(regionGroupMap.values());
  const regionBlocks = regionBlocksUnsorted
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

  const workOrderBlocks = regionFilter
    ? regionBlocks
    : buildQmWorkOrderBlocks(wscBlocks, regionBlocks);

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

  // CS-specific recipients (region-scoped only). Pull from configurable master
  // so emails are never hardcoded in templates.
  let csRecipients = { to: [], from: [], cc: [], bcc: [] };
  let csRoles = { rc_market_manager: '', rc_managers: [], cfd_signoff: [] };
  if (regionFilter) {
    try {
      const rows = await NotificationRecipientMasterModel.resolveForRegion(regionFilter, {
        categories: ['cs_cover_letter', 'rc_market_manager', 'rc_managers', 'cfd_signoff'],
      });
      csRecipients = mapCsCoverLetterRecipients(rows);
      for (const r of rows) {
        if (!r.active) continue;
        if (r.category === 'cs_cover_letter') {
          continue;
        } else if (r.category === 'rc_market_manager') {
          if (!csRoles.rc_market_manager) {
            csRoles.rc_market_manager = formatNotificationRecipient(r);
          }
        } else if (r.category === 'rc_managers') {
          csRoles.rc_managers.push(formatNotificationRecipient(r));
        } else if (r.category === 'cfd_signoff') {
          csRoles.cfd_signoff.push(formatNotificationRecipient(r));
        }
      }
    } catch {
      // Recipient master may not be seeded yet; renderers handle empty strings.
    }
  }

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

  /**
   * Compact country-count label for the cover letter "Number of affected vehicles" cell.
   * Mirrors the reference doc's "(26 countries)" suffix; falls back to the empty string
   * when no countries are resolved so the sentence reads "Total: N units See attachment 1".
   */
  const cover_letter_country_label = countryLabelsSet.size > 0
    ? `(${countryLabelsSet.size} ${countryLabelsSet.size === 1 ? 'country' : 'countries'})`
    : '';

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

  const campaignTypeRaw = String(ff.campaign_type || '').trim();
  const campaignTypeLabel =
    campaignTypeRaw.toLowerCase() === 'recall'
      ? 'Recall Campaign'
      : campaignTypeRaw.toLowerCase() === 'fix before registration'
        ? 'Fix Before Registration Campaign'
        : 'Service Campaign';
  const cover_letter_heading = deriveCoverLetterHeading(campaignTypeRaw);

  /** Cover-letter date in the DD.MM.YYYY format the reference doc uses. */
  const cover_letter_date = fmtDateDe(letterDateSource);

  const csRegionBlock = regionFilter && regionBlocks.length > 0 ? regionBlocks[0] : null;
  const cs_region_name = String(
    csRegionBlock?.region_name || csRegionBlock?.countries_label?.split(',')[0]?.trim() || ff.region_name || '',
  ).trim();

  const cs_vin_rows = vins.map((v, i) => ({
    no: String(i + 1),
    vehicle_type: String(v.vehicle_type || v.type || v.model_code || '').trim(),
    vin: String(v.vin || '').trim(),
    production_date: v.production_date ? fmtDate(v.production_date) : '',
    country: String(v.country_name || v.country || '').trim(),
  }));

  const cs_subject_part = String(
    ff.sub_aggregate_name || ff.aggregate_name || procedureRows[0]?.part_number || '',
  ).trim() || '—';
  const cs_subject_ref = String(ff.cft_number || ff.ff_qm_code_number || ff.pqr_trp_number || '').trim();
  const cs_from_name =
    csRecipients.from.length > 0
      ? csRecipients.from.join('\n')
      : deriveCsFromName(signaturesIn, approvalHistory, csRoles);
  const cs_opening_paragraph =
    `Regarding captioned matter, we, Mitsubishi Fuso Truck and Bus Corporation (MFTBC) decided to implement the ${campaignTypeLabel.toLowerCase()}`;

  /** Cover letter recall template tags (see PLACEHOLDER_CONTRACT / Word template). */
  const coverLetter = {
    date: cover_letter_date,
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
    cover_letter_date,
    cover_letter_country_label,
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
    region_name: cs_region_name || (ff.region_name || '').toString() || '—',
    region_code: (ff.region_code || '').toString() || '—',
    version: (ff.version || '').toString() || '1.0',
    reason_for_return: (ff.reason_for_return || '').toString() || '',
    revision_remarks: (ff.revision_remarks || '').toString() || '',
    procedures: procedureRows,
    /** Per-WSC-region work order table blocks (full CFT WSC list; legacy). */
    wsc_blocks: wscBlocks,
    /** VIN-driven QM work order blocks (non-empty WSC rows + orphan macro regions). */
    work_order_blocks: workOrderBlocks,
    /** Per-effective-region blocks for CS regional cover letter / work order generation. */
    region_blocks: regionBlocks,
    revision_rows: revisionRows,
    parts_lines: partsLines,
    work_steps_formatted: work_steps_formatted || '—',
    revision_history_formatted: revision_history_formatted || '—',
    parts_formatted: parts_formatted || '—',
    /** Region-scoped generation flag for footers / watermarks */
    region_scoped: Boolean(regionFilter),
    /** WSC-bucket-scoped generation flag (QM per-bucket isolation) */
    wsc_bucket_scoped: Boolean(wscBucketFilter),
    wsc_bucket_id: wscBucketFilter,
    wsc_bucket_code: wscBucketCode,
    wsc_bucket_name: wscBucketName,
    /**
     * Signatures keyed by slot (QMM_L3 / QMM_L4 / PST_L4 / FA_STAFF).
     * Renderers receive base64 PNG strings via docxtemplater-image-module-free.
     * Slots without a signature simply skip the image tag.
     */
    signatures: {
      QMM_L3: signaturesIn.QMM_L3 || null,
      QMM_L4: signaturesIn.QMM_L4 || null,
      PST_L4: signaturesIn.PST_L4 || null,
      FA_STAFF: signaturesIn.FA_STAFF || null,
      CS_APPROVER: signaturesIn.CS_APPROVER || null,
    },
    /** Map of FF VIN id -> { wsc_bucket_id, bucket_code, bucket_name }. Defense-in-depth: */
    /** lets renderers double-check no cross-bucket leakage when producing per-bucket tables. */
    vin_bucket_map: Object.fromEntries(vinBucketMap),
    /** CS-flow recipients pulled from notification_recipient_master (region-scoped). */
    recipients_to: csRecipients.to.join('\n'),
    recipients_cc: csRecipients.cc.join('\n'),
    recipients_bcc: csRecipients.bcc.join('; '),
    rc_market_manager: csRoles.rc_market_manager || '',
    rc_managers: csRoles.rc_managers.join('; '),
    cfd_signoff: csRoles.cfd_signoff.join('; '),
    cfd_number: String(ff.ff_qm_code_number || ff.cft_number || '').trim(),
    notification_type: campaignTypeLabel,
    /** CS KTB notification letter (C00985 reference layout). */
    cs_from_name,
    cs_subject_part,
    cs_subject_ref,
    cs_opening_paragraph,
    cs_vin_rows,
    /** Document-preference flags from the CS detail screen (gate template sections). */
    show_cs_vin_list: includeVinList,
    cs_include_market_name: includeMarketName,
    title: (ff.name || '').toString(),
    failure_description: (ff.work_description || '').toString() || '—',
  };
}
