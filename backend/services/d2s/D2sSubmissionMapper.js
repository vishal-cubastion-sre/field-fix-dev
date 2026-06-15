import { D2S_SOURCE_SYSTEM, D2S_SYNC_ACTION } from './d2sApiContracts.js';

/** Business calendar date for D2S/SAP (Japan plant timezone). */
export function d2sBusinessDateToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(new Date());
}

/**
 * Normalize valid-from to YYYY-MM-DD (API contract uses dashed dates).
 * Clamps past dates to today in Asia/Tokyo — SAP rejects BOM valid-from in the past.
 */
export function formatValidFromForD2s(raw) {
  if (raw == null || raw === '') return d2sBusinessDateToday();
  const s = String(raw).trim();
  let normalized = '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) normalized = s;
  else if (/^\d{4}\.\d{2}\.\d{2}$/.test(s)) normalized = s.replace(/\./g, '-');
  else {
    const d = raw instanceof Date ? raw : new Date(s);
    if (!Number.isNaN(d.getTime())) {
      normalized = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(d);
    } else return d2sBusinessDateToday();
  }
  const today = d2sBusinessDateToday();
  return normalized < today ? today : normalized;
}

/**
 * SAP plant 5758 (Japan) UAT does not accept origin INT until customizing is maintained.
 * Map INT → JP for outbound D2S uploads to that plant so material master can be created.
 */
export function resolveD2sOriginForPlant(origin, plant = '5758') {
  const normalizedOrigin = String(origin || 'INT').trim().toUpperCase();
  const normalizedPlant = String(plant || '5758').trim();
  if (normalizedPlant === '5758' && normalizedOrigin === 'INT') return 'JP';
  return normalizedOrigin;
}

function buildRequestId(cftNumber) {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = String(cftNumber || '0000')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(-4)
    .padStart(4, '0');
  return `ffp-${date}-${suffix}`;
}

function mapBomRow(row) {
  return {
    kitPartNo: row.kit_header_part_no ?? row.kitPartNo ?? '',
    plant: row.plant ?? '5758',
    validFrom: formatValidFromForD2s(row.valid_from ?? row.validFrom),
    childPartNo: row.child_part_number ?? row.childPartNo ?? '',
    quantity: Number(row.child_part_quantity ?? row.quantity ?? 1),
    bomUsage: String(row.bom_usage ?? row.bomUsage ?? '3'),
    psa: row.psa ?? 'PSA_R_KITS',
    Status: row.Status ?? '',
    Message: row.Message ?? '',
  };
}

function mapMaterialRow(row) {
  const plant = row.plant ?? '5758';
  const origin = row.country_of_origin ?? row.origin ?? 'INT';
  return {
    materialNumber: row.material_number ?? row.materialNumber ?? '',
    distChannel: String(row.dist_channel ?? row.distChannel ?? ''),
    descriptionEn: row.material_description_en ?? row.descriptionEn ?? '',
    descriptionJa: row.material_description_ja ?? row.descriptionJa ?? '',
    origin: resolveD2sOriginForPlant(origin, plant),
    seihin: row.seihin_code ?? row.seihin ?? '',
    hanbai: row.hanbai_code ?? row.hanbai ?? '',
    hinmoku: row.hinmoku_code ?? row.hinmoku ?? '',
    yuken: row.yuken_code ?? row.yuken ?? '00',
    Status: row.Status ?? '',
    Message: row.Message ?? '',
  };
}

/**
 * Build exact outbound `FFP_REQUEST` payload from preview data.
 *
 * @param {object} preview - { cft_number, bom_data, material_master_data }
 * @param {object} [options]
 * @param {string} [options.requestedBy]
 */
export function buildD2sFfpRequest(preview, { requestedBy } = {}) {
  const cftNumber = String(preview?.cft_number ?? preview?.cftNumber ?? '').trim();
  const bomRows = preview?.bom_data ?? preview?.bomData ?? [];
  const materialRows = preview?.material_master_data ?? preview?.materialMasterData ?? [];

  const requestId = buildRequestId(cftNumber);
  const timestamp = new Date().toISOString();

  return {
    FFP_REQUEST: {
      requestMeta: {
        requestId,
        timestamp,
        sourceSystem: D2S_SOURCE_SYSTEM,
        requestedBy: requestedBy || process.env.D2S_REQUESTED_BY || 'QM_USER',
      },
      cftNumber,
      syncAction: D2S_SYNC_ACTION,
      Status: '',
      Message: '',
      bomData: bomRows.map(mapBomRow),
      materialMasterData: materialRows.map(mapMaterialRow),
    },
  };
}
