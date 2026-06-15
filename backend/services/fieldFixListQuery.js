/**
 * Shared SQL fragments and view filters for paginated field-fix list APIs.
 */

import { normalizeCampaignTypeForDb } from '../utils/campaignType.js';

/** Mirrors frontend `isReleasedTabFieldFix` using rollup columns from `_releaseRollupColumnsSql`. */
export const RELEASED_TAB_SQL = `(
  ff.status = 'released'
  OR EXISTS (
    SELECT 1 FROM field_fix_region_releases frr
    WHERE frr.field_fix_id = ff.id AND frr.released_to_rc_at IS NOT NULL
  )
  OR (ff.gd_release_countries IS NOT NULL AND cardinality(ff.gd_release_countries) > 0)
)`;

export function approvalStatusesForPortalRole(portalRole) {
  switch (portalRole) {
    case 'creator':
      return ['pending_fa_staff', 'pending_pst_l4', 'pending_qm_l4', 'pending_qm_l3'];
    case 'fa_staff':
      return ['pending_fa_staff'];
    case 'pst_l4':
      return ['pending_pst_l4'];
    case 'qm_l4':
      return ['pending_qm_l4'];
    case 'qm_l3':
      return ['pending_qm_l3'];
    case 'approver':
      return ['pending_fa_staff', 'pending_pst_l4', 'pending_qm_l4', 'pending_qm_l3'];
    case 'cs_approver':
      return ['pending_cs_approval'];
    case 'cshq':
      return ['pending_cshq'];
    case 'ro':
      return ['pending_rc'];
    case 'gd':
      return ['pending_gd'];
    default:
      return [
        'pending_fa_staff',
        'pending_pst_l4',
        'pending_qm_l4',
        'pending_qm_l3',
        'pending_cshq',
        'pending_rc',
        'pending_gd',
      ];
  }
}

const ALL_STATUSES_DEFAULT = [
  'draft',
  'returned_to_creator',
  'pending_fa_staff',
  'pending_pst_l4',
  'pending_qm_l4',
  'pending_qm_l3',
  'pending_cshq',
  'pending_cs_approval',
  'pending_rc',
  'pending_gd',
  'released',
  'archived',
  'hold',
];

/**
 * @param {string} view
 * @param {string} [portalRole]
 * @returns {{ sql: string, params: unknown[] } | null}
 */
export function buildViewFilter(view, portalRole = 'creator') {
  const v = String(view || 'all').trim().toLowerCase();

  switch (v) {
    case 'all':
      if (portalRole === 'cs_approver') {
        return { sql: `ff.status = ANY($IDX::text[])`, params: [['pending_cs_approval']] };
      }
      return { sql: `ff.status = ANY($IDX::text[])`, params: [ALL_STATUSES_DEFAULT] };
    case 'drafts':
      return { sql: `ff.status = ANY($IDX::text[])`, params: [['draft']] };
    case 'returned':
      return { sql: `ff.status = ANY($IDX::text[])`, params: [['returned_to_creator', 'returned']] };
    case 'approvals':
      if (portalRole === 'ro') {
        return {
          sql: `EXISTS (
            SELECT 1 FROM field_fix_region_releases frr
            WHERE frr.field_fix_id = ff.id
              AND frr.region_id = ANY($IDX2::uuid[])
              AND frr.released_to_rc_at IS NOT NULL
              AND frr.released_to_gd_at IS NULL
          )`,
          params: [],
          needsRcRegionIds: true,
        };
      }
      return { sql: `ff.status = ANY($IDX::text[])`, params: [approvalStatusesForPortalRole(portalRole)] };
    case 'released':
      return { sql: RELEASED_TAB_SQL, params: [] };
    case 'ro-released':
      return {
        sql: `EXISTS (
          SELECT 1 FROM field_fix_region_releases frr
          WHERE frr.field_fix_id = ff.id
            AND frr.region_id = ANY($IDX2::uuid[])
            AND frr.released_to_gd_at IS NOT NULL
        )`,
        params: [],
        needsRcRegionIds: true,
      };
    case 'gd-released':
      return { sql: `ff.status = ANY($IDX::text[])`, params: [['pending_gd', 'released']] };
    case 'hold':
      return { sql: `ff.status = ANY($IDX::text[])`, params: [['hold']] };
    case 'archived':
      return { sql: `ff.status = ANY($IDX::text[])`, params: [['archived']] };
    case 'cshq-awaiting-cs-approval':
      return { sql: `ff.status = ANY($IDX::text[])`, params: [['pending_cs_approval']] };
    case 'cshq-in-progress':
      return { sql: `ff.status = ANY($IDX::text[])`, params: [['pending_rc', 'pending_gd']] };
    default:
      return { sql: `ff.status = ANY($IDX::text[])`, params: [ALL_STATUSES_DEFAULT] };
  }
}

const completionPctExpr = `CASE WHEN COALESCE(ff.total_vins, 0) = 0 THEN 0 ELSE ROUND(100.0 * COALESCE(ff.completed_vins, 0) / NULLIF(ff.total_vins, 0)) END`;

/**
 * @param {{
 *   campaignType?: string | null,
 *   completionMin?: number | null,
 *   completionMax?: number | null,
 *   progressBucket?: string | null,
 *   status?: string | null,
 *   cftNumber?: string | null,
 *   wscCode?: string | null,
 *   regionId?: string | null,
 *   regionIds?: string[] | null,
 *   vehicleModelId?: string | null,
 *   countryNames?: string[] | null,
 *   year?: string | null,
 *   releaseDateFrom?: string | null,
 *   releaseDateTo?: string | null,
 * }} filters
 * @returns {{ sql: string, params: unknown[] } | null}
 */
export function buildDashboardFilters(filters = {}) {
  const clauses = [];

  const campaignTypeRaw = filters.campaignType != null ? String(filters.campaignType).trim() : '';
  const campaignType = campaignTypeRaw ? normalizeCampaignTypeForDb(campaignTypeRaw) : '';
  if (campaignType) {
    clauses.push({ sql: `ff.campaign_type = $IDX`, params: [campaignType] });
  }

  const status = filters.status != null ? String(filters.status).trim() : '';
  if (status) {
    clauses.push({ sql: `ff.status = $IDX`, params: [status] });
  }

  const cftNumber = filters.cftNumber != null ? String(filters.cftNumber).trim() : '';
  if (cftNumber) {
    clauses.push({
      sql: `(ff.cft_number = $IDX OR ff.ff_qm_code_number = $IDX)`,
      params: [cftNumber],
    });
  }

  const wscCode = filters.wscCode != null ? String(filters.wscCode).trim() : '';
  if (wscCode) {
    const pat = `%${wscCode.replace(/%/g, '\\%').replace(/_/g, '\\_')}%`;
    clauses.push({
      sql: `(
        COALESCE(ff.wsc_code, '') ILIKE $IDX
        OR EXISTS (
          SELECT 1 FROM field_fix_vins fv
          WHERE fv.field_fix_id = ff.id
            AND COALESCE(fv.resolved_wsc_code, '') ILIKE $IDX
        )
      )`,
      params: [pat],
    });
  }

  let regionIds = Array.isArray(filters.regionIds)
    ? filters.regionIds.map((id) => String(id || '').trim()).filter(Boolean)
    : [];
  if (regionIds.length === 0 && filters.regionId != null && String(filters.regionId).trim() !== '') {
    regionIds = [String(filters.regionId).trim()];
  }
  if (regionIds.length > 0) {
    clauses.push({
      sql: `(
        ff.region_id = ANY($IDX::uuid[])
        OR EXISTS (
          SELECT 1 FROM field_fix_vins fv
          LEFT JOIN vins vm_vin ON UPPER(TRIM(vm_vin.vin)) = UPPER(TRIM(fv.vin))
          LEFT JOIN countries c_vin ON c_vin.id = COALESCE(fv.country_id, vm_vin.country_id)
          WHERE fv.field_fix_id = ff.id
            AND COALESCE(fv.vin_region_id, c_vin.region_id) = ANY($IDX::uuid[])
        )
      )`,
      params: [regionIds],
    });
  }

  const vehicleModelId = filters.vehicleModelId != null ? String(filters.vehicleModelId).trim() : '';
  if (vehicleModelId) {
    clauses.push({ sql: `ff.vehicle_model_id = $IDX::uuid`, params: [vehicleModelId] });
  }

  const countryNames = Array.isArray(filters.countryNames)
    ? filters.countryNames.map((n) => String(n || '').trim().toLowerCase()).filter(Boolean)
    : [];
  if (countryNames.length > 0) {
    clauses.push({
      sql: `(
        EXISTS (
          SELECT 1 FROM countries c
          WHERE c.id = ff.country_id AND LOWER(c.name) = ANY($IDX::text[])
        )
        OR EXISTS (
          SELECT 1 FROM field_fix_vins fv
          LEFT JOIN vins vm_vin ON UPPER(TRIM(vm_vin.vin)) = UPPER(TRIM(fv.vin))
          LEFT JOIN countries c_vin ON c_vin.id = COALESCE(fv.country_id, vm_vin.country_id)
          WHERE fv.field_fix_id = ff.id
            AND (
              LOWER(c_vin.name) = ANY($IDX::text[])
              OR LOWER(TRIM(COALESCE(fv.country_name_raw, ''))) = ANY($IDX::text[])
            )
        )
      )`,
      params: [countryNames],
    });
  }

  const year = filters.year != null ? String(filters.year).trim() : '';
  if (year && /^\d{4}$/.test(year)) {
    clauses.push({
      sql: `ff.qm_release_date IS NOT NULL AND EXTRACT(YEAR FROM ff.qm_release_date::date) = $IDX::int`,
      params: [Number(year)],
    });
  }

  const releaseFrom = filters.releaseDateFrom != null ? String(filters.releaseDateFrom).trim() : '';
  if (releaseFrom) {
    clauses.push({ sql: `ff.qm_release_date >= $IDX::date`, params: [releaseFrom] });
  }

  const releaseTo = filters.releaseDateTo != null ? String(filters.releaseDateTo).trim() : '';
  if (releaseTo) {
    clauses.push({ sql: `ff.qm_release_date <= $IDX::date`, params: [releaseTo] });
  }

  const min = filters.completionMin;
  const max = filters.completionMax;
  if (min != null && min !== '' && Number.isFinite(Number(min))) {
    clauses.push({
      sql: `${completionPctExpr} >= $IDX`,
      params: [Number(min)],
    });
  }
  if (max != null && max !== '' && Number.isFinite(Number(max))) {
    clauses.push({
      sql: `${completionPctExpr} <= $IDX`,
      params: [Number(max)],
    });
  }

  const bucket = filters.progressBucket != null ? String(filters.progressBucket).trim() : '';
  if (bucket === 'on_track') {
    clauses.push({ sql: `${completionPctExpr} >= 70`, params: [] });
  } else if (bucket === 'attention') {
    clauses.push({ sql: `${completionPctExpr} >= 30 AND ${completionPctExpr} < 70`, params: [] });
  } else if (bucket === 'urgent') {
    clauses.push({ sql: `${completionPctExpr} < 30`, params: [] });
  }

  if (clauses.length === 0) return null;
  return mergeListFilters(clauses);
}

/**
 * @param {string} q
 * @returns {{ sql: string, params: unknown[] } | null}
 */
export function buildSearchFilter(q) {
  const text = String(q || '').trim();
  if (!text) return null;
  const pat = `%${text.replace(/%/g, '\\%').replace(/_/g, '\\_')}%`;
  return {
    sql: `(
      ff.name ILIKE $IDX
      OR COALESCE(ff.wsc_code, '') ILIKE $IDX
      OR COALESCE(ff.cft_number, '') ILIKE $IDX
      OR COALESCE(ff.ff_qm_code_number, '') ILIKE $IDX
      OR ff.id::text ILIKE $IDX
    )`,
    params: [pat],
  };
}

/** Tab count keys returned to the frontend. */
export const TAB_COUNT_KEYS = [
  'all',
  'drafts',
  'returned',
  'approvals',
  'released',
  'ro_released',
  'gd_released',
  'hold',
  'archived',
  'cshq_awaiting_cs',
  'cshq_in_progress',
  'cshq_new_from_qm',
  'gd_pending',
];

/**
 * Build SQL for tab-count aggregates (one row).
 * @param {string} portalRole
 * @param {boolean} isRc
 * @param {boolean} isGd
 */
/**
 * Combine SQL filter fragments with positional placeholders.
 * @param {Array<{ sql: string, params: unknown[], needsRcRegionIds?: boolean } | null>} filters
 * @param {{ rcRegionIds?: string[] | null }} [opts]
 */
export function mergeListFilters(filters, opts = {}) {
  const clauses = [];
  const params = [];
  let idx = 1;

  for (const f of filters) {
    if (!f?.sql) continue;
    let sql = f.sql;
    for (const p of f.params || []) {
      // Replace every $IDX in this fragment with the same placeholder (e.g. search uses one pattern for all ILIKEs).
      // Use (?!2) so $IDX2 is handled separately below.
      sql = sql.replace(/\$IDX(?!2)/g, `$${idx}`);
      params.push(p);
      idx += 1;
    }
    if (f.needsRcRegionIds && opts.rcRegionIds?.length) {
      sql = sql.replace('$IDX2', `$${idx}`);
      params.push(opts.rcRegionIds);
      idx += 1;
    } else if (f.needsRcRegionIds) {
      if (/^\s*EXISTS\s*\(/i.test(sql.trim())) {
        sql = 'FALSE';
      } else {
        sql = sql.replace(/\s+AND EXISTS \(\s*SELECT 1 FROM field_fix_region_releases[\s\S]*?\)\s*$/, '');
      }
    }
    clauses.push(`(${sql})`);
  }

  return {
    whereSql: clauses.length > 0 ? clauses.join(' AND ') : 'TRUE',
    params,
  };
}

export function buildTabCountsSelectSql(portalRole, { isRc = false, isGd = false } = {}) {
  const appr = approvalStatusesForPortalRole(portalRole);
  const apprLit = appr.map((s) => `'${s.replace(/'/g, "''")}'`).join(', ');

  const roApprovalsFilter = isRc
    ? `EXISTS (
        SELECT 1 FROM field_fix_region_releases frr
        WHERE frr.field_fix_id = ff.id
          AND frr.region_id = ANY($RC_REGION_IDS::uuid[])
          AND frr.released_to_rc_at IS NOT NULL
          AND frr.released_to_gd_at IS NULL
      )`
    : `ff.status IN (${apprLit})`;

  const roReleasedFilter = isRc
    ? `EXISTS (
        SELECT 1 FROM field_fix_region_releases frr
        WHERE frr.field_fix_id = ff.id
          AND frr.region_id = ANY($RC_REGION_IDS::uuid[])
          AND frr.released_to_gd_at IS NOT NULL
      )`
    : `ff.status IN ('pending_gd', 'released')`;

  return `
    COUNT(DISTINCT ff.id)::int AS all,
    COUNT(DISTINCT ff.id) FILTER (WHERE ff.status = 'draft')::int AS drafts,
    COUNT(DISTINCT ff.id) FILTER (WHERE ff.status IN ('returned_to_creator', 'returned'))::int AS returned,
    COUNT(DISTINCT ff.id) FILTER (WHERE ${roApprovalsFilter})::int AS approvals,
    COUNT(DISTINCT ff.id) FILTER (WHERE ${RELEASED_TAB_SQL})::int AS released,
    COUNT(DISTINCT ff.id) FILTER (WHERE ${roReleasedFilter})::int AS ro_released,
    COUNT(DISTINCT ff.id) FILTER (WHERE ff.status IN ('pending_gd', 'released'))::int AS gd_released,
    COUNT(DISTINCT ff.id) FILTER (WHERE ff.status = 'hold')::int AS hold,
    COUNT(DISTINCT ff.id) FILTER (WHERE ff.status = 'archived')::int AS archived,
    COUNT(DISTINCT ff.id) FILTER (WHERE ff.status = 'pending_cs_approval')::int AS cshq_awaiting_cs,
    COUNT(DISTINCT ff.id) FILTER (WHERE ff.status IN ('pending_rc', 'pending_gd'))::int AS cshq_in_progress,
    COUNT(DISTINCT ff.id) FILTER (WHERE ff.status = 'pending_cshq')::int AS cshq_new_from_qm,
    COUNT(DISTINCT ff.id) FILTER (WHERE ff.status = 'pending_gd')::int AS gd_pending
  `;
}
