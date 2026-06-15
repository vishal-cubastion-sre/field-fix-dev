import { FieldFixModel } from '../models/FieldFixModel.js';
import { FieldFixDocumentModel } from '../models/FieldFixDocumentModel.js';
import pool, { query } from '../config/database.js';
import { matchCountryFromRows, resolveWscForVinSync } from './wscResolutionService.js';
import { buildFalconFieldFixCode } from '../utils/falconFieldFixCode.js';
import XLSX from 'xlsx';
import { VinModel } from '../models/VinModel.js';
import {
  isAzureBlobConfigured,
  getFieldFixContainerName,
  uploadBlobBuffer,
  deleteBlobIfExists,
  sanitizeBlobFileName,
} from './AzureBlobStorageService.js';
import { createLogger } from '../utils/logger.js';
import { FieldFixVersionSnapshotService } from './FieldFixVersionSnapshotService.js';
import { normalizeCampaignTypeForDb } from '../utils/campaignType.js';

const log = createLogger('FieldFixService');

async function captureVersionSnapshotsSafe(fieldFixId, actingUser, { onCreate = false } = {}) {
  try {
    if (onCreate) {
      await FieldFixVersionSnapshotService.captureOriginalVersion(fieldFixId, actingUser);
    } else {
      await FieldFixVersionSnapshotService.maybeCaptureAfterLatestApproval(fieldFixId, actingUser);
    }
  } catch (err) {
    log.warn('Field fix version snapshot capture failed', {
      fieldFixId,
      message: err?.message,
    });
  }
}
import { loadFieldFixTemplateBuffer } from './fieldFixTemplateLoader.js';
import { ensureStyledWorkOrderTemplate } from './documentGeneration/referenceWorkOrderTemplate.js';
import { buildFieldFixDocumentContext } from './documentGeneration/fieldFixDocumentContext.js';
import { renderDocxTemplate } from './documentGeneration/renderDocxTemplate.js';
import { renderCoverLetterDocx } from './documentGeneration/renderCoverLetterDocx.js';
import { renderWorkOrderXlsx } from './documentGeneration/renderWorkOrderXlsx.js';
import {
  getQmCoverLetterTemplateConfig,
  getQmWorkOrderTemplateConfig,
  getCsCoverLetterTemplateConfig,
  getCsWorkOrderTemplateConfig,
} from './documentGeneration/templateRegistry.js';
import { persistGeneratedFieldFixDocument } from './documentGeneration/persistGeneratedFieldFixDocument.js';
import { NotificationModel } from '../models/NotificationModel.js';
import { emitToUsers } from '../realtime/notificationSocket.js';
import {
  buildLocalizedBellRows,
  sendBellEmailsForPrefs,
  sendEnglishEmailOnly,
} from './bellNotificationEmail.js';
import {
  sendForEvent,
  sendForWorkflowHandoff,
} from './FieldFixEmailService.js';
import { parseExternalEmailList, findUsersByNormalizedEmails } from '../utils/manualEmailRecipients.js';
import {
  syncFieldFixesToFalcon as falconSyncFieldFixes,
  syncFieldFixToFalcon as falconSyncFieldFix,
  syncFieldFixToFalconByPreviewRows as falconSyncByPreviewRows,
  validateVinsWithFalcon as falconValidateVins,
  isFalconApiConfigured,
} from './FalconApiService.js';
import { attachFalconSyncFields, attachFalconSyncFieldsList } from '../utils/falconSyncFields.js';
import {
  buildDashboardFilters,
  buildSearchFilter,
  buildTabCountsSelectSql,
  buildViewFilter,
  mergeListFilters,
} from './fieldFixListQuery.js';
import { SignatureService } from './SignatureService.js';
import * as DocumentOrchestrator from './documentGeneration/DocumentOrchestrator.js';
import { resolveQmScopes } from './documentGeneration/RegionWscRuleEngine.js';

const TECH_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
const TECH_UPLOAD_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

const VIN_LIST_UPLOAD_MAX_BYTES = 15 * 1024 * 1024;
const VIN_LIST_UPLOAD_MIMES = new Set([
  'text/csv',
  'text/plain',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/octet-stream',
]);

function csvEscapeCell(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Single "Country" column: master name, else upload raw name, else codes (matches UI fallbacks). */
function vinExportCountryDisplay(r) {
  const tryTrim = (v) => (v != null && String(v).trim() !== '' ? String(v).trim() : '');
  return (
    tryTrim(r.country_name) ||
    tryTrim(r.country_name_raw) ||
    tryTrim(r.country_code) ||
    tryTrim(r.country_code_raw) ||
    ''
  );
}

/** UI "Type" parity: vehicle_type when set, else merged model_name from getVins. */
function vinExportTypeColumn(r) {
  const vt = r.vehicle_type != null ? String(r.vehicle_type).trim() : '';
  if (vt) return vt;
  const mn = r.model_name != null ? String(r.model_name).trim() : '';
  return mn || '';
}

function vinExportProductionDate(r) {
  const d = r.production_date;
  if (d == null || d === '') return '';
  if (d instanceof Date && !Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  const s = String(d);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return s;
}

/** Resolved region label for exports (aligned with validated CSV `region_name`). */
function vinExportRegionDisplay(r) {
  const tryTrim = (v) => (v != null && String(v).trim() !== '' ? String(v).trim() : '');
  return tryTrim(r.effective_region_name) || tryTrim(r.vin_region_name) || '';
}

/** Pinned column order for generated VIN list XLSX (SheetJS `header` option). */
const VIN_LIST_XLSX_HEADERS = [
  'VIN',
  'Type',
  'Production Date',
  'Region',
  'Country',
  'Status',
  'Labor Hours',
  'Target Date',
];

/** Same 17-char rule as Create Field Fix UI (no I, O, Q). Master table optional. */
const VIN_FORMAT_REGEX = /^[A-HJ-NPR-Z0-9]{17}$/;

function formatInvalidVinsFromList(vins) {
  const cleaned = Array.from(
    new Set((Array.isArray(vins) ? vins : []).map((v) => String(v || '').trim().toUpperCase()).filter(Boolean))
  );
  return cleaned.filter((v) => !VIN_FORMAT_REGEX.test(v));
}

function getInitialApprovalStatus(status) {
  if (status === 'pending_fa_staff') {
    return 'pending_pst_l4';
  }
  return status;
}

/** Cover-letter slot for QM Creator auto-approved FA Staff step (step 1). */
const CREATOR_SUBMIT_SIGNATURE_SLOT = 'FA_STAFF';

async function loadCountryRows(client = null) {
  const q = client ? client.query.bind(client) : query;
  const r = await q(`
    SELECT c.id, c.code, c.name, c.region_id, c.wsc_market_bucket_id, wb.code AS wsc_market_bucket_code
    FROM countries c
    LEFT JOIN wsc_market_buckets wb ON wb.id = c.wsc_market_bucket_id
  `);
  return r.rows || [];
}

function buildCountryByIdMap(countryRows) {
  return new Map((countryRows || []).map((r) => [String(r.id), r]));
}

/**
 * @param {Array<{ vin: string, country_name?: string|null, bucket_code?: string|null }>} details
 */
export function formatUnmappedVinError(details) {
  if (!Array.isArray(details) || details.length === 0) {
    return 'Unmapped VINs (country not covered by selected WSC codes)';
  }
  const parts = details.slice(0, 5).map((d) => {
    const country = d.country_name || 'Unknown country';
    const bucket = d.bucket_code ? ` → bucket ${d.bucket_code}` : '';
    return `${d.vin} (${country}${bucket})`;
  });
  const suffix = details.length > 5 ? '...' : '';
  return `Unmapped VINs (country not covered by selected WSC codes): ${parts.join(', ')}${suffix}`;
}

function resolveVinCountryContext(uploadLookup, master, countryById) {
  let countryId = null;
  let countryRegionId = null;
  let countryMarketBucketId = null;
  let countryMarketBucketCode = null;

  if (uploadLookup) {
    countryId = uploadLookup.id;
    countryRegionId = uploadLookup.region_id;
    countryMarketBucketId = uploadLookup.wsc_market_bucket_id ?? null;
    countryMarketBucketCode = uploadLookup.wsc_market_bucket_code ?? null;
  } else if (master?.country_id) {
    countryId = master.country_id;
    countryRegionId = master.region_id;
    const row = countryById?.get(String(master.country_id));
    if (row) {
      countryMarketBucketId = row.wsc_market_bucket_id ?? null;
      countryMarketBucketCode = row.wsc_market_bucket_code ?? null;
    }
  }

  return { countryId, countryRegionId, countryMarketBucketId, countryMarketBucketCode };
}

function strTrimVinMeta(v) {
  if (v == null) return '';
  const s = String(v).trim();
  if (s === '' || s === '—') return '';
  return s;
}

function firstNonEmptyVinMeta(...vals) {
  for (const v of vals) {
    const t = strTrimVinMeta(v);
    if (t) return t;
  }
  return null;
}

/**
 * Per procedure: structured rows from vinDetailByProcedure, else plain strings from vinByProcedure.
 */
function normalizeVinEntriesForProcedure(proc, stepNo, vinDetailByProcedure, vinByProcedure) {
  const key = proc.id;
  const details =
    vinDetailByProcedure?.[key] ??
    vinDetailByProcedure?.[String(stepNo)] ??
    null;

  if (Array.isArray(details) && details.length > 0) {
    return details.map((d) => ({
      vin: String(d.vin || d.VIN || '').trim().toUpperCase(),
      countryCode: d.countryCode ?? d.country_code,
      countryName: d.countryName ?? d.country_name ?? d.country,
      model_name: d.model_name ?? d.modelName ?? null,
      vehicle_type: d.vehicle_type ?? d.vehicleType ?? d.type ?? null,
      type: d.type ?? null,
      production_date: d.production_date ?? d.productionDate ?? null
    }));
  }

  const list = vinByProcedure?.[key] ?? vinByProcedure?.[String(stepNo)] ?? [];
  return (Array.isArray(list) ? list : []).map((raw) => ({
    vin: typeof raw === 'string' || typeof raw === 'number' ? String(raw).trim().toUpperCase() : '',
    countryCode: null,
    countryName: null,
    model_name: null,
    vehicle_type: null,
    type: null,
    production_date: null
  }));
}

async function buildConsolidatedVinRowsForPersistence({
  procedures,
  wscCodes,
  vinDetailByProcedure,
  vinByProcedure,
  fieldFixData,
  client,
}) {
  const countryRows = await loadCountryRows(client);
  const countryById = buildCountryByIdMap(countryRows);
  const allVinStrings = new Set();
  (Array.isArray(procedures) ? procedures : []).forEach((proc, idx) => {
    const stepNo = idx + 1;
    normalizeVinEntriesForProcedure(proc, stepNo, vinDetailByProcedure, vinByProcedure).forEach((e) => {
      if (e.vin) allVinStrings.add(e.vin);
    });
  });

  const { valid: masterRows } = await VinModel.validateVins([...allVinStrings]);
  const masterMap = new Map(masterRows.map((r) => [String(r.vin).toUpperCase(), r]));

  const byVin = new Map();

  (Array.isArray(procedures) ? procedures : []).forEach((proc, idx) => {
    const stepNo = idx + 1;
    const entries = normalizeVinEntriesForProcedure(proc, stepNo, vinDetailByProcedure, vinByProcedure);
    entries.forEach((item) => {
      if (!item.vin || !VIN_FORMAT_REGEX.test(item.vin)) return;
      const master = masterMap.get(item.vin);
      const uploadLookup = matchCountryFromRows(countryRows, {
        countryCode: item.countryCode,
        countryName: item.countryName,
      });
      const { countryId, countryRegionId, countryMarketBucketId, countryMarketBucketCode } =
        resolveVinCountryContext(uploadLookup, master, countryById);
      const res = resolveWscForVinSync(
        { countryId, countryRegionId, countryMarketBucketId, countryMarketBucketCode },
        wscCodes
      );
      const prev = byVin.get(item.vin);
      const modelName = firstNonEmptyVinMeta(item.model_name, master?.model_name);
      const vehicleType = firstNonEmptyVinMeta(item.vehicle_type, item.type, modelName);
      const production_date =
        item.production_date != null && String(item.production_date).trim() !== ''
          ? item.production_date
          : master?.production_date ?? null;
      if (!prev || stepNo >= (prev.step_number || 0)) {
        byVin.set(item.vin, {
          vin: item.vin,
          step_number: stepNo,
          country_id: countryId,
          country_code_raw: item.countryCode != null ? String(item.countryCode) : null,
          country_name_raw: item.countryName != null ? String(item.countryName) : null,
          resolved_wsc_code: res.resolved_wsc_code,
          resolution_source: res.resolution_source,
          vin_region_id: res.vin_region_id,
          status: 'pending',
          model_name: modelName,
          vehicle_type: vehicleType,
          production_date
        });
      }
    });
  });

  return [...byVin.values()];
}

/**
 * Create/update API bodies from the UI use camelCase; FieldFixModel expects snake_case DB columns.
 * Without this, description, CFT fields, accounting order, work summary, etc. are dropped on INSERT.
 */
async function tryPersistGeneratedDocument({
  fieldFixId,
  docType,
  buffer,
  contentType,
  downloadFileName,
  user,
  regionId,
}) {
  try {
    const base = String(downloadFileName || '').replace(/\.[^.]+$/i, '') || docType;
    const meta = await persistGeneratedFieldFixDocument({
      fieldFixId,
      docType,
      buffer,
      contentType,
      downloadBaseName: base,
      user: user ?? null,
      regionId: regionId ?? null,
    });
    log.info('Generated document persisted', {
      docType,
      localPath: meta.localRelativeFromBackend,
      blobPath: meta.blobPath || undefined,
    });
    return meta;
  } catch (e) {
    log.error('Persist generated document failed', { err: e, docType });
    return null;
  }
}

function normalizeFieldFixPayload(input) {
  if (!input || typeof input !== 'object') return input;
  const d = { ...input };

  const setIf = (snake, camel) => {
    if (d[snake] !== undefined) return;
    if (camel in d) d[snake] = d[camel];
  };

  setIf('work_description', 'description');
  setIf('work_summary', 'workSummary');
  setIf('cft_number', 'cftNumber');
  setIf('cft_type', 'cftTeam');
  setIf('mftbc_accounting_order', 'mftbcAccountingOrder');
  setIf('kit_part_number', 'kitPartNumber');
  setIf('pqr_trp_number', 'pqrTrpNumber');
  setIf('manufacturer_key', 'manufacturerKey');
  setIf('qm_release_date', 'qmReleaseDate');
  setIf('target_end_date', 'targetEndDate');
  setIf('ff_qm_code_number', 'ffQmCodeNumber');
  setIf('region_id', 'regionId');
  setIf('vehicle_model_id', 'vehicleModelId');
  setIf('aggregate_id', 'aggregateId');
  setIf('sub_aggregate_id', 'subAggregateId');
  setIf('campaign_type', 'campaignType');
  if (d.labor_hours === undefined && 'laborHours' in d) d.labor_hours = d.laborHours;
  if (d.budget_allocated === undefined && 'budgetAllocated' in d) d.budget_allocated = d.budgetAllocated;
  if (d.total_vins === undefined && 'totalVINs' in d) d.total_vins = d.totalVINs;
  if (d.parts_not_applicable === undefined && 'partsNotApplicable' in d) d.parts_not_applicable = d.partsNotApplicable;
  setIf('cs_approver_signed_off', 'csApproverSignedOff');
  if (d.cs_overrides === undefined && 'csOverrides' in d) d.cs_overrides = d.csOverrides;
  if (d.gd_release_countries === undefined && 'gdReleaseCountries' in d) {
    d.gd_release_countries = d.gdReleaseCountries;
  }
  if (d.gd_release_external_emails === undefined && 'gdReleaseExternalEmails' in d) {
    d.gd_release_external_emails = d.gdReleaseExternalEmails;
  }

  setIf('vehicle_scope_category', 'vehicleCategory');
  setIf('treatment_of_parts', 'treatmentOfParts');
  setIf('planned_jimuhi_cost', 'jimuhiCost');
  if (d.vin_validation_state === undefined && 'vinValidationState' in d) {
    d.vin_validation_state = d.vinValidationState;
  }

  if (d.campaign_type !== undefined && d.campaign_type !== null && d.campaign_type !== '') {
    d.campaign_type = normalizeCampaignTypeForDb(d.campaign_type);
  } else if (d.campaignType !== undefined && d.campaignType !== null && d.campaignType !== '') {
    d.campaign_type = normalizeCampaignTypeForDb(d.campaignType);
  }

  return d;
}

function userHasRoleCode(user, code) {
  return Boolean(user?.roles?.some((r) => r.code === code));
}

/** QM campaign editor / re-release (matches frontend CREATOR_QM → "creator"). */
function userHasCreatorQmRole(user) {
  return userHasRoleCode(user, 'CREATOR_QM');
}

/** Re-release UI can show for mapped "creator" while JWT lists only created_by; allow owner match. */
function userCanReReleaseReturnedFieldFix(user, fieldFixRow) {
  if (!user) return false;
  if (userHasCreatorQmRole(user)) return true;
  if (user.id != null && fieldFixRow?.created_by != null) {
    return Number(user.id) === Number(fieldFixRow.created_by);
  }
  return false;
}

function isReturnedHistoryAction(h) {
  return String(h?.action || '').toLowerCase() === 'returned';
}

function pickLatestHistoryByTime(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return rows.reduce((best, h) => {
    const ta = new Date(h.acted_at || h.created_at || 0).getTime();
    const tb = new Date(best.acted_at || best.created_at || 0).getTime();
    return ta >= tb ? h : best;
  });
}

/**
 * Latest `returned` row for direct re-release. If any QM-chain returns exist (steps 1–4), uses the
 * latest among those only — so a later CS-HQ / CS Approver return (5–6) does not steal routing from
 * the QM stage the creator expects (e.g. back to QM L3).
 */
function findLatestReturnForDirectRelease(historyRows) {
  const returns = (Array.isArray(historyRows) ? historyRows : []).filter(isReturnedHistoryAction);
  if (returns.length === 0) return null;
  const qmReturns = returns.filter((h) => {
    const s = Number(h.step);
    return Number.isFinite(s) && s >= 1 && s <= 4;
  });
  const pool = qmReturns.length > 0 ? qmReturns : returns;
  return pickLatestHistoryByTime(pool);
}

function isRcPortalUser(user) {
  return Boolean(user && (userHasRoleCode(user, 'RC_USER') || userHasRoleCode(user, 'RC')));
}

function isGdPortalUser(user) {
  return Boolean(user && (userHasRoleCode(user, 'GD_USER') || userHasRoleCode(user, 'GD')));
}

function isDualRcGdPortalUser(user) {
  return isRcPortalUser(user) && isGdPortalUser(user);
}

/** When user holds both RC and GD roles, honor active portal (`ro` | `gd`). */
function effectivePortalBranch(user, portalRoleParam = null) {
  const portal = portalRoleFromUser(user, portalRoleParam);
  if (isDualRcGdPortalUser(user)) {
    if (portal === 'gd') return 'gd';
    if (portal === 'ro') return 'ro';
    return 'ro';
  }
  if (isRcPortalUser(user)) return 'ro';
  if (isGdPortalUser(user)) return 'gd';
  return portal;
}

/** Mirrors frontend deriveUserRole for list view filters. */
function portalRoleFromUser(user, portalRoleParam = null) {
  if (portalRoleParam && String(portalRoleParam).trim()) {
    return String(portalRoleParam).trim().toLowerCase();
  }
  if (!user?.roles?.length) return 'creator';
  const code = String(user.roles[0]?.code || '')
    .toUpperCase()
    .replace(/\s+/g, '_');
  const map = {
    ADMIN: 'admin',
    CREATOR_QM: 'creator',
    PST_L4_APPROVER: 'pst_l4',
    QM_L4_APPROVER: 'qm_l4',
    QM_L3_APPROVER: 'qm_l3',
    CS_HQ_USER: 'cshq',
    CS_APPROVER: 'cs_approver',
    RC_USER: 'ro',
    GD_USER: 'gd',
    FIELD_FIX_VIEWER: 'creator',
    APPROVER_L4: 'qm_l4',
    CSHQ: 'cshq',
    RC: 'ro',
    GD: 'gd',
    READ_ONLY: 'creator',
  };
  return map[code] ?? 'creator';
}

/** Labels from `user.country` JSON (user_countries), lowercased for matching. */
function gdCountryLabelsFromUser(user) {
  const raw = user?.country;
  const arr = Array.isArray(raw) ? raw : raw != null ? [raw] : [];
  return arr.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean);
}

function filterVinsForClientScope(
  vins,
  { rcRegionId = null, rcRegionIds = null, gdCountry = null } = {}
) {
  let rows = Array.isArray(vins) ? [...vins] : [];
  // Prefer the resolved WSC region UUID list; this is what guarantees that an
  // RO scope like "Asia Pacific" maps to the actual WSC regions that the user
  // is allowed to see (e.g. only Taiwan, never Turkey).
  if (Array.isArray(rcRegionIds) && rcRegionIds.length > 0) {
    const allowed = new Set(rcRegionIds.map((id) => String(id || '').trim()).filter(Boolean));
    if (allowed.size > 0) {
      rows = rows.filter((v) => allowed.has(String(v.effective_region_id || '')));
    } else {
      rows = [];
    }
  } else if (rcRegionId) {
    const rid = String(rcRegionId);
    rows = rows.filter((v) => String(v.effective_region_id || '') === rid);
  }
  if (gdCountry) {
    const g = String(gdCountry).trim().toLowerCase();
    if (g) {
      rows = rows.filter((v) => {
        const n = (v.country_name || '').toString().trim().toLowerCase();
        const code = (v.country_code || '').toString().trim().toLowerCase();
        const raw = (v.country_name_raw || '').toString().trim().toLowerCase();
        const rawc = (v.country_code_raw || '').toString().trim().toLowerCase();
        return n === g || code === g || raw === g || rawc === g;
      });
    }
  }
  return rows;
}

function vinMatchesAnyGdLabel(v, labelsLower) {
  const n = (v.country_name || '').toString().trim().toLowerCase();
  const code = (v.country_code || '').toString().trim().toLowerCase();
  const raw = (v.country_name_raw || '').toString().trim().toLowerCase();
  const rawc = (v.country_code_raw || '').toString().trim().toLowerCase();
  return labelsLower.some((g) => n === g || code === g || raw === g || rawc === g);
}

function filterVinsToGdLabels(vins, labelsLower) {
  if (!labelsLower.length) return vins;
  return (Array.isArray(vins) ? vins : []).filter((v) => vinMatchesAnyGdLabel(v, labelsLower));
}

/**
 * Collect all legacy + current region assignment hints from a user payload.
 * Old RO/RC accounts may have only `user.region` (string) or legacy id fields,
 * not the modern `user.regions` array, so we union all possible sources and
 * dedupe before resolving them to WSC `regions.id` UUIDs.
 */
function collectUserRegionHints(user) {
  if (!user) return [];
  const hints = [];
  if (Array.isArray(user.regions)) {
    for (const r of user.regions) hints.push(r);
  }
  if (user.region != null) hints.push(user.region);
  const legacyKeys = ['rc_region_id', 'ro_region_id', 'region_id', 'rcRegionId', 'roRegionId', 'regionId'];
  for (const key of legacyKeys) {
    if (user[key] != null) hints.push(user[key]);
  }
  const seen = new Set();
  const out = [];
  for (const h of hints) {
    const s = h == null ? '' : String(h).trim();
    if (!s) continue;
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

/** Admin-assigned gd region center names → distinct WSC `regions.id` UUIDs. */
async function resolveAssignedRcRegionIds(user) {
  const assigned = collectUserRegionHints(user);
  const all = new Set();
  for (const name of assigned) {
    const ids = await FieldFixModel.resolveRcRegionParamToIds(name);
    ids.forEach((id) => all.add(id));
  }
  return [...all];
}

function actedByName(user) {
  return user?.name || user?.email || null;
}

export class FieldFixService {
  static async checkNameExists(name) {
    return await FieldFixModel.checkNameExists(name);
  }

  /**
   * QM Creator must have an active profile signature before entering the approval chain.
   * Draft saves are not subject to this check.
   */
  static async assertCreatorProfileSignatureForSubmit(actingUser) {
    const userId = actingUser?.id;
    if (!userId) {
      const err = new Error('You must be signed in to submit a field fix.');
      err.statusCode = 401;
      throw err;
    }
    const profile = await SignatureService.getProfileSignature(userId);
    if (!profile) {
      const err = new Error(
        'A profile signature is required before submit. Open Profile → My signature, save your signature, then submit again.',
      );
      err.statusCode = 400;
      err.code = 'NO_PROFILE_SIGNATURE';
      throw err;
    }
  }

  /**
   * QM Creator submit auto-approves FA Staff. Copy the submitter's profile signature
   * into the FA_STAFF cover-letter slot (same as manual approve with source=profile).
   */
  static async _stampCreatorSignatureOnSubmit(fieldFixId, actingUser) {
    const userId = actingUser?.id;
    if (!fieldFixId || !userId) return { applied: false };
    try {
      await SignatureService.applySignature({
        fieldFixId,
        slot: CREATOR_SUBMIT_SIGNATURE_SLOT,
        userId,
        source: 'profile',
      });
      await FieldFixService._regenerateQmCoverLettersAfterSignature(
        fieldFixId,
        actingUser,
        'Regenerated after QM Creator submission signature',
      );
      return { applied: true };
    } catch (err) {
      if (err.code === 'NO_PROFILE_SIGNATURE') {
        log.warn('QM Creator submit: no profile signature; FA_STAFF slot not stamped', {
          fieldFixId,
          userId,
        });
        return { applied: false, code: 'NO_PROFILE_SIGNATURE' };
      }
      log.warn('QM Creator submit: FA_STAFF signature stamp failed', {
        fieldFixId,
        message: err.message,
      });
      return { applied: false, code: err.message };
    }
  }

  /** Best-effort cover letter regen so FA_STAFF image appears on download/preview. */
  static async _regenerateQmCoverLettersAfterSignature(fieldFixId, actingUser, remarks) {
    try {
      await DocumentOrchestrator.generate({
        fieldFixId,
        flow: 'QM',
        documentTypes: ['cover_letter'],
        regenerate: true,
        actorUser: actingUser || null,
        remarks: remarks || 'Regenerated after signature capture',
      });
    } catch (e) {
      log.warn('QM cover letter regen after creator signature failed', {
        fieldFixId,
        err: e.message,
      });
    }
  }

  /** For dashboard: `null` means not an RC user (use global stats). */
  static async resolveRcStatsRegionIds(user, rcRegionId = null) {
    if (!isRcPortalUser(user)) return null;
    return this.getRcWscRegionIdsForListFilter(user, rcRegionId || null);
  }

  /**
   * WSC region UUIDs an RC user may scope to (admin-assigned regions), optionally narrowed by header filter.
   * @returns {Promise<string[]>}
   */
  static async getRcWscRegionIdsForListFilter(user, rcRegionId = null) {
    if (!isRcPortalUser(user)) return [];
    const allowed = await resolveAssignedRcRegionIds(user);
    if (allowed.length === 0) return [];
    if (!rcRegionId || String(rcRegionId).trim() === '') return allowed;
    const selected = await FieldFixModel.resolveRcRegionParamToIds(rcRegionId);
    if (selected.length === 0) return allowed;
    const filtered = selected.filter((id) => allowed.includes(id));
    return filtered.length > 0 ? filtered : allowed;
  }

  static _normalizeCountryKey(name) {
    return String(name || '').trim().toLowerCase();
  }

  static _mergeCountryNames(existing = [], additions = []) {
    const out = [];
    const seen = new Set();
    for (const raw of [...(Array.isArray(existing) ? existing : []), ...(Array.isArray(additions) ? additions : [])]) {
      const display = String(raw || '').trim();
      const key = FieldFixService._normalizeCountryKey(display);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(display);
    }
    return out;
  }

  static _mapGdReleaseCountriesToDisplay(storedKeys = [], countriesInScope = []) {
    const scopeByKey = new Map();
    for (const name of countriesInScope) {
      const key = FieldFixService._normalizeCountryKey(name);
      if (key) scopeByKey.set(key, String(name).trim());
    }
    const out = [];
    const seen = new Set();
    for (const stored of storedKeys) {
      const key = FieldFixService._normalizeCountryKey(stored);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(scopeByKey.get(key) || String(stored).trim());
    }
    return out;
  }

  static async getAllFieldFixes(rcRegionId = null, user = null, gdCountryParam = null, portalRoleParam = null) {
    const branch = effectivePortalBranch(user, portalRoleParam);

    if (branch === 'ro') {
      const ids = await this.getRcWscRegionIdsForListFilter(user, rcRegionId || null);
      if (ids.length === 0) {
        return [];
      }
      return attachFalconSyncFieldsList(await FieldFixModel.findAllAccessibleToRcRegions(ids));
    }

    if (branch === 'gd') {
      const labels = gdCountryLabelsFromUser(user);
      return attachFalconSyncFieldsList(
        await FieldFixModel.findAllAccessibleToGdCountries(labels, gdCountryParam || null)
      );
    }

    if (!rcRegionId) {
      return attachFalconSyncFieldsList(await FieldFixModel.findAll());
    }
    const ids = await FieldFixModel.resolveRcRegionParamToIds(rcRegionId);
    if (ids.length === 0) {
      return [];
    }
    return attachFalconSyncFieldsList(await FieldFixModel.findAllByRcRegions(ids));
  }

  /**
   * Build visibility WHERE for list queries (RC/GD/header region scoping).
   * @returns {Promise<{ visibilitySql: string, params: unknown[], rcRegionIds: string[] | null }>}
   */
  static async _buildListVisibility(user, rcRegionId = null, gdCountryParam = null, portalRoleParam = null) {
    const branch = effectivePortalBranch(user, portalRoleParam);

    if (branch === 'ro') {
      const ids = await this.getRcWscRegionIdsForListFilter(user, rcRegionId || null);
      if (ids.length === 0) {
        return { visibilitySql: 'FALSE', params: [], rcRegionIds: [] };
      }
      const inner = FieldFixModel._fieldFixIdsTouchingRcRegionsSql();
      return {
        visibilitySql: `ff.id IN (${inner})`,
        params: [ids],
        rcRegionIds: ids,
        /** 1-based index of the WSC region UUID[] already bound in `params` (reuse in list SELECT). */
        rcRegionIdsParamIndex: 1,
      };
    }

    if (branch === 'gd') {
      const labels = gdCountryLabelsFromUser(user);
      if (labels.length === 0) {
        return { visibilitySql: 'FALSE', params: [], rcRegionIds: null };
      }
      const sel =
        gdCountryParam != null && String(gdCountryParam).trim() !== ''
          ? String(gdCountryParam).trim().toLowerCase()
          : null;
      const scope = sel && labels.includes(sel) ? [sel] : labels;
      return {
        visibilitySql: `ff.status IN ('pending_gd', 'released')
          AND EXISTS (
            SELECT 1 FROM field_fix_vins fv
            LEFT JOIN vins vm2 ON UPPER(TRIM(vm2.vin)) = UPPER(TRIM(fv.vin))
            LEFT JOIN countries c ON c.id = COALESCE(fv.country_id, vm2.country_id)
            WHERE fv.field_fix_id = ff.id
            AND (
              LOWER(TRIM(COALESCE(c.name, ''))) = ANY($1::text[])
              OR LOWER(TRIM(COALESCE(c.code, ''))) = ANY($1::text[])
              OR LOWER(TRIM(COALESCE(fv.country_name_raw, ''))) = ANY($1::text[])
              OR LOWER(TRIM(COALESCE(fv.country_code_raw, ''))) = ANY($1::text[])
            )
          )
          AND (
            ff.gd_release_countries IS NULL
            OR cardinality(ff.gd_release_countries) = 0
            OR EXISTS (
              SELECT 1 FROM unnest(ff.gd_release_countries) AS g(rel)
              WHERE LOWER(TRIM(rel)) = ANY($1::text[])
            )
          )`,
        params: [scope],
        rcRegionIds: null,
        gdScopeLabels: scope,
        /** 1-based index of the GD country label[] already bound in `params`. */
        gdScopeLabelsParamIndex: 1,
      };
    }

    if (rcRegionId) {
      const ids = await FieldFixModel.resolveRcRegionParamToIds(rcRegionId);
      if (ids.length === 0) {
        return { visibilitySql: 'FALSE', params: [], rcRegionIds: null };
      }
      return {
        visibilitySql: `EXISTS (
          SELECT 1 FROM field_fix_region_releases frr
          WHERE frr.field_fix_id = ff.id
            AND frr.region_id = ANY($1::uuid[])
            AND frr.released_to_rc_at IS NOT NULL
        )`,
        params: [ids],
        rcRegionIds: null,
      };
    }

    return { visibilitySql: 'TRUE', params: [], rcRegionIds: null };
  }

  /**
   * Paginated field-fix scope for dashboard budget / parts overview.
   * Optional `filters` uses the same query params as getFieldFixesPaged (`q`, `status`, etc.).
   * @returns {Promise<{ rows: object[], total: number }>}
   */
  static async getBudgetOverviewFieldFixPage({
    user = null,
    rcRegionId = null,
    page = 1,
    pageSize = 10,
    filters = {},
  } = {}) {
    const { whereSql, params } = await this._composeListWhere(user, {
      ...filters,
      rc_region_id: rcRegionId,
    });
    if (whereSql === 'FALSE') {
      return { rows: [], total: 0 };
    }
    const safePage = Math.max(1, Number(page) || 1);
    const limit = Math.min(Math.max(1, Number(pageSize) || 10), 500);
    const offset = (safePage - 1) * limit;
    return FieldFixModel.findBudgetOverviewPaged({
      whereSql,
      params,
      limit,
      offset,
    });
  }

  /**
   * All matching field fixes for dashboard parts totals (no pagination).
   * @returns {Promise<object[]>}
   */
  static async getBudgetOverviewFieldFixAll({
    user = null,
    rcRegionId = null,
    filters = {},
  } = {}) {
    const { whereSql, params } = await this._composeListWhere(user, {
      ...filters,
      rc_region_id: rcRegionId,
    });
    if (whereSql === 'FALSE') {
      return [];
    }
    return FieldFixModel.findBudgetOverviewAll({ whereSql, params });
  }

  static async _composeListWhere(user, options = {}) {
    const {
      view = 'all',
      q = '',
      rc_region_id: rcRegionId = null,
      rcRegionId: rcRegionIdLegacy = null,
      gd_country: gdCountryParam = null,
      gdCountry: gdCountryLegacy = null,
      portal_role: portalRoleParam = null,
      portalRole: portalRoleLegacy = null,
      campaign_type: campaignType = null,
      completion_min: completionMin = null,
      completion_max: completionMax = null,
      progress_bucket: progressBucket = null,
      status: statusFilter = null,
      cft_number: cftNumber = null,
      wsc_code: wscCode = null,
      region_id: regionId = null,
      region_ids: regionIdsRaw = null,
      vehicle_model_id: vehicleModelId = null,
      country_names: countryNamesRaw = null,
      year: yearFilter = null,
      release_date_from: releaseDateFrom = null,
      release_date_to: releaseDateTo = null,
    } = options;

    const resolvedRcRegion = rcRegionId ?? rcRegionIdLegacy ?? null;
    const resolvedGdCountry = gdCountryParam ?? gdCountryLegacy ?? null;
    const resolvedPortalRole = portalRoleParam ?? portalRoleLegacy ?? null;

    const countryNames =
      typeof countryNamesRaw === 'string'
        ? countryNamesRaw.split(',').map((s) => s.trim()).filter(Boolean)
        : Array.isArray(countryNamesRaw)
          ? countryNamesRaw
          : [];

    const regionIdsFromRaw =
      typeof regionIdsRaw === 'string'
        ? regionIdsRaw.split(',').map((s) => s.trim()).filter(Boolean)
        : Array.isArray(regionIdsRaw)
          ? regionIdsRaw.map((s) => String(s || '').trim()).filter(Boolean)
          : [];
    const regionIds =
      regionIdsFromRaw.length > 0
        ? regionIdsFromRaw
        : regionId != null && String(regionId).trim() !== ''
          ? [String(regionId).trim()]
          : [];

    const portalRole = portalRoleFromUser(user, resolvedPortalRole);
    const vis = await this._buildListVisibility(
      user,
      resolvedRcRegion,
      resolvedGdCountry,
      resolvedPortalRole
    );

    const viewFilter = buildViewFilter(view, portalRole);
    const searchFilter = buildSearchFilter(q);
    const dashboardFilter = buildDashboardFilters({
      campaignType,
      completionMin,
      completionMax,
      progressBucket,
      status: statusFilter,
      cftNumber,
      wscCode,
      regionIds,
      vehicleModelId,
      countryNames,
      year: yearFilter,
      releaseDateFrom,
      releaseDateTo,
    });

    const viewMerged = mergeListFilters([viewFilter], {
      rcRegionIds: vis.rcRegionIds,
    });
    const searchMerged = mergeListFilters([searchFilter]);
    // buildDashboardFilters already returns merged { whereSql, params }; do not pass through mergeListFilters again.
    const dashboardMerged = dashboardFilter ?? { whereSql: 'TRUE', params: [] };

    const clauses = [vis.visibilitySql];
    const params = [...vis.params];

    if (viewMerged.whereSql !== 'TRUE') {
      const offset = params.length;
      const renumbered = viewMerged.whereSql.replace(/\$(\d+)/g, (_, n) => `$${offset + Number(n)}`);
      clauses.push(renumbered.replace(/^\(|\)$/g, ''));
      params.push(...viewMerged.params);
    }

    if (searchMerged.whereSql !== 'TRUE') {
      const offset = params.length;
      const renumbered = searchMerged.whereSql.replace(/\$(\d+)/g, (_, n) => `$${offset + Number(n)}`);
      clauses.push(renumbered.replace(/^\(|\)$/g, ''));
      params.push(...searchMerged.params);
    }

    if (dashboardMerged.whereSql !== 'TRUE') {
      const offset = params.length;
      const renumbered = dashboardMerged.whereSql.replace(/\$(\d+)/g, (_, n) => `$${offset + Number(n)}`);
      // Dashboard whereSql is already "(clause1) AND (clause2)" — do not strip outer parens (breaks multi-filter SQL).
      clauses.push(renumbered);
      params.push(...dashboardMerged.params);
    }

    return {
      whereSql: clauses.join(' AND '),
      params,
      rcRegionIds: vis.rcRegionIds,
      rcRegionIdsParamIndex: vis.rcRegionIdsParamIndex ?? null,
      gdScopeLabels: vis.gdScopeLabels ?? null,
      gdScopeLabelsParamIndex: vis.gdScopeLabelsParamIndex ?? null,
      portalRole,
    };
  }

  static async getFieldFixProgressSummary(options = {}) {
    const { whereSql, params, rcRegionIds, rcRegionIdsParamIndex } = await this._composeListWhere(
      options.user,
      options,
    );
    return FieldFixModel.countProgressBuckets({
      whereSql,
      params,
      rcRegionIds,
      rcRegionIdsParamIndex,
    });
  }

  static async getFieldFixesPaged(options = {}) {
    const page = Number.isFinite(Number(options.page)) ? Math.max(1, Number(options.page)) : 1;
    const pageSizeRaw = Number.isFinite(Number(options.pageSize)) ? Number(options.pageSize) : 10;
    const pageSize = options.pageSize === 0 ? 0 : Math.max(1, Math.min(500, pageSizeRaw));
    const offset = (page - 1) * pageSize;

    const {
      whereSql,
      params,
      rcRegionIds,
      rcRegionIdsParamIndex,
      gdScopeLabels,
      gdScopeLabelsParamIndex,
    } = await this._composeListWhere(options.user, options);

    if (pageSize === 0) {
      const rows = await FieldFixModel.findAllMatching({
        whereSql,
        params,
        rcRegionIds,
        rcRegionIdsParamIndex,
        gdScopeLabels,
        gdScopeLabelsParamIndex,
      });
      return { items: rows, total: rows.length, page: 1, pageSize: rows.length };
    }

    const { rows, total } = await FieldFixModel.findPaged({
      whereSql,
      params,
      limit: pageSize,
      offset,
      rcRegionIds,
      rcRegionIdsParamIndex,
      gdScopeLabels,
      gdScopeLabelsParamIndex,
    });

    const result = { items: attachFalconSyncFieldsList(rows), total, page, pageSize };
    if (options.include_progress_summary) {
      result.progressSummary = await FieldFixModel.countProgressBuckets({
        whereSql,
        params,
        rcRegionIds,
        rcRegionIdsParamIndex,
      });
    }
    return result;
  }

  /**
   * Dashboard widget data (campaign comparison, filter options) without full list joins.
   */
  static async getWidgetFieldFixSummary(options = {}) {
    const { whereSql, params } = await this._composeListWhere(options.user, {
      ...options,
      view: 'all',
      q: '',
    });
    if (whereSql === 'FALSE') return [];
    return FieldFixModel.findWidgetSummary({ whereSql, params });
  }

  static async getFieldFixTabCounts(options = {}) {
    const { rc_region_id: rcRegionId = null, gd_country: gdCountryParam = null, user, portal_role: portalRoleParam = null } =
      options;
    const vis = await this._buildListVisibility(user, rcRegionId, gdCountryParam, portalRoleParam);
    const whereSql = vis.visibilitySql;
    const params = vis.params;
    const rcRegionIds = vis.rcRegionIds;
    const rcRegionIdsParamIndex = vis.rcRegionIdsParamIndex ?? null;
    const portalRole = portalRoleFromUser(user, portalRoleParam);
    const branch = effectivePortalBranch(user, portalRoleParam);

    const countsSql = buildTabCountsSelectSql(portalRole, {
      isRc: branch === 'ro',
      isGd: branch === 'gd',
    });

    const row = await FieldFixModel.countTabAggregates({
      whereSql,
      params,
      countsSelectSql: countsSql,
      rcRegionIds,
      rcRegionIdsParamIndex,
    });

    return {
      all: row.all ?? 0,
      drafts: row.drafts ?? 0,
      returned: row.returned ?? 0,
      approvals: row.approvals ?? 0,
      released: row.released ?? 0,
      ro_released: row.ro_released ?? 0,
      gd_released: row.gd_released ?? 0,
      hold: row.hold ?? 0,
      archived: row.archived ?? 0,
      cshq_awaiting_cs: row.cshq_awaiting_cs ?? 0,
      cshq_in_progress: row.cshq_in_progress ?? 0,
      cshq_new_from_qm: row.cshq_new_from_qm ?? 0,
      gd_pending: row.gd_pending ?? 0,
    };
  }

  static async exportFieldFixListCsv(options = {}) {
    const {
      whereSql,
      params,
      rcRegionIds,
      rcRegionIdsParamIndex,
      gdScopeLabels,
      gdScopeLabelsParamIndex,
    } = await this._composeListWhere(options.user, options);
    return FieldFixModel.findAllMatching({
      whereSql,
      params,
      rcRegionIds,
      rcRegionIdsParamIndex,
      gdScopeLabels,
      gdScopeLabelsParamIndex,
    });
  }

  static async getFieldFixById(id, user = null, scope = {}) {
    const rcScopeId = scope.rcRegionId != null && String(scope.rcRegionId).trim() !== '' ? String(scope.rcRegionId) : null;
    const gdScopeCountry =
      scope.gdCountry != null && String(scope.gdCountry).trim() !== '' ? String(scope.gdCountry).trim() : null;

    const fieldFix = await FieldFixModel.findById(id);
    if (!fieldFix) {
      throw new Error('Field fix not found');
    }
    const portalRoleParam = scope.portal_role ?? scope.portalRole ?? null;
    const branch = effectivePortalBranch(user, portalRoleParam);

    if (branch === 'ro') {
      const assigned = await resolveAssignedRcRegionIds(user);
      const allowed = new Set(assigned);
      if (rcScopeId) {
        const fromScope = await FieldFixModel.resolveRcRegionParamToIds(rcScopeId);
        for (const idVal of fromScope) allowed.add(idVal);
      }
      const allowedIds = [...allowed];
      const accessible = allowedIds.length > 0 && (await FieldFixModel.isAccessibleToRcRegions(id, allowedIds));
      if (!accessible) {
        try {
          const roleCodes = Array.isArray(user?.roles)
            ? user.roles.map((r) => r?.code).filter(Boolean)
            : [];
          log.warn('RO detail access denied', {
            userId: user?.id ?? null,
            roleCodes,
            assignedHints: collectUserRegionHints(user),
            requestedScopeRegionId: rcScopeId,
            resolvedAllowedRegionCount: allowedIds.length,
            fieldFixId: id,
          });
        } catch (_e) {
          // best-effort logging only
        }
        throw new Error('Field fix not found');
      }
    }
    if (branch === 'gd') {
      const labels = gdCountryLabelsFromUser(user);
      if (labels.length === 0 || !(await FieldFixModel.isAccessibleToGdCountries(id, labels))) {
        throw new Error('Field fix not found');
      }
    }

    // Fetch associated data for editing/details
    fieldFix.procedures = await FieldFixModel.getProcedures(id);
    let vins = await FieldFixModel.getVins(id);
    if (branch === 'ro') {
      // Resolve the selected RO header value (a region-center name like
      // "Asia Pacific" or a WSC region UUID) into the actual list of WSC
      // region UUIDs that the user may scope VINs to, then intersect with
      // the regions they are actually assigned to. Falling back to assigned
      // regions when no valid scope is provided keeps Turkey VINs hidden
      // from an APAC RO (and vice versa) even if the field fix has both.
      let assignedIds = [];
      try {
        const assigned = await resolveAssignedRcRegionIds(user);
        assignedIds = Array.isArray(assigned) ? assigned.map(String) : [];
      } catch (_e) {
        assignedIds = [];
      }
      let resolvedFromScope = [];
      if (rcScopeId) {
        try {
          const fromScope = await FieldFixModel.resolveRcRegionParamToIds(rcScopeId);
          resolvedFromScope = Array.isArray(fromScope) ? fromScope.map(String) : [];
        } catch (_e) {
          resolvedFromScope = [];
        }
      }
      let scopedRegionIds;
      if (resolvedFromScope.length > 0 && assignedIds.length > 0) {
        const allowed = new Set(assignedIds);
        scopedRegionIds = resolvedFromScope.filter((rid) => allowed.has(rid));
      } else if (resolvedFromScope.length > 0) {
        scopedRegionIds = resolvedFromScope;
      } else {
        scopedRegionIds = assignedIds;
      }
      vins = filterVinsForClientScope(vins, { rcRegionIds: scopedRegionIds });
    }
    if (branch === 'gd') {
      const labels = gdCountryLabelsFromUser(user);
      const g = gdScopeCountry ? gdScopeCountry.trim().toLowerCase() : '';
      if (g && labels.includes(g)) {
        vins = filterVinsForClientScope(vins, { gdCountry: gdScopeCountry });
      } else if (labels.length) {
        vins = filterVinsToGdLabels(vins, labels);
      }
    }
    const gdRel = fieldFix.gd_release_countries;
    if (branch === 'gd' && Array.isArray(gdRel) && gdRel.length > 0) {
      const allowed = gdRel.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean);
      if (allowed.length) {
        vins = (Array.isArray(vins) ? vins : []).filter((v) => {
          const n = (v.country_name || '').toString().trim().toLowerCase();
          const code = (v.country_code || '').toString().trim().toLowerCase();
          const raw = (v.country_name_raw || '').toString().trim().toLowerCase();
          const rawc = (v.country_code_raw || '').toString().trim().toLowerCase();
          return allowed.some((x) => x === n || x === code || x === raw || x === rawc);
        });
      }
    }
    fieldFix.vins = vins;
    fieldFix.vin_affected_region_ids = await FieldFixModel.getVinAffectedRegionIds(id);

    if (branch === 'ro' && rcScopeId) {
      let scopedRegionIds = [];
      try {
        scopedRegionIds = await FieldFixModel.resolveRcRegionParamToIds(rcScopeId);
      } catch (_e) {
        scopedRegionIds = [];
      }
      if (scopedRegionIds.length > 0) {
        const releases = await FieldFixModel.getRegionReleases(id);
        const scopedSet = new Set(scopedRegionIds.map(String));
        const scopedReleases = (releases || []).filter((row) => scopedSet.has(String(row.region_id)));
        const scoped = FieldFixService._deriveRcRegionScopedFields(fieldFix.status, scopedReleases);
        fieldFix.rc_region_scoped_status = scoped.rc_region_scoped_status;
        fieldFix.rc_region_released_to_gd = scoped.rc_region_released_to_gd;
        fieldFix.rc_region_released_to_gd_at = scoped.rc_region_released_to_gd_at;
        fieldFix.rc_region_released_to_gd_by = scoped.rc_region_released_to_gd_by;
      }
    }

    return attachFalconSyncFields(fieldFix);
  }

  /**
   * Derive RO header-scoped workflow status from per-region release rows.
   * @param {string} globalStatus
   * @param {Array<{ released_to_rc_at?: string|null, released_to_gd_at?: string|null, released_to_gd_by?: string|null }>} scopedReleases
   */
  static _deriveRcRegionScopedFields(globalStatus, scopedReleases = []) {
    const status = String(globalStatus ?? '');
    const rows = Array.isArray(scopedReleases) ? scopedReleases : [];
    const releasedToGd = rows.filter((row) => row?.released_to_gd_at);
    const releasedToRc = rows.filter((row) => row?.released_to_rc_at);

    if (status === 'released') {
      return {
        rc_region_scoped_status: 'released',
        rc_region_released_to_gd: releasedToGd.length > 0,
        rc_region_released_to_gd_at: releasedToGd[0]?.released_to_gd_at ?? null,
        rc_region_released_to_gd_by: releasedToGd[0]?.released_to_gd_by ?? null,
      };
    }
    if (releasedToGd.length > 0) {
      const latest = releasedToGd.reduce((a, b) =>
        new Date(a.released_to_gd_at).getTime() > new Date(b.released_to_gd_at).getTime() ? a : b
      );
      return {
        rc_region_scoped_status: 'pending_gd',
        rc_region_released_to_gd: true,
        rc_region_released_to_gd_at: latest.released_to_gd_at ?? null,
        rc_region_released_to_gd_by: latest.released_to_gd_by ?? null,
      };
    }
    if (releasedToRc.length > 0) {
      return {
        rc_region_scoped_status: 'pending_rc',
        rc_region_released_to_gd: false,
        rc_region_released_to_gd_at: null,
        rc_region_released_to_gd_by: null,
      };
    }
    return {
      rc_region_scoped_status: status,
      rc_region_released_to_gd: false,
      rc_region_released_to_gd_at: null,
      rc_region_released_to_gd_by: null,
    };
  }

  /**
   * RC "Release to GD": distinct VIN country names for the current RC WSC scope, and GD users whose
   * user_countries overlap those names (case-insensitive).
   */
  static async getGdRecipientsForFieldFix(fieldFixId, user, rcRegionId = null) {
    if (!isRcPortalUser(user)) {
      const e = new Error('Forbidden');
      e.code = 'FORBIDDEN';
      throw e;
    }
    const assigned = await resolveAssignedRcRegionIds(user);
    if (assigned.length === 0 || !(await FieldFixModel.isAccessibleToRcRegions(fieldFixId, assigned))) {
      throw new Error('Field fix not found');
    }
    const ff = await FieldFixModel.findById(fieldFixId);
    if (!ff) {
      throw new Error('Field fix not found');
    }

    const wscIds = await this.getRcWscRegionIdsForListFilter(user, rcRegionId || null);
    if (wscIds.length === 0) {
      return {
        countriesInScope: [],
        alreadyReleasedCountries: [],
        remainingCountries: [],
        gdUsers: [],
        hint:
          'Choose a region in the header (or assign RC regions) to load GD users for VIN countries in that scope.',
      };
    }

    const countriesInScope = await FieldFixModel.getVinCountryNamesForWscRegions(fieldFixId, wscIds);
    const storedReleased = Array.isArray(ff.gd_release_countries) ? ff.gd_release_countries : [];
    const alreadyReleasedCountries = FieldFixService._mapGdReleaseCountriesToDisplay(
      storedReleased,
      countriesInScope
    );
    const releasedKeys = new Set(
      alreadyReleasedCountries.map((c) => FieldFixService._normalizeCountryKey(c))
    );
    const remainingCountries = countriesInScope.filter(
      (c) => !releasedKeys.has(FieldFixService._normalizeCountryKey(c))
    );
    const countriesForRecipients =
      remainingCountries.length > 0 ? remainingCountries : countriesInScope;
    const gdUsers = await FieldFixService._findGdUsersMatchingCountryNames(countriesForRecipients);

    return { countriesInScope, alreadyReleasedCountries, remainingCountries, gdUsers };
  }

  static async _findGdUsersMatchingCountryNames(countryNames) {
    if (!countryNames?.length) return [];
    const result = await pool.query(
      `SELECT
         u.id,
         u.name,
         u.email,
         ARRAY_AGG(DISTINCT uc.country) AS countries
       FROM users u
       JOIN user_roles ur ON u.id = ur.user_id
       JOIN roles r ON ur.role_id = r.id AND r.code = 'GD_USER'
       JOIN user_countries uc ON u.id = uc.user_id
       WHERE u.is_active = true
         AND EXISTS (
           SELECT 1
           FROM UNNEST($1::text[]) AS vin(name)
           WHERE LOWER(TRIM(vin.name)) = LOWER(TRIM(uc.country))
         )
       GROUP BY u.id, u.name, u.email
       ORDER BY u.name`,
      [countryNames]
    );
    return result.rows || [];
  }

  static async createFieldFix(data, actingUser = null) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      data = normalizeFieldFixPayload(data);

      let wasAutoApproved = false;
      const roleName = actingUser?.roles?.[0]?.name || 'Creator';
      
      // Auto-approve FA Staff step for whoever creates and submits the field fix
      if (data.status === 'pending_fa_staff') {
        await FieldFixService.assertCreatorProfileSignatureForSubmit(actingUser);
        data = { ...data, status: getInitialApprovalStatus(data.status) };
        wasAutoApproved = true;
      }

      let newFf;
      let isUpdate = false;

      // Check if Field Fix with this WSC Code already exists
      if (data.wsc_code) {
        const existingFf = await FieldFixModel.findByWscCode(data.wsc_code);
        if (existingFf) {
          // Upsert: Update existing record
          newFf = await FieldFixModel.update(existingFf.id, data, client);
          isUpdate = true;
        }
      }

      if (!isUpdate) {
        newFf = await FieldFixModel.create(data, client);
      }

      // When submitted successfully: record FA Staff as approved (by the acting role)
      if (wasAutoApproved && newFf?.id) {
        await FieldFixModel.insertApprovalHistory(
          newFf.id,
          1,
          'FA STAFF',
          'approved',
          `Auto-approved upon submission by ${roleName}`,
          actingUser?.name ?? null,
          client
        );
      }

      if (data.procedures && Array.isArray(data.procedures)) {
        await FieldFixModel.saveProcedures(newFf.id, data.procedures, client);
      }

      // Process VINs if provided
      if (data.vin_list && Array.isArray(data.vin_list) && data.vin_list.length > 0) {
        const totalVins = await FieldFixModel.processVins(newFf.id, data.vin_list, newFf, client);

        // If it was an update, we might need to refresh total_vins or ensure it's accurate
        // processVins updates field_fix_vins and updates field_fixes.total_vins too.
        newFf.total_vins = totalVins;
      }

      await client.query('COMMIT');
      if (newFf?.id) {
        const fresh = await FieldFixModel.findById(newFf.id);
        if (wasAutoApproved) {
          await FieldFixService._stampCreatorSignatureOnSubmit(fresh.id, actingUser);
        }
        await FieldFixService._notifyWorkflowHandoffForFieldFix(fresh, { event: 'create_submit' });
        await captureVersionSnapshotsSafe(newFf.id, actingUser, { onCreate: true });
        if (wasAutoApproved) {
          await captureVersionSnapshotsSafe(newFf.id, actingUser);
        }
      }
      return newFf;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  static async updateFieldFix(id, data, actingUser = null) {
    data = normalizeFieldFixPayload(data);

    const existing = await FieldFixModel.findById(id);
    if (!existing) {
      throw new Error('Field fix not found');
    }

    const qmChainPending = ['pending_fa_staff', 'pending_pst_l4', 'pending_qm_l4', 'pending_qm_l3'];
    if (
      data.status &&
      qmChainPending.includes(data.status) &&
      ['returned_to_creator', 'returned'].includes(existing.status) &&
      !userCanReReleaseReturnedFieldFix(actingUser, existing)
    ) {
      const err = new Error(
        'Only QM Creator can submit a returned field fix back into the QM approval chain; use Re-release or contact support.'
      );
      err.statusCode = 403;
      throw err;
    }

    let wasAutoApproved = false;
    const roleName = actingUser?.roles?.[0]?.name || 'Creator';

    // Auto-approve FA Staff step for whoever submits the field fix (draft -> pending_fa_staff)
    if (data.status === 'pending_fa_staff') {
      await FieldFixService.assertCreatorProfileSignatureForSubmit(actingUser);
      data = { ...data, status: getInitialApprovalStatus(data.status) };
      wasAutoApproved = true;
    }

    if (data.status === 'pending_gd' && isRcPortalUser(actingUser)) {
      const raw = data.gd_release_countries;
      const arr = Array.isArray(raw) ? raw : [];
      const normalized = arr.map((c) => String(c || '').trim().toLowerCase()).filter(Boolean);
      if (normalized.length === 0) {
        const err = new Error('Select at least one country to release to GD.');
        err.statusCode = 400;
        throw err;
      }
      data = { ...data, gd_release_countries: normalized, gd_release_external_emails: [] };
    }

    const updated = await FieldFixModel.update(id, data);
    if (!updated) {
      throw new Error('Field fix not found');
    }

    // Record FA Staff as approved when successfully submitted
    if (wasAutoApproved) {
      await FieldFixModel.insertApprovalHistory(
        id,
        1,
        'FA STAFF',
        'approved',
        `Auto-approved upon submission by ${roleName}`,
        actingUser?.name ?? null
      );
      await captureVersionSnapshotsSafe(id, actingUser);
      await FieldFixService._stampCreatorSignatureOnSubmit(id, actingUser);
    }

    const prevStatus = String(existing.status ?? '');
    const nextStatus = String(updated.status ?? '');
    const statusChanged = prevStatus !== nextStatus;

    // Record release transitions in approval history so the pipeline timeline
    // can show their precise dates. Idempotent guards prevent duplicate rows
    // when callers retry or invoke the dedicated rc-release endpoint.
    if (statusChanged && nextStatus === 'pending_gd' && prevStatus === 'pending_rc') {
      await FieldFixModel.insertApprovalHistoryIfMissing(
        id,
        7,
        'RC',
        'released',
        'Released to GD',
        actedByName(actingUser)
      );
    }
    if (statusChanged && nextStatus === 'released') {
      await FieldFixModel.insertApprovalHistoryIfMissing(
        id,
        8,
        'GD',
        'released',
        'Field fix released',
        actedByName(actingUser)
      );
    }

    const handoffRoles = FieldFixService.REMIND_ROLE_CODES_BY_STATUS[updated.status];
    if (statusChanged && handoffRoles?.length) {
      await FieldFixService._notifyWorkflowHandoffForFieldFix(updated, { event: 'status_transition' });
    }
    if (statusChanged && nextStatus === 'archived') {
      void sendForEvent('archive', updated).catch((e) =>
        log.error('Archive email failed', { err: e, fieldFixId: id })
      );
    }

    return updated;
  }

  /**
   * Dedicated RC -> GD release endpoint. Wraps `update()` so callers have a
   * single, unambiguous call site and the step-7 history row is always
   * recorded with the acting RC user. Returns the updated field fix.
   */
  static async releaseToGd(id, { countries = [], rcRegionId = null } = {}, actingUser = null) {
    if (!isRcPortalUser(actingUser)) {
      const err = new Error('Only RC users can release a field fix to GD');
      err.statusCode = 403;
      throw err;
    }
    const ff = await FieldFixModel.findById(id);
    if (!ff) {
      throw new Error('Field fix not found');
    }
    if (ff.status !== 'pending_rc' && ff.status !== 'pending_gd') {
      const err = new Error('Field fix is not in a state that allows RC release to GD');
      err.statusCode = 400;
      throw err;
    }
    const selectedCountries = (Array.isArray(countries) ? countries : [])
      .map((country) => String(country || '').trim())
      .filter(Boolean);
    if (selectedCountries.length === 0) {
      const err = new Error('Select at least one country to release to GD.');
      err.statusCode = 400;
      throw err;
    }
    const wscIds = await FieldFixService.getRcWscRegionIdsForListFilter(actingUser, rcRegionId || null);
    if (wscIds.length === 0 || !(await FieldFixModel.isAccessibleToRcRegions(id, wscIds))) {
      throw new Error('Field fix not found');
    }
    const countriesInScope = await FieldFixModel.getVinCountryNamesForWscRegions(id, wscIds);
    const inScope = new Set(
      countriesInScope.map((country) => FieldFixService._normalizeCountryKey(country)).filter(Boolean)
    );
    const outOfScope = selectedCountries.filter(
      (country) => !inScope.has(FieldFixService._normalizeCountryKey(country))
    );
    if (outOfScope.length > 0) {
      const err = new Error('One or more selected countries are not available in the current RO region scope.');
      err.statusCode = 400;
      throw err;
    }
    const storedReleased = Array.isArray(ff.gd_release_countries) ? ff.gd_release_countries : [];
    const releasedKeys = new Set(storedReleased.map((c) => FieldFixService._normalizeCountryKey(c)));
    const newCountries = selectedCountries.filter(
      (country) => !releasedKeys.has(FieldFixService._normalizeCountryKey(country))
    );
    if (newCountries.length === 0) {
      const err = new Error('Select at least one country that has not already been released to GD.');
      err.statusCode = 400;
      throw err;
    }
    const mergedDisplay = FieldFixService._mergeCountryNames(storedReleased, newCountries);
    const updated = await FieldFixService.updateFieldFix(
      id,
      {
        status: 'pending_gd',
        gd_release_countries: mergedDisplay,
        // Field-fix RO release is country-based; do not persist per-recipient emails.
        gd_release_external_emails: [],
      },
      actingUser
    );

    const actorName = actedByName(actingUser);
    for (const regionId of wscIds) {
      await FieldFixModel.upsertRegionRelease(id, regionId, {
        released_to_gd_at: true,
        released_to_gd_by: actorName,
      });
    }

    return updated;
  }

  /**
   * QM Creator only: move a returned field fix back into the QM chain (full pipeline or direct to returner step).
   * @param {'full'|'direct'} mode
   * @param {object} [options]
   * @param {number} [options.targetStep] Optional 1–6: direct re-release to that step’s queue (must have a matching `returned` row).
   */
  static async reReleaseFieldFix(id, mode, actingUser = null, options = {}) {
    const ff = await FieldFixModel.findById(id);
    if (!ff) {
      throw new Error('Field fix not found');
    }
    if (!userCanReReleaseReturnedFieldFix(actingUser, ff)) {
      const err = new Error('Only QM Creator can re-release a returned field fix');
      err.statusCode = 403;
      throw err;
    }
    if (!['returned_to_creator', 'returned'].includes(ff.status)) {
      const cur = ff.status != null ? String(ff.status) : 'unknown';
      const err = new Error(
        `Field fix is not in returned-to-creator state (current status: ${cur}). Re-release only applies while status is returned_to_creator or returned.`
      );
      err.statusCode = 400;
      throw err;
    }
    if (mode !== 'full' && mode !== 'direct') {
      const err = new Error('mode must be "full" or "direct"');
      err.statusCode = 400;
      throw err;
    }

    const actedBy = actingUser?.name ?? actingUser?.email ?? null;

    if (mode === 'full') {
      await FieldFixService.assertCreatorProfileSignatureForSubmit(actingUser);
      let nextStatus = getInitialApprovalStatus('pending_fa_staff');
      await FieldFixModel.update(id, {
        status: nextStatus,
        reason_for_return: null,
      });
      // update() uses COALESCE on reason_for_return, so null does not clear; force clear
      await query(`UPDATE field_fixes SET reason_for_return = NULL, updated_at = NOW() WHERE id = $1`, [id]);
      await FieldFixModel.insertApprovalHistory(
        id,
        1,
        'FA STAFF',
        'approved',
        `Creator re-released (full chain). FA auto-approved per policy; flow continues PST L4 → QM L4 → QM L3. (${actedBy || 'QM Creator'})`,
        actedBy
      );
      await FieldFixService._stampCreatorSignatureOnSubmit(id, actingUser);
      const releasedFull = await FieldFixModel.findById(id);
      await FieldFixService._notifyWorkflowHandoffForFieldFix(releasedFull, { event: 're_release_full' });
      await captureVersionSnapshotsSafe(id, actingUser);
      return releasedFull;
    }

    const history = await FieldFixModel.getApprovalHistory(id);
    const rawTarget = options?.targetStep ?? options?.target_step;
    const targetStepOpt = rawTarget != null && rawTarget !== '' ? Number(rawTarget) : null;

    let lastReturn;
    let step;

    if (targetStepOpt != null && Number.isFinite(targetStepOpt) && targetStepOpt >= 1 && targetStepOpt <= 6) {
      const candidates = history.filter(
        (h) => isReturnedHistoryAction(h) && Number(h.step) === targetStepOpt
      );
      if (candidates.length === 0) {
        const err = new Error(
          `No return record found for step ${targetStepOpt}; use full-chain re-release or omit targetStep.`
        );
        err.statusCode = 400;
        throw err;
      }
      lastReturn = pickLatestHistoryByTime(candidates);
      step = targetStepOpt;
    } else {
      lastReturn = findLatestReturnForDirectRelease(history);
      if (!lastReturn) {
        const err = new Error('No return record found in approval history; use full-chain re-release instead.');
        err.statusCode = 400;
        throw err;
      }
      step = Number(lastReturn.step);
    }
    const directStatusByStep = {
      1: 'pending_fa_staff',
      2: 'pending_pst_l4',
      3: 'pending_qm_l4',
      4: 'pending_qm_l3',
      5: 'pending_cshq',
      6: 'pending_cs_approval',
    };
    const targetStatus = directStatusByStep[step];
    if (!Number.isFinite(step) || targetStatus == null) {
      const err = new Error('Invalid return step in history');
      err.statusCode = 400;
      throw err;
    }

    const updatePayload = {
      status: targetStatus,
      reason_for_return: null,
    };
    if (step === 5 || step === 6) {
      updatePayload.cs_approver_signed_off = false;
    }
    await FieldFixModel.update(id, updatePayload);
    await query(`UPDATE field_fixes SET reason_for_return = NULL, updated_at = NOW() WHERE id = $1`, [id]);

    const returnerLabel = String(lastReturn.role || '').trim() || `Step ${step}`;
    const directRemark =
      step === 6
        ? `Creator re-released directly to ${returnerLabel}. Pending CS Approver review again; that role must still approve or return. (${actedBy || 'QM Creator'})`
        : step === 5
          ? `Creator re-released directly to ${returnerLabel}. Campaign returns to CS-HQ for review. (${actedBy || 'QM Creator'})`
          : `Creator re-released directly to ${returnerLabel}. Intermediate QM approval steps were skipped for this round; this role must still approve or return.`;
    await FieldFixModel.insertApprovalHistory(
      id,
      step,
      returnerLabel,
      'approved',
      directRemark,
      actedBy
    );

    const releasedDirect = await FieldFixModel.findById(id);
    await FieldFixService._notifyWorkflowHandoffForFieldFix(releasedDirect, { event: 're_release_direct' });
    await captureVersionSnapshotsSafe(id, actingUser);
    return releasedDirect;
  }

  // QM approval workflow: FA Staff (1) -> PST L4 (2) -> QM L4 (3) -> QM L3 (4) -> released
  static ROLE_STEP = { fa_staff: 1, pst_l4: 2, qm_l4: 3, qm_l3: 4 };
  static STATUS_STEP = {
    pending_fa_staff: 1,
    pending_pst_l4: 2,
    pending_qm_l4: 3,
    pending_qm_l3: 4
  };
  static NEXT_STATUS = {
    pending_fa_staff: 'pending_pst_l4',
    pending_pst_l4: 'pending_qm_l4',
    pending_qm_l4: 'pending_qm_l3',
    pending_qm_l3: 'pending_cshq'  // Released to CS-HQ (not 'released'); CS then releases to RC -> pending_rc
  };
  static PREV_STATUS = {
    pending_qm_l3: 'returned_to_creator',
    pending_qm_l4: 'returned_to_creator',
    pending_pst_l4: 'returned_to_creator',
    pending_fa_staff: 'returned_to_creator'
  };

  /**
   * @param {unknown[]} userIds
   * @param {object} payload notification row fields (title/message English source for translation)
   * @param {{ gdCountryHintByUserId?: Map<any,string>; releaseCountryNames?: string[]; suppressEmail?: boolean }} [emailOpts]
   */
  static async _bulkNotifySafe(userIds, payload, emailOpts = {}) {
    if (!Array.isArray(userIds) || userIds.length === 0) return 0;
    try {
      const idType = await NotificationModel.getNotificationsUserIdType();
      const unique = [...new Set(userIds.filter((x) => x != null))];
      if (unique.length === 0) return 0;

      const baseTitle = String(payload.title || '').slice(0, 255);
      const baseMessage = String(payload.message || '').slice(0, 10000);
      const { rows, prefs } = await buildLocalizedBellRows({
        userIds: unique,
        idType,
        baseTitle,
        baseMessage,
        isMessageHtml: false,
        gdCountryHintByUserId: emailOpts.gdCountryHintByUserId || null,
        releaseCountryNames: emailOpts.releaseCountryNames || null,
      });

      const shared = {
        type: payload.type || 'info',
        field_fix_id: payload.field_fix_id ?? null,
        link: payload.link ?? null,
        priority: payload.priority ?? null,
        metadata:
          payload.metadata && typeof payload.metadata === 'object' && !Array.isArray(payload.metadata)
            ? payload.metadata
            : {},
      };

      const inserted =
        rows.length > 0
          ? await NotificationModel.bulkCreateWithPerUserContent(rows, shared, idType)
          : 0;

      const emitIds = rows.map((r) => r.user_id).filter((x) => x != null);
      if (emitIds.length) {
        emitToUsers(emitIds, 'in_app_notification:new', { source: 'field_fix_service' });
      }

      void sendBellEmailsForPrefs(prefs, rows, {
        isMessageHtml: false,
        suppressEmail: !!emailOpts.suppressEmail,
      }).catch((e) => log.error('Bell email send failed', { err: e }));

      return inserted;
    } catch (err) {
      log.error('In-app notification failed', { err });
      return 0;
    }
  }

  static async _notifyRoleCodesSafe(roleCodes, payload, emailOpts = {}) {
    const codes = Array.isArray(roleCodes) ? roleCodes.filter(Boolean) : [];
    if (codes.length === 0) return;
    const userIds = await FieldFixModel.findUserIdsByRoleCodes(codes);
    await FieldFixService._bulkNotifySafe(userIds, payload, {
      suppressEmail: true,
      ...emailOpts,
    });
  }

  /**
   * In-app bell: notify stakeholders for the field fix's current workflow status (same rows as QM handoff).
   * For pending_gd, prefers GD users whose countries overlap gd_release_countries when set.
   */
  static async _notifyWorkflowHandoffForFieldFix(ff, extraMetadata = {}) {
    if (!ff?.id || !ff.status) return;
    const status = ff.status;
    const codes = FieldFixService.REMIND_ROLE_CODES_BY_STATUS[status];
    if (!codes?.length) return;

    const id = ff.id;
    const name = ff.name || 'Field fix';
    const meta = { field_fix_status: status, ...extraMetadata };

    if (status === 'pending_gd') {
      const raw = ff.gd_release_countries;
      const arr = Array.isArray(raw) ? raw : [];
      const countryNames = arr.map((c) => String(c || '').trim()).filter(Boolean);
      let userIds = [];
      if (countryNames.length > 0) {
        const gdRows = await FieldFixService._findGdUsersMatchingCountryNames(countryNames);
        userIds = gdRows.map((r) => r.id).filter((x) => x != null);
      }

      const titleGd = `Field fix pending: ${name}`;
      const messageGd = `The campaign was released for GD review.`;
      const extList = parseExternalEmailList(ff.gd_release_external_emails);
      if (extList.length > 0) {
        const emailMap = await findUsersByNormalizedEmails(extList);
        const seen = new Set(userIds.map((x) => String(x)));
        for (const em of extList) {
          const hit = emailMap.get(em);
          if (hit) {
            const sid = String(hit.id);
            if (!seen.has(sid)) {
              seen.add(sid);
              userIds.push(hit.id);
            }
          } else {
            void sendEnglishEmailOnly(em, titleGd, messageGd).catch((e) =>
              log.error('External GD email failed', { err: e, email: em })
            );
          }
        }
      }

      await FieldFixService._bulkNotifySafe(
        userIds,
        {
          type: 'field_fix_approval_pending',
          title: titleGd,
          message: messageGd,
          field_fix_id: id,
          link: `/field-fixes/${id}`,
          metadata: meta,
        },
        { releaseCountryNames: countryNames, suppressEmail: true }
      );
      sendForWorkflowHandoff(ff, extraMetadata);
      return;
    }

    const ev = extraMetadata.event;
    let title = `Field fix pending: ${name}`;
    let message = `The campaign is at ${status.replace(/_/g, ' ')} and needs action from the next stakeholder.`;
    if (extraMetadata.handoff_message) {
      message = extraMetadata.handoff_message;
    } else if (ev === 'create_submit' || ev === 'bulk_create_submit') {
      title = `New field fix: ${name}`;
      message =
        'A new field fix was created and submitted for approval. Please open it and check the next steps in the workflow.';
    } else if (ev === 're_release_full' || ev === 're_release_direct') {
      title = `Field fix re-released: ${name}`;
      message =
        'This field fix was returned to the creator and has been re-released into the workflow. Please review.';
    } else if (ev === 'region_release') {
      title = `Field fix updated: ${name}`;
      message =
        'A release step was completed (for example to RC or CS approver). Please check if your action is required.';
    }

    await FieldFixService._notifyRoleCodesSafe(codes, {
      type: 'field_fix_approval_pending',
      title,
      message,
      field_fix_id: id,
      link: `/field-fixes/${id}`,
      metadata: meta,
    });
    sendForWorkflowHandoff(ff, extraMetadata);
  }

  static async approveFieldFix(id, role, remarks = '', actedBy = null) {
    const ff = await FieldFixModel.findById(id);
    if (!ff) throw new Error('Field fix not found');
    const step = FieldFixService.ROLE_STEP[role];
    if (step == null) throw new Error('Invalid approval role');
    const expectedStatus = Object.entries(FieldFixService.STATUS_STEP).find(([, s]) => s === step)?.[0];
    if (ff.status !== expectedStatus) {
      throw new Error(`Field fix is not pending ${role} approval (current status: ${ff.status})`);
    }
    const nextStatus = FieldFixService.NEXT_STATUS[ff.status];
    const roleLabel = role.replace(/_/g, ' ').toUpperCase();
    await FieldFixModel.insertApprovalHistory(id, step, roleLabel, 'approved', remarks, actedBy);
    await captureVersionSnapshotsSafe(id, { name: actedBy, email: actedBy });
    const updated = await FieldFixModel.update(id, { status: nextStatus });
    const codes = FieldFixService.REMIND_ROLE_CODES_BY_STATUS[nextStatus];
    if (codes && codes.length) {
      await FieldFixService._notifyRoleCodesSafe(codes, {
        type: 'field_fix_approval_pending',
        title: `Field fix pending: ${ff.name || 'Field fix'}`,
        message: `The campaign moved to ${nextStatus.replace(/_/g, ' ')} and is waiting on the next approver.`,
        field_fix_id: id,
        link: `/field-fixes/${id}`,
        metadata: { field_fix_status: nextStatus },
      });
      const fresh = await FieldFixModel.findById(id);
      if (fresh) {
        sendForWorkflowHandoff(fresh, { event: 'qm_approval' });
      }
    }
    return updated;
  }

  static async returnFieldFix(id, role, remarks = '', actedBy = null) {
    const ff = await FieldFixModel.findById(id);
    if (!ff) throw new Error('Field fix not found');
    const step = FieldFixService.ROLE_STEP[role];
    if (step == null) throw new Error('Invalid approval role');
    const expectedStatus = Object.entries(FieldFixService.STATUS_STEP).find(([, s]) => s === step)?.[0];
    if (ff.status !== expectedStatus) {
      throw new Error(`Field fix is not pending ${role} approval (current status: ${ff.status})`);
    }
    const prevStatus = FieldFixService.PREV_STATUS[ff.status];
    const roleLabel = role.replace(/_/g, ' ').toUpperCase();
    await FieldFixModel.insertApprovalHistory(id, step, roleLabel, 'returned', remarks, actedBy);
    const updated = await FieldFixModel.update(id, {
      status: prevStatus,
      reason_for_return: remarks || null
    });
    if (ff.created_by != null) {
      await FieldFixService._bulkNotifySafe(
        [ff.created_by],
        {
          type: 'field_fix_returned',
          title: `Field fix returned: ${ff.name || 'Field fix'}`,
          message: `A QM approver returned this field fix for edits.`,
          field_fix_id: id,
          link: `/field-fixes/${id}`,
          metadata: { field_fix_status: prevStatus },
        },
        { suppressEmail: true }
      );
    }
    const freshReturn = await FieldFixModel.findById(id);
    void sendForEvent('qm_return_to_creator', freshReturn || updated, {
      remarks: remarks || '',
    }).catch((e) => log.error('QM return email failed', { err: e }));
    return updated;
  }

  static async getApprovalHistory(id) {
    const ff = await FieldFixModel.findById(id);
    if (!ff) throw new Error('Field fix not found');
    return FieldFixModel.getApprovalHistory(id);
  }

  static async getFieldFixVersions(id, user = null, scope = {}) {
    return FieldFixVersionSnapshotService.listVersions(id, user, scope);
  }

  static async getFieldFixVersionSnapshot(id, versionLabel, user = null, scope = {}) {
    return FieldFixVersionSnapshotService.getVersionSnapshot(id, versionLabel, user, scope);
  }

  static async getFieldFixVersionDiff(id, versionLabel, user = null, scope = {}) {
    return FieldFixVersionSnapshotService.getVersionDiff(id, versionLabel, user, scope);
  }

  static async getRegionReleases(id) {
    const ff = await FieldFixModel.findById(id);
    if (!ff) throw new Error('Field fix not found');
    return FieldFixModel.getRegionReleases(id);
  }

  /**
   * RO users may only see region releases that CS has explicitly released to RC,
   * scoped to their WSC region(s). Other roles receive the full release list.
   */
  static async getRegionReleasesForUser(id, user = null, scope = {}) {
    const releases = await this.getRegionReleases(id);
    const branch = effectivePortalBranch(user, scope.portal_role ?? scope.portalRole ?? null);
    if (branch !== 'ro' || !isRcPortalUser(user)) {
      return releases;
    }

    const rcRegionId = scope.rc_region_id ?? scope.rcRegionId ?? null;
    let regionIds = [];
    if (rcRegionId != null && String(rcRegionId).trim() !== '') {
      regionIds = await FieldFixModel.resolveRcRegionParamToIds(rcRegionId);
    } else {
      regionIds = await resolveAssignedRcRegionIds(user);
    }
    const allowed = new Set(regionIds.map(String).filter(Boolean));
    if (allowed.size === 0) return [];

    return releases.filter(
      (r) => r.released_to_rc_at && allowed.has(String(r.region_id)),
    );
  }

  /**
   * WSC region UUIDs an RO user may access: in their assigned/header scope AND
   * explicitly released to RC by CS Approver. Returns null for non-RO portal branch.
   */
  static async getRoReleasedRegionIds(
    fieldFixId,
    user,
    { rcRegionId = null, portalRole = null } = {},
  ) {
    const branch = effectivePortalBranch(user, portalRole);
    if (branch !== 'ro' || !isRcPortalUser(user)) {
      return null;
    }

    let allowedRegionIds = [];
    if (rcRegionId != null && String(rcRegionId).trim() !== '') {
      allowedRegionIds = await FieldFixModel.resolveRcRegionParamToIds(rcRegionId);
    } else {
      allowedRegionIds = await resolveAssignedRcRegionIds(user);
    }
    allowedRegionIds = [...new Set(allowedRegionIds.map(String).filter(Boolean))];
    if (allowedRegionIds.length === 0) {
      return new Set();
    }

    const releases = await FieldFixModel.getRegionReleases(fieldFixId);
    return new Set(
      releases
        .filter((r) => r.released_to_rc_at && allowedRegionIds.includes(String(r.region_id)))
        .map((r) => String(r.region_id)),
    );
  }

  /**
   * RO: only documents CS explicitly shared per released region (legacy: all CS regional types if no manifest).
   */
  static async filterDocumentsForRoUser(rows, releasedRegionIds, fieldFixId) {
    const { FieldFixDocumentShareModel } = await import('../models/FieldFixDocumentShareModel.js');
    const csTypes = new Set(['cover_letter', 'work_order', 'vin_list', 'region_additional', 'qm_additional']);
    const shareCache = new Map();

    const sharedForRegion = async (rid) => {
      if (shareCache.has(rid)) return shareCache.get(rid);
      const ids = await FieldFixDocumentShareModel.listDocumentIdsByTarget(fieldFixId, {
        regionId: rid,
        toRole: 'RC',
      });
      shareCache.set(rid, ids);
      return ids;
    };

    const out = [];
    for (const r of rows || []) {
      if (r.document_type === 'other') {
        out.push(r);
        continue;
      }
      const docId = String(r.id);
      let addedViaShare = false;

      // Share manifest: QM docs have no region_id but are linked per released region.
      for (const rid of releasedRegionIds) {
        const sharedIds = await sharedForRegion(rid);
        if (sharedIds.length > 0 && sharedIds.includes(docId)) {
          out.push(r);
          addedViaShare = true;
          break;
        }
      }
      if (addedViaShare) continue;

      // Legacy: no manifest — CS regional docs for released regions only.
      const rid = r.region_id ? String(r.region_id) : null;
      if (!rid || !releasedRegionIds.has(rid)) continue;
      const sharedIds = await sharedForRegion(rid);
      if (sharedIds.length === 0 && csTypes.has(r.document_type)) out.push(r);
    }
    return out;
  }

  /** GD: documents RC cascaded via share manifest (`other` + selected CS/QM artifacts). */
  static async filterDocumentsForGdUser(rows, fieldFixId) {
    const { FieldFixDocumentShareModel } = await import('../models/FieldFixDocumentShareModel.js');
    const gdIds = new Set(await FieldFixDocumentShareModel.listGdDocumentIds(fieldFixId));
    if (gdIds.size === 0) {
      return (rows || []).filter((r) => r.document_type === 'other');
    }
    return (rows || []).filter((r) => gdIds.has(String(r.id)));
  }

  /**
   * GD download/preview: allow only documents in the RC→GD cascade manifest.
   */
  static async assertGdDocumentAccess(user, portalRole, fieldFixId, documentId) {
    const branch = effectivePortalBranch(user, portalRole);
    if (branch !== 'gd' || !isGdPortalUser(user)) {
      return;
    }
    const { FieldFixDocumentShareModel } = await import('../models/FieldFixDocumentShareModel.js');
    const gdIds = await FieldFixDocumentShareModel.listGdDocumentIds(fieldFixId);
    if (gdIds.length === 0) {
      const doc = await FieldFixDocumentModel.findByIdForFieldFix(documentId, fieldFixId);
      if (doc && doc.document_type !== 'other') {
        const err = new Error('This document has not been released to GD yet.');
        err.status = 403;
        err.code = 'GD_DOCUMENTS_NOT_AVAILABLE';
        throw err;
      }
      return;
    }
    if (!gdIds.includes(String(documentId))) {
      const err = new Error('This document was not included in the release to GD.');
      err.status = 403;
      err.code = 'GD_DOCUMENTS_NOT_AVAILABLE';
      throw err;
    }
  }

  static async assertRoDocumentAccess(fieldFixId, user, doc, { rcRegionId = null, portalRole = null } = {}) {
    const releasedIds = await this.getRoReleasedRegionIds(fieldFixId, user, { rcRegionId, portalRole });
    if (!releasedIds) return;
    const filtered = await this.filterDocumentsForRoUser([doc], releasedIds, fieldFixId);
    if (!filtered.length) {
      const err = new Error('This document has not been released to RC for your region scope.');
      err.status = 403;
      err.code = 'RC_DOCUMENTS_NOT_RELEASED';
      throw err;
    }
  }

  /** @deprecated use assertGdDocumentAccess */
  static assertGdGeneratedDocumentAccess(user, portalRole, documentType) {
    const branch = effectivePortalBranch(user, portalRole);
    if (branch !== 'gd' || !isGdPortalUser(user)) {
      return;
    }
    if (documentType === 'cover_letter' || documentType === 'work_order') {
      const err = new Error(
        'Cover letter and work order are prepared by QM and CS for internal use. ' +
          'Dealer documents are provided by your Regional Center.',
      );
      err.status = 403;
      err.code = 'GD_DOCUMENTS_NOT_AVAILABLE';
      throw err;
    }
  }

  static isGdPortalBranch(user, portalRole = null) {
    return effectivePortalBranch(user, portalRole) === 'gd' && isGdPortalUser(user);
  }

  /**
   * Resolve the WSC region UUID for a CS regional document download/preview.
   * RO users are restricted to regions with `released_to_rc_at` in their scope.
   */
  static async resolveRoRegionalDocumentRegionId(
    fieldFixId,
    user,
    { regionId = null, rcRegionId = null, portalRole = null } = {},
  ) {
    const branch = effectivePortalBranch(user, portalRole);
    if (branch !== 'ro' || !isRcPortalUser(user)) {
      return regionId ? String(regionId) : null;
    }

    const releasedIds = await this.getRoReleasedRegionIds(fieldFixId, user, { rcRegionId, portalRole });
    if (!releasedIds || releasedIds.size === 0) {
      const err = new Error('Documents have not been released to RC for this region');
      err.status = 403;
      throw err;
    }

    if (regionId != null && String(regionId).trim() !== '') {
      const rid = String(regionId).trim();
      if (!releasedIds.has(rid)) {
        const err = new Error('Documents have not been released to RC for this region');
        err.status = 403;
        throw err;
      }
      return rid;
    }

    return [...releasedIds][0];
  }

  static async upsertRegionRelease(id, regionId, data, actingUser = null) {
    const ff = await FieldFixModel.findById(id);
    if (!ff) throw new Error('Field fix not found');

    const statusBefore = String(ff.status ?? '');

    const releasingRc = !!(data && data.released_to_rc_at);
    const releasingCs = !!(data && data.released_to_cs_approver_at);

    if (releasingRc || releasingCs) {
      // Region must actually contain VIN rows for this field fix; otherwise
      // an APAC release could leak Turkey VINs (and vice versa) just because
      // the field fix was created with a primary region. We rely on the
      // VIN-affected region set rather than `field_fixes.region_id`.
      const affected = await FieldFixModel.getVinAffectedRegionIds(id);
      const affectedSet = new Set((affected || []).map((rid) => String(rid)));
      if (!affectedSet.has(String(regionId))) {
        const err = new Error(
          'This region has no VINs in the field fix and cannot be released. Re-check the VIN list region segregation.'
        );
        err.statusCode = 400;
        throw err;
      }
    }

    if (releasingRc) {
      // If releasing to RC, ensure status is at least pending_rc so RC users can see it.
      // Allow transition from CS-HQ (after sign-off) as well.
      if (['pending_cs_approval', 'approved', 'pending_cshq'].includes(ff.status)) {
        await FieldFixModel.update(id, { status: 'pending_rc' });
      }
    }

    if (releasingCs) {
      // CS Approver queue is keyed off `pending_cs_approval`. Allow from CS-HQ work states only.
      // Reset sign-off so records grandfathered with cs_approver_signed_off=true still enter a real review cycle.
      if (ff.status === 'pending_cshq' || ff.status === 'hold') {
        await FieldFixModel.update(id, {
          status: 'pending_cs_approval',
          cs_approver_signed_off: false,
        });
      }
    }

    const result = await FieldFixModel.upsertRegionRelease(id, regionId, data);
    const after = await FieldFixModel.findById(id);

    // Record CS-HQ -> RC release as step 5 / 'CS HQ' / 'released' the first time
    // any region transitions the field fix to pending_rc, so the pipeline
    // timeline can show the precise CS-HQ release timestamp.
    if (
      releasingRc &&
      statusBefore !== 'pending_rc' &&
      after &&
      String(after.status ?? '') === 'pending_rc'
    ) {
      await FieldFixModel.insertApprovalHistoryIfMissing(
        id,
        5,
        'CS HQ',
        'released',
        'Released to RC',
        actedByName(actingUser)
      );
    }

    if (after && String(after.status ?? '') !== statusBefore) {
      await FieldFixService._notifyWorkflowHandoffForFieldFix(after, { event: 'region_release' });
    }
    return result;
  }

  /** CS-HQ user submits field fix for CS Approver review (pending_cshq → pending_cs_approval). */
  static async submitToCsApproval(id, user) {
    if (!userHasRoleCode(user, 'CS_HQ_USER')) {
      throw new Error('Only CS-HQ users can submit for CS approval');
    }
    const ff = await FieldFixModel.findById(id);
    if (!ff) throw new Error('Field fix not found');
    if (ff.status !== 'pending_cshq') {
      throw new Error('Field fix must be pending CS-HQ review to submit for CS approval');
    }
    if (ff.cs_approver_signed_off) {
      throw new Error('CS approver has already signed off');
    }
    const updated = await FieldFixModel.update(id, { status: 'pending_cs_approval' });
    await FieldFixService._notifyRoleCodesSafe(['CS_APPROVER'], {
      type: 'field_fix_approval_pending',
      title: `CS approval required: ${ff.name || 'Field fix'}`,
      message: 'A field fix was submitted for CS Approver review.',
      field_fix_id: id,
      link: `/field-fixes/${id}`,
      metadata: { field_fix_status: 'pending_cs_approval' },
    });
    void sendForEvent('cs_approver_pending', updated).catch((e) =>
      log.error('CS approver pending email failed', { err: e })
    );
    return updated;
  }

  /** CS Approver approves (pending_cs_approval → pending_cshq with cs_approver_signed_off). */
  static async approveCsApproval(id, remarks, user) {
    if (!userHasRoleCode(user, 'CS_APPROVER')) {
      throw new Error('Only CS Approvers can approve');
    }
    const ff = await FieldFixModel.findById(id);
    if (!ff) throw new Error('Field fix not found');
    if (ff.status !== 'pending_cs_approval') {
      throw new Error('Field fix is not pending CS approval');
    }
    await FieldFixModel.insertApprovalHistory(
      id,
      6,
      'CS APPROVER',
      'approved',
      remarks || '',
      actedByName(user)
    );
    const updated = await FieldFixModel.update(id, {
      status: 'pending_cshq',
      cs_approver_signed_off: true,
    });
    await FieldFixService._notifyRoleCodesSafe(['CS_HQ_USER'], {
      type: 'field_fix_approval_pending',
      title: `CS approver signed off: ${ff.name || 'Field fix'}`,
      message: 'CS Approver approved this campaign. CS-HQ can continue region release steps.',
      field_fix_id: id,
      link: `/field-fixes/${id}`,
      metadata: { field_fix_status: 'pending_cshq' },
    });
    sendForWorkflowHandoff(updated, { event: 'cs_approver_signed_off' });
    return updated;
  }

  /** CS Approver returns to CS-HQ (pending_cs_approval → pending_cshq, no sign-off). */
  static async returnCsApproval(id, remarks, user) {
    if (!userHasRoleCode(user, 'CS_APPROVER')) {
      throw new Error('Only CS Approvers can return');
    }
    const ff = await FieldFixModel.findById(id);
    if (!ff) throw new Error('Field fix not found');
    if (ff.status !== 'pending_cs_approval') {
      throw new Error('Field fix is not pending CS approval');
    }
    const r = (remarks || '').trim();
    if (!r) {
      throw new Error('Remarks are required when returning');
    }
    await FieldFixModel.insertApprovalHistory(
      id,
      6,
      'CS APPROVER',
      'returned',
      r,
      actedByName(user)
    );
    /** QM Creator edits and re-releases (full chain or direct back to CS Approver). */
    const updated = await FieldFixModel.update(id, {
      status: 'returned_to_creator',
      cs_approver_signed_off: false,
      remarks: r,
      reason_for_return: r,
    });
    await FieldFixModel.clearRegionReleaseMilestones(id);
    if (ff.created_by != null) {
      await FieldFixService._bulkNotifySafe(
        [ff.created_by],
        {
          type: 'field_fix_returned',
          title: `CS approver returned your field fix: ${ff.name || 'Field fix'}`,
          message: r,
          field_fix_id: id,
          link: `/field-fixes/${id}`,
          metadata: { field_fix_status: 'returned_to_creator' },
        },
        { suppressEmail: true }
      );
    }
    void sendForEvent('cs_approver_return_to_creator', updated, { remarks: r }).catch((e) =>
      log.error('CS approver return email failed', { err: e })
    );
    return updated;
  }

  /**
   * CS-HQ returns the campaign to the QM creator for edits and re-release (pending_cshq or hold → returned_to_creator).
   * Step 5 in approval history enables direct re-release back to pending_cshq.
   */
  static async cshqReturnToQmCreator(id, remarks, user) {
    if (!userHasRoleCode(user, 'CS_HQ_USER')) {
      throw new Error('Only CS-HQ users can return to QM creator');
    }
    const ff = await FieldFixModel.findById(id);
    if (!ff) throw new Error('Field fix not found');
    if (!['pending_cshq', 'hold'].includes(ff.status)) {
      throw new Error('Field fix must be pending CS-HQ review or on hold to return to QM creator');
    }
    const r = (remarks || '').trim();
    if (!r) {
      throw new Error('Remarks are required when returning');
    }
    await FieldFixModel.insertApprovalHistory(
      id,
      5,
      'CS HQ',
      'returned',
      r,
      actedByName(user)
    );
    const updatedCshq = await FieldFixModel.update(id, {
      status: 'returned_to_creator',
      cs_approver_signed_off: false,
      remarks: r,
      reason_for_return: r,
    });
    await FieldFixModel.clearRegionReleaseMilestones(id);
    if (ff.created_by != null) {
      await FieldFixService._bulkNotifySafe(
        [ff.created_by],
        {
          type: 'field_fix_returned',
          title: `CS-HQ returned your field fix: ${ff.name || 'Field fix'}`,
          message: r,
          field_fix_id: id,
          link: `/field-fixes/${id}`,
          metadata: { field_fix_status: 'returned_to_creator' },
        },
        { suppressEmail: true }
      );
    }
    void sendForEvent('cshq_return_to_creator', updatedCshq, { remarks: r }).catch((e) =>
      log.error('CS-HQ return email failed', { err: e })
    );
    return updatedCshq;
  }

  static async deleteFieldFix(id) {
    const deleted = await FieldFixModel.delete(id);
    if (!deleted) {
      throw new Error('Field fix not found');
    }
    return deleted;
  }

  static async uploadTechnicalDocuments(fieldFixId, files, userId) {
    if (!isAzureBlobConfigured()) {
      const err = new Error('Azure blob storage is not configured');
      err.statusCode = 503;
      throw err;
    }
    const ff = await FieldFixModel.findById(fieldFixId);
    if (!ff) {
      throw new Error('Field fix not found');
    }

    const container = getFieldFixContainerName();
    const uploaded = [];

    const slots = [
      { field: 'qm_document', documentType: 'qm_document', folder: 'qm' },
      { field: 'region_document', documentType: 'region_document', folder: 'region' },
    ];

    for (const { field, documentType, folder } of slots) {
      const file = files?.[field]?.[0];
      if (!file?.buffer) continue;

      if (file.size > TECH_UPLOAD_MAX_BYTES) {
        throw new Error('File too large (max 10MB)');
      }
      const mime = file.mimetype || 'application/octet-stream';
      if (!TECH_UPLOAD_MIMES.has(mime)) {
        throw new Error(`Unsupported file type: ${mime}`);
      }

      const existing = await FieldFixDocumentModel.findByFieldFixAndType(fieldFixId, documentType);
      if (existing) {
        await deleteBlobIfExists(container, existing.file_path);
        await FieldFixDocumentModel.deleteById(null, existing.id);
      }

      const safe = sanitizeBlobFileName(file.originalname);
      const blobPath = `field-fixes/${fieldFixId}/${folder}/${Date.now()}-${Math.round(Math.random() * 1e9)}-${safe}`;
      await uploadBlobBuffer(container, blobPath, file.buffer, mime);

      const row = await FieldFixDocumentModel.insert({
        field_fix_id: fieldFixId,
        document_type: documentType,
        file_name: file.originalname,
        file_path: blobPath,
        file_size: file.size,
        mime_type: mime,
        is_auto_generated: false,
        created_by: userId,
      });
      uploaded.push(row);
    }

    return uploaded;
  }

  /**
   * Append-only multi-file upload for "additional" documents.
   *
   * - kind === 'qm_additional'      → regionId must be null/undefined.
   *                                   Used at QM creator stage.
   * - kind === 'region_additional'  → regionId is required and must be one of
   *                                   the regions covered by this field fix.
   *                                   Used by CS-HQ / CS Approver per region.
   *
   * Multiple rows allowed per (field_fix_id, region_id, kind). Each call
   * appends new rows; the legacy single-slot index from migration 041 only
   * constrains qm_document/region_document and is unaffected.
   */
  static async uploadAdditionalDocuments(fieldFixId, files, { kind, regionId } = {}, userId) {
    if (!isAzureBlobConfigured()) {
      const err = new Error('Azure blob storage is not configured');
      err.statusCode = 503;
      throw err;
    }
    if (kind !== 'qm_additional' && kind !== 'region_additional') {
      const err = new Error('Invalid document kind');
      err.statusCode = 400;
      throw err;
    }
    const ff = await FieldFixModel.findById(fieldFixId);
    if (!ff) {
      throw new Error('Field fix not found');
    }

    let normalizedRegionId = null;
    if (kind === 'region_additional') {
      const candidate = regionId != null && String(regionId).trim() !== '' ? String(regionId).trim() : null;
      if (!candidate) {
        const err = new Error('region_id is required for region_additional uploads');
        err.statusCode = 400;
        throw err;
      }
      // Validate region is in scope of the field fix (VIN-affected regions
      // OR the FF's primary region).
      const affected = await FieldFixModel.getVinAffectedRegionIds(fieldFixId);
      const inScope = (affected || []).includes(candidate) || ff.region_id === candidate;
      if (!inScope) {
        const err = new Error('Region is not part of this field fix');
        err.statusCode = 400;
        throw err;
      }
      normalizedRegionId = candidate;
    }

    const list = Array.isArray(files) ? files : [];
    if (list.length === 0) {
      return [];
    }

    const container = getFieldFixContainerName();
    const folder = kind === 'qm_additional'
      ? 'qm-additional'
      : `region-additional/${normalizedRegionId}`;

    const inserted = [];
    for (const file of list) {
      if (!file?.buffer) continue;
      if (file.size > TECH_UPLOAD_MAX_BYTES) {
        const err = new Error('File too large (max 10MB)');
        err.statusCode = 400;
        throw err;
      }
      const mime = file.mimetype || 'application/octet-stream';
      if (!TECH_UPLOAD_MIMES.has(mime)) {
        const err = new Error(`Unsupported file type: ${mime}`);
        err.statusCode = 400;
        throw err;
      }
      const safe = sanitizeBlobFileName(file.originalname);
      const blobPath = `field-fixes/${fieldFixId}/${folder}/${Date.now()}-${Math.round(Math.random() * 1e9)}-${safe}`;
      await uploadBlobBuffer(container, blobPath, file.buffer, mime);

      const row = await FieldFixDocumentModel.insert({
        field_fix_id: fieldFixId,
        region_id: normalizedRegionId,
        document_type: kind,
        file_name: file.originalname,
        file_path: blobPath,
        file_size: file.size,
        mime_type: mime,
        is_auto_generated: false,
        created_by: userId,
      });
      inserted.push(row);
    }

    return inserted;
  }

  /**
   * Append-only upload of dealer-facing documents RO cascades to GD (`other` rows).
   */
  static async uploadGdDealerDocuments(fieldFixId, files, actingUser = null, userId = null) {
    if (!isRcPortalUser(actingUser)) {
      const err = new Error('Only RC users can upload dealer documents');
      err.statusCode = 403;
      throw err;
    }
    if (!isAzureBlobConfigured()) {
      const err = new Error('Azure blob storage is not configured');
      err.statusCode = 503;
      throw err;
    }
    const ff = await FieldFixModel.findById(fieldFixId);
    if (!ff) {
      throw new Error('Field fix not found');
    }

    const list = Array.isArray(files) ? files : [];
    if (list.length === 0) {
      return [];
    }

    const container = getFieldFixContainerName();
    const inserted = [];
    for (const file of list) {
      if (!file?.buffer) continue;
      if (file.size > TECH_UPLOAD_MAX_BYTES) {
        const err = new Error('File too large (max 10MB)');
        err.statusCode = 400;
        throw err;
      }
      const mime = file.mimetype || 'application/octet-stream';
      if (!TECH_UPLOAD_MIMES.has(mime)) {
        const err = new Error(`Unsupported file type: ${mime}`);
        err.statusCode = 400;
        throw err;
      }
      const safe = sanitizeBlobFileName(file.originalname);
      const blobPath = `field-fixes/${fieldFixId}/gd-dealer/${Date.now()}-${Math.round(Math.random() * 1e9)}-${safe}`;
      await uploadBlobBuffer(container, blobPath, file.buffer, mime);

      const row = await FieldFixDocumentModel.insert({
        field_fix_id: fieldFixId,
        region_id: null,
        document_type: 'other',
        file_name: file.originalname,
        file_path: blobPath,
        file_size: file.size,
        mime_type: mime,
        is_auto_generated: false,
        created_by: userId,
      });
      inserted.push(row);
    }

    return inserted;
  }

  /**
   * Delete an "additional" document (qm_additional or region_additional).
   * Removes the blob and the DB row. Authz is intentionally light here -
   * controller is responsible for role/region checks. We still verify the
   * document belongs to the given field fix and is one of the deletable
   * types (the legacy qm_document/region_document slots are not removable
   * via this path).
   */
  static async deleteAdditionalDocument(fieldFixId, docId) {
    const doc = await FieldFixDocumentModel.findByIdForFieldFix(docId, fieldFixId);
    if (!doc) {
      const err = new Error('Document not found');
      err.statusCode = 404;
      throw err;
    }
    if (
      doc.document_type !== 'qm_additional' &&
      doc.document_type !== 'region_additional' &&
      doc.document_type !== 'other'
    ) {
      const err = new Error('Document is not user-deletable');
      err.statusCode = 400;
      throw err;
    }
    if (isAzureBlobConfigured() && doc.file_path) {
      const container = getFieldFixContainerName();
      try {
        await deleteBlobIfExists(container, doc.file_path);
      } catch (e) {
        // best-effort blob cleanup; still proceed to drop the row.
        log.warn('Blob delete failed during document removal', { err: e, blobPath: doc.file_path });
      }
    }
    await FieldFixDocumentModel.deleteById(null, doc.id);
    return { ok: true, id: doc.id };
  }

  /**
   * @param {string} id — field fix UUID
   * @param {string} type — cover_letter | work_order | vin_list | qm_document | region_document
   * @param {{
   *   regionId?: string | null,
   *   rcRegionId?: string | null,
   *   gdCountry?: string | null,
   *   user?: object,
   * }} [options] — region UUID for scoped docs; RC/GD scope for VIN exports; `user` for audit paths on generated files
   */
  static async generateDocument(id, type, options = {}) {
    const regionId = options.regionId ? String(options.regionId) : null;
    const gdCountryOpt =
      options.gdCountry != null && String(options.gdCountry).trim() !== ''
        ? String(options.gdCountry).trim()
        : null;
    const rcRegionIdOpt =
      options.rcRegionId != null && String(options.rcRegionId).trim() !== ''
        ? String(options.rcRegionId).trim()
        : null;
    const actingUser = options.user ?? null;
    const ff = await FieldFixModel.findByIdForDocument(id);
    if (!ff) {
      throw new Error('Field fix not found');
    }

    let fileName = '';
    let contentType = '';

    if (type === 'cover_letter') {
      const cfg = regionId
        ? getCsCoverLetterTemplateConfig(ff.campaign_type)
        : getQmCoverLetterTemplateConfig(ff.campaign_type);
      contentType = cfg.contentType;
      const qmLabel = ff.ff_qm_code_number || ff.cft_number || 'Draft';
      fileName = regionId
        ? `Cover_Letter_${qmLabel}_region_${regionId.slice(0, 8)}.docx`
        : `Cover_Letter_${qmLabel}.docx`;

      const ctx = await buildFieldFixDocumentContext(id, { regionId });

      /**
       * Build the cover letter directly from the field fix data so the downloaded DOCX
       * matches the in-app preview. The legacy template path is kept behind an env flag
       * (FIELD_FIX_COVER_LETTER_USE_TEMPLATE=true) for emergencies — but those template
       * .docx files have no `{{placeholders}}`, so docxtemplater can't merge user data.
       */
      let buffer;
      if (String(process.env.FIELD_FIX_COVER_LETTER_USE_TEMPLATE || '').toLowerCase() === 'true') {
        let templateBuf;
        try {
          templateBuf = await loadFieldFixTemplateBuffer(cfg.fileName);
        } catch (e) {
          if (e.code === 'TEMPLATE_NOT_FOUND' && cfg.fallbackFileName && cfg.fileName !== cfg.fallbackFileName) {
            templateBuf = await loadFieldFixTemplateBuffer(cfg.fallbackFileName);
          } else {
            throw e;
          }
        }
        buffer = renderDocxTemplate(templateBuf, ctx);
      } else {
        buffer = renderCoverLetterDocx(ctx);
      }

      await tryPersistGeneratedDocument({
        fieldFixId: ff.id,
        docType: 'cover_letter',
        buffer,
        contentType,
        downloadFileName: fileName,
        user: actingUser,
        regionId,
      });
      return { buffer, fileName, contentType, type: 'buffer' };

    } else if (type === 'work_order') {
      const cfg = regionId
        ? getCsWorkOrderTemplateConfig(ff.campaign_type)
        : getQmWorkOrderTemplateConfig(ff.campaign_type);
      contentType = cfg.contentType;
      const ctx = await buildFieldFixDocumentContext(id, { regionId });
      const regionBlock = Array.isArray(ctx.region_blocks) ? ctx.region_blocks[0] : null;
      const fileScopeLabel = regionId
        ? (regionBlock?.region_code || regionBlock?.region_name || `region_${regionId.slice(0, 8)}`)
        : (ff.wsc_code || 'Draft');
      fileName = regionId
        ? `Work_Order_${String(fileScopeLabel).replace(/[^\w.-]+/g, '_')}_region_${regionId.slice(0, 8)}.xlsx`
        : `Work_Order_${String(fileScopeLabel).replace(/[^\w.-]+/g, '_')}.xlsx`;

      let templateBuf;
      try {
        templateBuf = await loadFieldFixTemplateBuffer(cfg.fileName);
      } catch (e) {
        if (e.code === 'TEMPLATE_NOT_FOUND' && cfg.fallbackFileName && cfg.fileName !== cfg.fallbackFileName) {
          templateBuf = await loadFieldFixTemplateBuffer(cfg.fallbackFileName);
        } else {
          throw e;
        }
      }
      const styledTemplateBuf = await ensureStyledWorkOrderTemplate(templateBuf);
      const buffer = await renderWorkOrderXlsx(styledTemplateBuf, ctx);
      await tryPersistGeneratedDocument({
        fieldFixId: ff.id,
        docType: 'work_order',
        buffer,
        contentType,
        downloadFileName: fileName,
        user: actingUser,
        regionId,
      });
      return { buffer, fileName, contentType, type: 'buffer' };

    } else if (type === 'vin_list') {
      fileName = `VIN_List_${ff.wsc_code || ff.name.replace(/\s+/g, '_')}.xlsx`;
      if (regionId) {
        fileName = `VIN_List_${ff.wsc_code || 'FF'}_region_${regionId.slice(0, 8)}.xlsx`;
      }
      contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      let vins = await FieldFixModel.getVins(id);
      if (regionId) {
        const vinStrings = vins.map((v) => v.vin).filter(Boolean);
        const { valid } = await VinModel.validateVins(vinStrings);
        const byVin = new Map(valid.map((r) => [String(r.vin).toUpperCase(), r]));
        vins = vins.filter((v) => {
          if (v.vin_region_id != null) return String(v.vin_region_id) === regionId;
          const row = byVin.get(String(v.vin).toUpperCase());
          return row && String(row.region_id || '') === regionId;
        });
      }
      if (isRcPortalUser(actingUser)) {
        // Resolve the RO scope param (which may be a region-center name like
        // "Asia Pacific" or a WSC region UUID) into the actual list of WSC
        // region UUIDs, then intersect with the user's assigned RO regions
        // and fall back to assigned regions when no scope is provided. This
        // keeps the exported VIN list aligned to what the RO sees in the
        // detail view and prevents leaking VINs across ROs.
        let assignedIds = [];
        try {
          const assigned = await resolveAssignedRcRegionIds(actingUser);
          assignedIds = Array.isArray(assigned) ? assigned.map(String) : [];
        } catch (_e) {
          assignedIds = [];
        }
        let resolvedFromScope = [];
        if (rcRegionIdOpt) {
          try {
            const fromScope = await FieldFixModel.resolveRcRegionParamToIds(rcRegionIdOpt);
            resolvedFromScope = Array.isArray(fromScope) ? fromScope.map(String) : [];
          } catch (_e) {
            resolvedFromScope = [];
          }
        }
        let scopedRegionIds;
        if (resolvedFromScope.length > 0 && assignedIds.length > 0) {
          const allowed = new Set(assignedIds);
          scopedRegionIds = resolvedFromScope.filter((rid) => allowed.has(rid));
        } else if (resolvedFromScope.length > 0) {
          scopedRegionIds = resolvedFromScope;
        } else {
          scopedRegionIds = assignedIds;
        }
        vins = filterVinsForClientScope(vins, { rcRegionIds: scopedRegionIds });
      }
      if (isGdPortalUser(actingUser)) {
        const labels = gdCountryLabelsFromUser(actingUser);
        const g = gdCountryOpt ? gdCountryOpt.trim().toLowerCase() : '';
        if (g && labels.includes(g)) {
          vins = filterVinsForClientScope(vins, { gdCountry: gdCountryOpt });
        } else if (labels.length) {
          vins = filterVinsToGdLabels(vins, labels);
        }
      }

      const emptyVinSheetRow = Object.fromEntries(VIN_LIST_XLSX_HEADERS.map((h) => [h, '']));
      const vinData = vins.map((v) => ({
        VIN: v.vin,
        Type: vinExportTypeColumn(v),
        'Production Date': vinExportProductionDate(v),
        Region: vinExportRegionDisplay(v),
        Country: vinExportCountryDisplay(v),
        Status: v.status,
        'Labor Hours': v.labor_hours,
        'Target Date': v.target_date ? new Date(v.target_date).toISOString().split('T')[0] : '',
      }));

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(vinData.length > 0 ? vinData : [emptyVinSheetRow], {
        header: VIN_LIST_XLSX_HEADERS,
      });
      XLSX.utils.book_append_sheet(wb, ws, "VIN List");

      const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
      await tryPersistGeneratedDocument({
        fieldFixId: ff.id,
        docType: 'vin_list',
        buffer,
        contentType,
        downloadFileName: fileName,
        user: actingUser,
        regionId,
      });
      return { buffer, fileName, contentType, type: 'buffer' };

    } else if (type === 'qm_document' || type === 'region_document') {
      const row = await FieldFixDocumentModel.findByFieldFixAndType(id, type);
      if (!row) {
        throw new Error('Document not found');
      }
      if (!isAzureBlobConfigured()) {
        throw new Error('Blob storage is not configured');
      }
      return {
        type: 'blob_pipe',
        containerName: getFieldFixContainerName(),
        blobPath: row.file_path,
        fileName: row.file_name,
        contentType: row.mime_type || 'application/octet-stream',
      };
    } else {
      throw new Error('Invalid document type');
    }
  }

  static async previewWscSegregation(body = {}) {
    const {
      wscCodes = [],
      procedures = [],
      vinByProcedure = {},
      vinDetailByProcedure = null,
    } = body;

    const countryRows = await loadCountryRows();
    const countryById = buildCountryByIdMap(countryRows);
    const allVins = new Set();
    (Array.isArray(procedures) ? procedures : []).forEach((proc, idx) => {
      normalizeVinEntriesForProcedure(proc, idx + 1, vinDetailByProcedure, vinByProcedure).forEach((e) => {
        if (e.vin) allVins.add(e.vin);
      });
    });
    const allVinsArr = [...allVins];
    const invalid_vins = formatInvalidVinsFromList(allVinsArr);

    const { valid: masterRows } = await VinModel.validateVins(allVinsArr);
    const masterMap = new Map(masterRows.map((r) => [String(r.vin).toUpperCase(), r]));

    const rows = [];
    const unmappedByVin = new Map();

    (Array.isArray(procedures) ? procedures : []).forEach((proc, idx) => {
      const orderNo = idx + 1;
      const entries = normalizeVinEntriesForProcedure(proc, orderNo, vinDetailByProcedure, vinByProcedure);
      const vinsByWsc = new Map();
      entries.forEach((item) => {
        if (!item.vin || invalid_vins.includes(item.vin)) return;
        const master = masterMap.get(item.vin);
        const uploadLookup = matchCountryFromRows(countryRows, {
          countryCode: item.countryCode,
          countryName: item.countryName,
        });
        const { countryId, countryRegionId, countryMarketBucketId, countryMarketBucketCode } =
          resolveVinCountryContext(uploadLookup, master, countryById);
        const res = resolveWscForVinSync(
          { countryId, countryRegionId, countryMarketBucketId, countryMarketBucketCode },
          wscCodes
        );
        if (!res.resolved_wsc_code) {
          if (!unmappedByVin.has(item.vin)) {
            const countryName =
              firstNonEmptyVinMeta(
                item.countryName,
                master?.country_name,
                countryId ? countryById.get(String(countryId))?.name : null
              ) || 'Unknown country';
            unmappedByVin.set(item.vin, {
              vin: item.vin,
              country_name: countryName,
              bucket_code: countryMarketBucketCode || null,
            });
          }
          return;
        }
        const list = vinsByWsc.get(res.resolved_wsc_code) || [];
        list.push(item.vin);
        vinsByWsc.set(res.resolved_wsc_code, list);
      });

      vinsByWsc.forEach((vins, wsc_code) => {
        const sortedVins = [...vins].sort((a, b) => a.localeCompare(b));
        rows.push({
          wsc_code,
          order_number: orderNo,
          field_fix_code: buildFalconFieldFixCode(wsc_code, orderNo),
          procedure: proc.description || '',
          part_number: proc.partNumber || proc.part_number || null,
          labour_hours: Number(proc.laborTime || proc.labor_time || 0),
          vins: sortedVins,
          vin_count: sortedVins.length,
        });
      });
    });

    rows.sort(
      (a, b) =>
        a.field_fix_code.localeCompare(b.field_fix_code) ||
        a.wsc_code.localeCompare(b.wsc_code) ||
        a.order_number - b.order_number
    );

    const unmapped_vin_details = Array.from(unmappedByVin.values());

    return {
      invalid_vins,
      unmapped_vins: unmapped_vin_details.map((d) => d.vin),
      unmapped_vin_details,
      preview_rows: rows,
    };
  }

  static async createBulkFieldFixes(data, actingUser = null) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      data = normalizeFieldFixPayload(data);

      const roleName = actingUser?.roles?.[0]?.name || 'Creator';

      const wscCodes = Array.isArray(data.wscCodes) ? data.wscCodes : [];
      const procedures = Array.isArray(data.procedures) ? data.procedures : [];
      const vinByProcedure = data.vinByProcedure || {};
      const vinDetailByProcedure = data.vinDetailByProcedure ?? data.vin_detail_by_procedure ?? null;

      const preview = await FieldFixService.previewWscSegregation({
        wscCodes,
        procedures,
        vinByProcedure,
        vinDetailByProcedure,
      });
      if (preview.invalid_vins.length > 0) {
        throw new Error(
          `Invalid VIN format: ${preview.invalid_vins.slice(0, 5).join(', ')}${preview.invalid_vins.length > 5 ? '...' : ''}`
        );
      }
      if (preview.unmapped_vins.length > 0) {
        throw new Error(formatUnmappedVinError(preview.unmapped_vin_details));
      }

      const created = [];
      const combinedWsc = wscCodes.map(w => w.wsc_code).filter(Boolean).join(', ');

      const payload = {
        ...data,
        wsc_code: combinedWsc,
        region_id: wscCodes[0]?.region_id || data.region_id || null,
        // planned budgets
        planned_oem_parts_cost: data.partsCost || 0,
        planned_labour_cost: data.laborCost || 0,
        planned_services_cost: data.serviceCost || 0,
        planned_non_oem_cost: data.nonOemPartsCost || 0,
        planned_jimuhi_cost:
          data.jimuhiCost != null && data.jimuhiCost !== '' ? Number(data.jimuhiCost) : null,
      };

      let wasAutoApproved = false;
      if (payload.status === 'pending_fa_staff') {
        await FieldFixService.assertCreatorProfileSignatureForSubmit(actingUser);
        payload.status = getInitialApprovalStatus(payload.status);
        wasAutoApproved = true;
      }

      let ff;
      /** Prefer explicit id from edit flow so we never update/re-release a different row than `?edit=`. */
      const requestedId =
        payload.id != null && String(payload.id).trim() !== '' ? String(payload.id).trim() : null;
      let existing = null;
      if (requestedId) {
        existing = await FieldFixModel.findById(requestedId);
        if (!existing) {
          const err = new Error('Field fix not found');
          err.statusCode = 404;
          throw err;
        }
      }
      if (!existing && payload.wsc_code) {
        existing = await FieldFixModel.findByWscCode(payload.wsc_code);
      }
      if (existing) {
        ff = await FieldFixModel.update(existing.id, payload, client);
      } else {
        ff = await FieldFixModel.create(payload, client);
      }

      if (wasAutoApproved && ff?.id) {
        await FieldFixModel.insertApprovalHistory(
          ff.id,
          1,
          'FA STAFF',
          'approved',
          `Auto-approved upon submission by ${roleName}`,
          actingUser?.name ?? null,
          client
        );
      }

      await FieldFixModel.saveProcedures(ff.id, procedures, client);

      const consolidated = await buildConsolidatedVinRowsForPersistence({
        procedures,
        wscCodes,
        vinDetailByProcedure,
        vinByProcedure,
        fieldFixData: payload,
        client,
      });
      const missingWsc = consolidated.filter((r) => !r.resolved_wsc_code);
      if (missingWsc.length > 0) {
        throw new Error(
          `Unable to resolve WSC for VINs (select WSC codes on the field fix): ${missingWsc
            .slice(0, 5)
            .map((x) => x.vin)
            .join(', ')}${missingWsc.length > 5 ? '...' : ''}`
        );
      }
      await FieldFixModel.replaceAllFieldFixVins(ff.id, consolidated, payload, client);
      created.push(ff);

      await client.query('COMMIT');
      for (const row of created) {
        if (row?.id) {
          const fresh = await FieldFixModel.findById(row.id);
          if (wasAutoApproved) {
            await FieldFixService._stampCreatorSignatureOnSubmit(fresh.id, actingUser);
          }
          await FieldFixService._notifyWorkflowHandoffForFieldFix(fresh, { event: 'bulk_create_submit' });
        }
      }
      return { fieldFixes: created, preview };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /** Outbound Falcon JSON APIs (#1 submission + #2 VIN association). */
  static isFalconApiConfigured() {
    return isFalconApiConfigured();
  }

  static async syncFieldFixToFalcon(fieldFix, options = {}) {
    return falconSyncFieldFix(fieldFix, options);
  }

  static async syncFieldFixesToFalcon(fieldFixes, options = {}) {
    return falconSyncFieldFixes(fieldFixes, options);
  }

  /** Build preview rows from persisted VINs (for re-sync by id). */
  static async buildPreviewRowsFromFieldFix(fieldFixId) {
    const [vins, procedures] = await Promise.all([
      FieldFixModel.getVins(fieldFixId),
      FieldFixModel.getProcedures(fieldFixId),
    ]);
    const procByStep = new Map(
      (procedures || []).map((p) => [Number(p.step_number), p])
    );
    const vinsByKey = new Map();
    for (const v of vins || []) {
      const wsc = String(v.resolved_wsc_code || '').trim();
      const step = Number(v.step_number);
      const vin = String(v.vin || '').trim().toUpperCase();
      if (!wsc || !Number.isFinite(step) || step < 1 || !vin) continue;
      const key = `${wsc}|${step}`;
      const list = vinsByKey.get(key) || [];
      list.push(vin);
      vinsByKey.set(key, list);
    }

    const rows = [];
    for (const [key, vinList] of vinsByKey) {
      const sep = key.lastIndexOf('|');
      const wsc_code = key.slice(0, sep);
      const order_number = Number(key.slice(sep + 1));
      const proc = procByStep.get(order_number);
      const sortedVins = [...vinList].sort((a, b) => a.localeCompare(b));
      rows.push({
        wsc_code,
        order_number,
        field_fix_code: buildFalconFieldFixCode(wsc_code, order_number),
        procedure: proc?.description || '',
        part_number: proc?.part_number || null,
        labour_hours: Number(proc?.labor_time || 0),
        vins: sortedVins,
        vin_count: sortedVins.length,
      });
    }

    rows.sort(
      (a, b) =>
        a.field_fix_code.localeCompare(b.field_fix_code) ||
        a.wsc_code.localeCompare(b.wsc_code) ||
        a.order_number - b.order_number
    );
    return rows;
  }

  static async syncFieldFixToFalconByPreviewRows(fieldFix, previewRows, options = {}) {
    return falconSyncByPreviewRows(fieldFix, previewRows, options);
  }

  static async validateVinsWithFalcon(options = {}) {
    return falconValidateVins(options);
  }

  static async patchVinValidationState(fieldFixId, body, actingUser = null) {
    await this.getFieldFixById(fieldFixId, actingUser);
    const state = body?.vin_validation_state ?? body?.vinValidationState;
    await FieldFixModel.setVinValidationState(fieldFixId, state);
    return this.getFieldFixById(fieldFixId, actingUser);
  }

  static async uploadVinFileForStep(fieldFixId, stepNumber, file, actingUser = null) {
    if (!isAzureBlobConfigured()) {
      const err = new Error('Azure blob storage is not configured');
      err.statusCode = 503;
      throw err;
    }
    await this.getFieldFixById(fieldFixId, actingUser);
    const step = Number(stepNumber);
    if (!Number.isFinite(step) || step < 1 || step > 99) {
      const e = new Error('Invalid step_number (use 1-based procedure index)');
      e.statusCode = 400;
      throw e;
    }
    if (!file?.buffer || !file.size) {
      const e = new Error('File is required');
      e.statusCode = 400;
      throw e;
    }
    if (file.size > VIN_LIST_UPLOAD_MAX_BYTES) {
      const e = new Error('File too large (max 15MB)');
      e.statusCode = 400;
      throw e;
    }
    const mime = file.mimetype || 'application/octet-stream';
    if (!VIN_LIST_UPLOAD_MIMES.has(mime)) {
      const e = new Error(`Unsupported file type: ${mime}`);
      e.statusCode = 400;
      throw e;
    }

    const documentType = `vin_upload_step_${step}`;
    const existing = await FieldFixDocumentModel.findByFieldFixAndType(fieldFixId, documentType);
    const container = getFieldFixContainerName();
    if (existing?.file_path) {
      await deleteBlobIfExists(container, existing.file_path);
      await FieldFixDocumentModel.deleteById(null, existing.id);
    }

    const safe = sanitizeBlobFileName(file.originalname);
    const blobPath = `field-fixes/${fieldFixId}/vin-uploads/step-${step}/${Date.now()}-${Math.round(Math.random() * 1e9)}-${safe}`;
    await uploadBlobBuffer(container, blobPath, file.buffer, mime);

    const row = await FieldFixDocumentModel.insert({
      field_fix_id: fieldFixId,
      document_type: documentType,
      file_name: file.originalname,
      file_path: blobPath,
      file_size: file.size,
      mime_type: mime,
      is_auto_generated: false,
      created_by: actingUser?.id ?? null,
    });
    return row;
  }

  static async getVinUploadDownload(fieldFixId, stepNumber, actingUser = null) {
    await this.getFieldFixById(fieldFixId, actingUser);
    const step = Number(stepNumber);
    if (!Number.isFinite(step) || step < 1) {
      const e = new Error('Invalid step number');
      e.statusCode = 400;
      throw e;
    }
    const documentType = `vin_upload_step_${step}`;
    const doc = await FieldFixDocumentModel.findByFieldFixAndType(fieldFixId, documentType);
    if (!doc?.file_path) {
      const e = new Error('Document not found');
      e.statusCode = 404;
      throw e;
    }
    if (!isAzureBlobConfigured()) {
      const e = new Error('Azure blob storage is not configured');
      e.statusCode = 503;
      throw e;
    }
    return {
      containerName: getFieldFixContainerName(),
      blobPath: doc.file_path,
      fileName: doc.file_name || `vin-upload-step-${step}`,
      contentType: doc.mime_type || 'application/octet-stream',
    };
  }

  static REMIND_ROLE_CODES_BY_STATUS = {
    pending_fa_staff: ['PST_L4_APPROVER'],
    pending_pst_l4: ['PST_L4_APPROVER'],
    pending_qm_l4: ['QM_L4_APPROVER'],
    pending_qm_l3: ['QM_L3_APPROVER'],
    pending_cshq: ['CS_HQ_USER'],
    pending_cs_approval: ['CS_APPROVER'],
    pending_rc: ['RC_USER'],
    pending_gd: ['GD_USER'],
  };

  /** QM/creator nudge: in-app notification to users holding the mapped role for the current pending status. */
  static async remindPendingApprovers(fieldFixId, actorUser) {
    const ff = await FieldFixModel.findById(fieldFixId);
    if (!ff) {
      const e = new Error('Field fix not found');
      e.statusCode = 404;
      throw e;
    }
    const can =
      userCanReReleaseReturnedFieldFix(actorUser, ff) ||
      userHasCreatorQmRole(actorUser) ||
      (actorUser?.id != null &&
        ff.created_by != null &&
        Number(actorUser.id) === Number(ff.created_by));
    if (!can) {
      const e = new Error('Forbidden');
      e.statusCode = 403;
      throw e;
    }
    const codes = FieldFixService.REMIND_ROLE_CODES_BY_STATUS[ff.status];
    if (!codes || codes.length === 0) {
      const e = new Error('Reminders are not available for this status');
      e.statusCode = 400;
      throw e;
    }
    const userIds = await FieldFixModel.findUserIdsByRoleCodes(codes);
    if (userIds.length === 0) {
      return { notified: 0 };
    }
    const title = `Field fix reminder: ${ff.name || 'Field fix'}`;
    const message = `${actedByName(actorUser) || 'A user'} requested a reminder to act on this field fix (status: ${ff.status}).`;
    const inserted = await FieldFixService._bulkNotifySafe(
      userIds,
      {
        type: 'field_fix_reminder',
        title,
        message,
        field_fix_id: fieldFixId,
        link: `/field-fixes/${fieldFixId}`,
        metadata: { field_fix_status: ff.status, role_codes: codes },
      },
      { suppressEmail: true }
    );
    const reminderEvent =
      ff.status === 'archived' ? 'reminder_archive' : 'reminder_rc_gd';
    void sendForEvent(reminderEvent, ff).catch((e) =>
      log.error('Reminder branded email failed', { err: e })
    );
    return { notified: inserted };
  }

  static async getFieldFixVinsExportCsvContent(fieldFixId, actingUser = null, scope = {}) {
    const ff = await this.getFieldFixById(fieldFixId, actingUser, scope);
    const rows = ff.vins || [];
    const valid = rows.filter((r) =>
      VIN_FORMAT_REGEX.test(String(r.vin || '').trim().toUpperCase())
    );
    const header = [
      'row',
      'step_number',
      'vin',
      'type',
      'production_date',
      'country',
      'country_name',
      'country_code',
      'country_name_raw',
      'country_code_raw',
      'resolved_wsc_code',
      'region_name',
      'vehicle_type',
      'model_name',
      'resolution_source',
      'status',
      'dealer_code',
      'labor_hours',
      'notes',
    ];
    const lines = [header.join(',')];
    valid.forEach((r, i) => {
      const regionName =
        r.effective_region_name != null && String(r.effective_region_name).trim() !== ''
          ? String(r.effective_region_name).trim()
          : r.vin_region_name != null && String(r.vin_region_name).trim() !== ''
            ? String(r.vin_region_name).trim()
            : '';
      lines.push(
        [
          csvEscapeCell(i + 1),
          csvEscapeCell(r.step_number),
          csvEscapeCell(r.vin),
          csvEscapeCell(vinExportTypeColumn(r)),
          csvEscapeCell(vinExportProductionDate(r)),
          csvEscapeCell(vinExportCountryDisplay(r)),
          csvEscapeCell(r.country_name),
          csvEscapeCell(r.country_code),
          csvEscapeCell(r.country_name_raw),
          csvEscapeCell(r.country_code_raw),
          csvEscapeCell(r.resolved_wsc_code),
          csvEscapeCell(regionName),
          csvEscapeCell(r.vehicle_type),
          csvEscapeCell(r.model_name),
          csvEscapeCell(r.resolution_source),
          csvEscapeCell(r.status),
          csvEscapeCell(r.dealer_code),
          csvEscapeCell(r.labor_hours),
          csvEscapeCell(r.notes),
        ].join(',')
      );
    });
    const fileName = `field-fix-${String(fieldFixId).slice(0, 8)}_validated_vins.csv`;
    return { csv: lines.join('\r\n'), fileName };
  }

  static async getAscentFieldFixes() {
    const result = await query(`
      SELECT
        ff.wsc_code,
        ff.target_end_date,
        ff.status,
        ff.campaign_type,
        ff.name,
        vm.name as vehicle_model_name
      FROM field_fixes ff
      LEFT JOIN vehicle_models vm ON ff.vehicle_model_id = vm.id
      ORDER BY ff.created_at DESC
    `);
    return result.rows;
  }
}

