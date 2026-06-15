import { MasterCftModel } from '../models/MasterCftModel.js';
import { query } from '../config/database.js';
import { d2sApiEnabled, uploadPreviewToD2s } from './D2sApiService.js';
import { formatValidFromForD2s } from './d2s/D2sSubmissionMapper.js';

const SEGMENT_CODE_MAP = {
  1: 'RC-01',
  2: 'RC-02',
  3: 'RC-03',
  4: 'RC-04',
  5: 'RC-05',
  6: 'RC-06'
};

const WSC_ALLOWED_BUCKET_CODES = new Set(['C10', 'C11', 'C12', 'C13', 'C14', 'C00']);

/** MFTBC accounting order: M7 - segment (2 digits) - ** - two-letter series (AA, AB, …). */
function accountingOrderSeriesLetters(oneBasedIndex) {
  const n = Math.max(1, oneBasedIndex);
  const zero = n - 1;
  const hi = Math.floor(zero / 26) % 26;
  const lo = zero % 26;
  return String.fromCharCode(65 + hi) + String.fromCharCode(65 + lo);
}

/** Accept arrays, comma-separated strings, or JSON string arrays from clients/proxies. */
function normalizeUuidIdList(raw) {
  if (raw == null || raw === '') return [];
  let list = [];
  if (Array.isArray(raw)) list = raw;
  else if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      list = Array.isArray(parsed) ? parsed : raw.split(/[\s,]+/).filter(Boolean);
    } catch {
      list = raw.split(/[\s,]+/).filter(Boolean);
    }
  } else return [];
  return [...new Set(list.map((id) => String(id).trim()).filter(Boolean))];
}

function normalizeWscBucketCodesInput(raw) {
  if (raw == null || raw === '') return [];
  let list = [];
  if (Array.isArray(raw)) list = raw;
  else if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      list = Array.isArray(parsed) ? parsed : raw.split(/[\s,]+/).filter(Boolean);
    } catch {
      list = raw.split(/[\s,]+/).filter(Boolean);
    }
  } else return [];
  return [
    ...new Set(
      list
        .map((c) => String(c).trim().toUpperCase())
        .filter((c) => WSC_ALLOWED_BUCKET_CODES.has(c))
    )
  ];
}

/** DB generates bucket codes as C10…C00; replace leading C with SC / FC / RC from campaign type (BRD). */
const CAMPAIGN_WSC_PREFIX = {
  Service: 'SC',
  Recall: 'RC',
  FBR: 'FC',
  'Fix Before Registration': 'FC'
};

/** Default for WSC generation when `campaign_type` is missing or unrecognized (API contract). */
const DEFAULT_WSC_CAMPAIGN_TYPE = 'Service';

/**
 * Normalize client/DB campaign labels for prefix lookup. Defaults to Service for WSC generation.
 */
function normalizeCampaignTypeForWscGeneration(raw) {
  const s = raw == null ? '' : String(raw).trim();
  if (!s) return DEFAULT_WSC_CAMPAIGN_TYPE;
  const lower = s.toLowerCase();
  if (lower === 'service') return 'Service';
  if (lower === 'recall') return 'Recall';
  if (lower === 'fbr') return 'FBR';
  if (lower === 'fix before registration') return 'Fix Before Registration';
  if (Object.prototype.hasOwnProperty.call(CAMPAIGN_WSC_PREFIX, s)) return s;
  return DEFAULT_WSC_CAMPAIGN_TYPE;
}

function applyCampaignTypeToWscCode(wscCode, campaignType) {
  const ct = normalizeCampaignTypeForWscGeneration(campaignType);
  const str = wscCode == null ? '' : String(wscCode);
  if (!str) return wscCode;
  const trimmed = str.trim();
  if (!trimmed.startsWith('C')) return str;
  const prefix = CAMPAIGN_WSC_PREFIX[ct] ?? 'C';
  return prefix + trimmed.slice(1);
}

function normalizeMasterCftRow(row) {
  if (!row) return row;
  const ct = row.campaign_type;
  if (!ct) return row;
  const next = { ...row };
  if (next.wsc_code != null && String(next.wsc_code).trim() !== '') {
    next.wsc_code = applyCampaignTypeToWscCode(String(next.wsc_code), ct);
  }
  let codes = next.wsc_codes;
  if (codes != null) {
    if (typeof codes === 'string') {
      try {
        codes = JSON.parse(codes);
      } catch {
        codes = [];
      }
    }
    if (Array.isArray(codes)) {
      next.wsc_codes = codes.map((w) =>
        w && typeof w === 'object'
          ? { ...w, wsc_code: w.wsc_code ? applyCampaignTypeToWscCode(String(w.wsc_code), ct) : w.wsc_code }
          : w
      );
    }
  }
  return next;
}

async function syncToD2S(cftNumber, { requestedBy } = {}) {
  if (!d2sApiEnabled()) {
    const err = new Error('D2S API is not configured');
    err.skipped = true;
    throw err;
  }
  const previewData = await MasterCftService.getD2sPreviewData(cftNumber);
  return uploadPreviewToD2s(previewData, { requestedBy });
}

/** Only explicit sync flows may transition status to success after confirmed D2S response. */
async function runExplicitD2sSync(cftNumber, syncFn) {
  await MasterCftModel.updateD2sStatus(cftNumber, 'syncing');
  try {
    const result = await syncFn();
    await MasterCftModel.updateD2sStatus(cftNumber, 'success', null);
    return result;
  } catch (err) {
    await MasterCftModel.updateD2sStatus(cftNumber, 'failed', err.message);
    throw err;
  }
}

/** @internal Exported for unit tests */
export function resolveD2sSyncStatusOnSave({ hasNewColumns, d2sEnabled, savedStatus }) {
  if (!hasNewColumns) {
    return {
      d2s_sync_status: 'skipped',
      d2s_error_message: 'D2S columns not available',
      persistSkipped: false,
    };
  }
  if (!d2sEnabled) {
    return {
      d2s_sync_status: 'skipped',
      d2s_error_message: 'D2S API disabled',
      persistSkipped: true,
    };
  }
  return {
    d2s_sync_status: savedStatus || 'pending',
    d2s_error_message: null,
    persistSkipped: false,
  };
}

export class MasterCftService {
  static async getList(completeOnly = false) {
    const rows = await MasterCftModel.findAll(completeOnly);
    return rows.map((r) => normalizeMasterCftRow(r));
  }

  static async getAll() {
    const rows = await MasterCftModel.findAllDetailed();
    return rows.map((r) => normalizeMasterCftRow(r));
  }

  static async getByCftNumber(cftNumber) {
    const cft = await MasterCftModel.findByCftNumber(cftNumber);
    if (!cft) {
      throw new Error('CFT Number not found in master records');
    }
    return normalizeMasterCftRow(cft);
  }

  static async getAllMaterialDescriptions() {
    const result = await query('SELECT * FROM material_descriptions ORDER BY description_en');
    return result.rows;
  }

  static async getMaterialDescriptionById(id) {
    const result = await query('SELECT * FROM material_descriptions WHERE id = $1', [id]);
    return result.rows[0] || null;
  }

  static async getSeihinCodeByVehicleModel(vehicleModelId) {
    const result = await query('SELECT seihin_code FROM seihin_codes WHERE vehicle_model_id = $1', [vehicleModelId]);
    return result.rows[0] || null;
  }

  static async getHanbaiCodeByVehicleModel(vehicleModelId) {
    const result = await query('SELECT hanbai_code FROM hanbai_codes WHERE vehicle_model_id = $1', [vehicleModelId]);
    return result.rows[0] || null;
  }

  static async calculateCountryOfOrigin(countryIds) {
    if (!countryIds || !Array.isArray(countryIds) || countryIds.length === 0) {
      return { country_of_origin: 'INT' };
    }

    const result = await query(`
      SELECT code FROM countries WHERE id = ANY($1::uuid[])
    `, [countryIds]);

    const countryCodes = result.rows.map(r => r.code);
    const hasOnlyJapan = countryCodes.length === 1 && countryCodes[0] === 'JP';
    const hasJapan = countryCodes.includes('JP');

    return {
      country_of_origin: hasOnlyJapan ? 'JP' : 'INT'
    };
  }

  static async getD2sPreviewData(cftNumber) {
    const cftRecord = await MasterCftModel.findByCftNumber(cftNumber);
    if (!cftRecord) {
      throw new Error('CFT Number not found');
    }

    const parts = typeof cftRecord.parts_json === 'string'
      ? JSON.parse(cftRecord.parts_json)
      : cftRecord.parts_json;

    const materialDescriptionId = cftRecord.material_description_id;
    let materialDescription = null;
    if (materialDescriptionId) {
      materialDescription = await this.getMaterialDescriptionById(materialDescriptionId);
    }

    const validFromDate = cftRecord.valid_from_date || cftRecord.created_at;
    const formattedDate = formatValidFromForD2s(validFromDate);

    const bomData = [];
    for (const part of parts) {
      if (part.childParts && Array.isArray(part.childParts)) {
        for (const childPart of part.childParts) {
          bomData.push({
            kit_header_part_no: part.kitPartNumber || '',
            plant: cftRecord.plant || '5758',
            valid_from: formattedDate,
            child_part_number: childPart.partNumber || '',
            child_part_quantity: childPart.quantity || 1,
            bom_usage: cftRecord.bom_usage || '3',
            psa: cftRecord.psa_code || 'PSA_R_KITS'
          });
        }
      }
    }

    const materialMasterData = [];
    for (const part of parts) {
      materialMasterData.push({
        material_number: part.kitPartNumber || '',
        dist_channel: cftRecord.distribution_channel || 'FE',
        material_description_en: materialDescription?.description_en || part.descriptionEN || '',
        material_description_ja: materialDescription?.description_ja || part.descriptionJAP || '',
        country_of_origin: cftRecord.country_of_origin || 'INT',
        seihin_code: cftRecord.seihin_code || '',
        hanbai_code: cftRecord.hanbai_code || '',
        hinmoku_code: cftRecord.hinmoku_code || materialDescription?.hinmoku_code || '',
        yuken_code: cftRecord.yuken_code || '00'
      });
    }

    return {
      cft_number: cftRecord.cft_number,
      bom_data: bomData,
      material_master_data: materialMasterData
    };
  }

  static async syncToD2sApi(cftNumber, options = {}) {
    const previewData = await this.getD2sPreviewData(cftNumber);
    const result = await runExplicitD2sSync(cftNumber, () => uploadPreviewToD2s(previewData, options));
    return {
      success: true,
      partial: result.partial === true,
      warnings: result.warnings ?? [],
      d2s_reference: result.d2s_reference,
      synced_at: result.synced_at,
      records_synced: result.records_synced,
    };
  }

  static async getRegionsFromCountries(countryIds) {
    return await MasterCftModel.getRegionsFromCountries(countryIds);
  }

  static async getSegmentCode(countryCount) {
    if (!countryCount || countryCount < 1) {
      return { segment_code: 'RC-01' };
    }
    const segmentCode = SEGMENT_CODE_MAP[Math.min(countryCount, 6)] || 'RC-06';
    return { segment_code: segmentCode };
  }

  /**
   * BRD §1.6 / §1.10: WSC = one of six market buckets (C10–C14, C00) + 3-digit sequence per bucket.
   * Returned `wsc_code` uses SC/FC/RC instead of a leading C (e.g. SC10014) per `campaign_type`.
   * If `campaign_type` is omitted or unknown, it defaults to Service (SC).
   * Pass `wsc_market_bucket_ids`, or `wsc_bucket_codes` (e.g. C10, C14), or `country_ids` (derive buckets).
   */
  static async generateWscCodes({
    country_ids: countryIdsRaw = [],
    wsc_market_bucket_ids: wscMarketBucketIdsRaw = [],
    wsc_bucket_codes: wscBucketCodesRaw = [],
    campaign_type: campaignType
  } = {}) {
    const bucketIdList = normalizeUuidIdList(wscMarketBucketIdsRaw);
    const codeList = normalizeWscBucketCodesInput(wscBucketCodesRaw);
    const countryIds = normalizeUuidIdList(countryIdsRaw);

    const useUuidBuckets = bucketIdList.length > 0;
    const useCodeBuckets = !useUuidBuckets && codeList.length > 0;

    let bucketRowsResult;
    if (useUuidBuckets) {
      bucketRowsResult = await query(
        `
        SELECT
          wb.id AS wsc_market_bucket_id,
          wb.code AS wsc_bucket_code,
          wb.name AS wsc_bucket_name,
          wb.sort_order,
          (
            SELECT c.region_id FROM countries c
            WHERE c.wsc_market_bucket_id = wb.id
            ORDER BY c.code
            LIMIT 1
          ) AS region_id
        FROM wsc_market_buckets wb
        WHERE wb.id = ANY($1::uuid[])
        ORDER BY wb.sort_order, wb.code
        `,
        [bucketIdList]
      );
    } else if (useCodeBuckets) {
      bucketRowsResult = await query(
        `
        SELECT
          wb.id AS wsc_market_bucket_id,
          wb.code AS wsc_bucket_code,
          wb.name AS wsc_bucket_name,
          wb.sort_order,
          (
            SELECT c.region_id FROM countries c
            WHERE c.wsc_market_bucket_id = wb.id
            ORDER BY c.code
            LIMIT 1
          ) AS region_id
        FROM wsc_market_buckets wb
        WHERE wb.code = ANY($1::text[])
        ORDER BY wb.sort_order, wb.code
        `,
        [codeList]
      );
    } else {
      if (countryIds.length === 0) {
        throw new Error('country_ids, wsc_market_bucket_ids, or wsc_bucket_codes is required');
      }
      const uniqueIds = countryIds;
      bucketRowsResult = await query(
        `
        SELECT
          wb.id AS wsc_market_bucket_id,
          wb.code AS wsc_bucket_code,
          wb.name AS wsc_bucket_name,
          wb.sort_order,
          (array_agg(c.region_id ORDER BY c.code))[1] AS region_id
        FROM countries c
        INNER JOIN wsc_market_buckets wb ON wb.id = c.wsc_market_bucket_id
        WHERE c.id = ANY($1::uuid[])
        GROUP BY wb.id, wb.code, wb.name, wb.sort_order
        ORDER BY wb.sort_order, wb.code
        `,
        [uniqueIds]
      );
    }

    if (!bucketRowsResult.rows.length) {
      throw new Error(
        useUuidBuckets
          ? 'No matching WSC market buckets found'
          : useCodeBuckets
            ? 'No matching WSC market buckets for the given codes (run migrations?)'
            : 'No countries with WSC market buckets found for selection'
      );
    }

    const regionIds = [...new Set(bucketRowsResult.rows.map((r) => r.region_id).filter(Boolean))];
    const regionResult = await query(`SELECT id, code, name FROM regions WHERE id = ANY($1::uuid[])`, [regionIds]);
    const regionById = new Map(regionResult.rows.map((r) => [r.id, r]));

    const wscCodes = [];
    for (const row of bucketRowsResult.rows) {
      const gen = await query('SELECT generate_wsc_code_for_bucket($1) AS wsc_code', [row.wsc_market_bucket_id]);
      const rawWsc = String(gen.rows[0]?.wsc_code ?? '');
      const wscCode = applyCampaignTypeToWscCode(rawWsc, campaignType);
      const r = regionById.get(row.region_id);
      wscCodes.push({
        wsc_market_bucket_id: row.wsc_market_bucket_id,
        wsc_bucket_code: row.wsc_bucket_code,
        region_id: row.region_id,
        region_code: row.wsc_bucket_code,
        region_name: r?.name || row.wsc_bucket_name,
        wsc_code: wscCode
      });
    }

    return { wsc_codes: wscCodes };
  }

  static async generateKitPartNumber(vehicleModelId, partIndex) {
    if (!vehicleModelId) {
      throw new Error('vehicle_model_id is required');
    }

    // Avoid DB function "value too long for type character varying(10)" when model_code > 10 chars:
    // do the logic in app code using a 10-char prefix for kit_part_sequences.
    const modelRow = await query(
      'SELECT model_code FROM vehicle_models WHERE id = $1',
      [vehicleModelId]
    );
    const modelCode = modelRow.rows[0]?.model_code;
    if (!modelCode || String(modelCode).trim() === '') {
      throw new Error('Invalid model ID or empty model_code');
    }
    const prefix = String(modelCode).trim().slice(0, 10);

    let nextSequence;
    const updateResult = await query(
      `UPDATE kit_part_sequences
       SET current_sequence = current_sequence + 1, updated_at = NOW()
       WHERE model_code = $1
       RETURNING current_sequence`,
      [prefix]
    );
    nextSequence = updateResult.rows[0]?.current_sequence;

    if (nextSequence == null) {
      const insertResult = await query(
        `INSERT INTO kit_part_sequences (model_code, current_sequence)
         VALUES ($1, 1)
         ON CONFLICT (model_code) DO UPDATE SET
           current_sequence = kit_part_sequences.current_sequence + 1,
           updated_at = NOW()
         RETURNING current_sequence`,
        [prefix]
      );
      nextSequence = insertResult.rows[0]?.current_sequence;
    }
    if (nextSequence == null) {
      const selectResult = await query(
        'SELECT current_sequence FROM kit_part_sequences WHERE model_code = $1',
        [prefix]
      );
      nextSequence = selectResult.rows[0]?.current_sequence ?? 1;
    }

    const seqPart = String(nextSequence).padStart(3, '0');
    let kitPartNumber = `${prefix}${seqPart}A01EX`;
    if (partIndex !== undefined && partIndex > 0) {
      kitPartNumber = kitPartNumber.replace(/A01/, `A${String(partIndex + 1).padStart(2, '0')}`);
    }

    return { kit_part_number: kitPartNumber };
  }

  static async generateAccountingOrder(segmentCode, cftNumber) {
    if (!segmentCode || !cftNumber) {
      throw new Error('segment_code and cft_number are required');
    }

    const seg = String(segmentCode).trim().slice(0, 2);
    if (!seg) {
      throw new Error('segment_code is required');
    }

    const countResult = await query(
      `SELECT COUNT(*)::int AS c FROM master_cft_data WHERE segment_code = $1`,
      [seg]
    );
    const seq = (countResult.rows[0]?.c ?? 0) + 1;
    const series = accountingOrderSeriesLetters(seq);

    // M7 - Segment Code - ** - Series alphabets (fixed placeholder ** per spec)
    const accountingOrder = `M7-${seg}-**-${series}`;

    return { accounting_order: accountingOrder };
  }

  static async create(data) {
    const hasNewColumns = await MasterCftModel.checkColumnsExist();
    const savedRecord = await MasterCftModel.create(data, hasNewColumns);
    const resolved = resolveD2sSyncStatusOnSave({
      hasNewColumns,
      d2sEnabled: d2sApiEnabled(),
      savedStatus: savedRecord.d2s_sync_status,
    });

    if (resolved.persistSkipped) {
      await MasterCftModel.updateD2sStatus(data.cft_number, 'skipped', resolved.d2s_error_message);
    }

    savedRecord.d2s_sync_status = resolved.d2s_sync_status;
    if (resolved.d2s_error_message) {
      savedRecord.d2s_error_message = resolved.d2s_error_message;
    }

    return normalizeMasterCftRow(savedRecord);
  }

  static async retryD2sSync(cftNumber) {
    const existing = await MasterCftModel.findByCftNumber(cftNumber);
    if (!existing) {
      throw new Error('CFT Number not found');
    }

    const hasNewColumns = await MasterCftModel.checkColumnsExist();

    if (hasNewColumns) {
      if (!d2sApiEnabled()) {
        await MasterCftModel.updateD2sStatus(cftNumber, 'skipped', 'D2S API disabled');
        return {
          success: false,
          d2s_sync_status: 'skipped',
          error: 'D2S API is not configured',
        };
      }

      try {
        const d2sResult = await runExplicitD2sSync(cftNumber, () => syncToD2S(cftNumber));
        return {
          success: true,
          d2s_sync_status: 'success',
          d2s_reference: d2sResult.d2s_reference,
        };
      } catch (d2sError) {
        return {
          success: false,
          d2s_sync_status: 'failed',
          error: d2sError.message,
        };
      }
    }

    return {
      success: false,
      d2s_sync_status: 'skipped',
      error: 'D2S columns not available',
    };
  }
}

