import { query } from '../config/database.js';
import { csvLine } from '../utils/csv.js';
import {
  applyFieldFixCountryFilter,
  applyFieldFixRegionFilter,
  applyVinCountryFilter,
  applyVinRegionFilter,
  buildVisibilitySql,
  parseUuidIdList,
} from '../models/SearchModel.js';
import { sanitizeSearchFilters, sanitizeSearchText } from '../utils/searchFilters.js';

/** Maximum rows per Reports Gallery export (CSV / Excel / PDF). */
export const REPORTS_GALLERY_EXPORT_MAX_ROWS = 1000;

function likePattern(q) {
  return `%${String(q || '').trim()}%`;
}

function normalizeScope(scope) {
  const s = String(scope || 'all').trim().toLowerCase();
  if (!s) return 'all';
  if (['all', 'title', 'part_number', 'vin', 'accounting_order', 'wsc'].includes(s)) return s;
  return 'all';
}

function applyReportsGalleryFilters(add, filters, { vinLevel = false, clauses = null } = {}) {
  if (filters?.field_fix_id) {
    add(vinLevel ? `ff.id = $X::uuid` : `ff.id = $X::uuid`, String(filters.field_fix_id));
  }
  if (filters?.cft_number) {
    const cft = String(filters.cft_number).trim();
    add(`(ff.cft_number = $X OR ff.ff_qm_code_number = $X)`, cft);
  }
  if (filters?.wsc_code) {
    const wsc = String(filters.wsc_code).trim();
    if (vinLevel) {
      add(
        `(COALESCE(fv.resolved_wsc_code, ff.wsc_code) = $X
          OR ff.wsc_code = $X
          OR ff.wsc_code LIKE $X || ',%'
          OR ff.wsc_code LIKE '%,' || $X
          OR ff.wsc_code LIKE '%,' || $X || ',%')`,
        wsc,
      );
    } else {
      add(
        `(ff.wsc_code = $X
          OR ff.wsc_code LIKE $X || ',%'
          OR ff.wsc_code LIKE '%,' || $X
          OR ff.wsc_code LIKE '%,' || $X || ',%'
          OR EXISTS (
            SELECT 1 FROM field_fix_vins fv_wsc
            WHERE fv_wsc.field_fix_id = ff.id AND fv_wsc.resolved_wsc_code = $X
          ))`,
        wsc,
      );
    }
  }
  if (filters?.completion_status) {
    const label = String(filters.completion_status).trim();
    if (vinLevel) {
      if (label === 'On Hold') {
        if (clauses) clauses.push('FALSE');
      } else if (label === 'Completed') {
        add(`fv.status = $X`, 'completed');
      } else if (label === 'In Progress') {
        add(`fv.status IN ($X::text[])`, ['pending', 'in_progress']);
      }
    } else if (label === 'On Hold') {
      add(`ff.status ~* $X`, 'hold');
    } else if (label === 'Completed') {
      add(`ff.status ~* $X`, 'released|completed|archived');
    } else if (label === 'In Progress') {
      add(`ff.status ~* $X`, 'pending|draft|returned|in_progress');
    }
  }
  if (vinLevel) {
    if (filters?.completion_date_from) {
      add(`fv.completion_date >= $X::timestamptz`, String(filters.completion_date_from));
    }
    if (filters?.completion_date_to) {
      add(`fv.completion_date <= $X::timestamptz`, `${String(filters.completion_date_to)}T23:59:59`);
    }
  }
}

function buildFieldFixWhere({ q = '', scope = 'all', filters: rawFilters = {}, rcRegionIds, gdCountryLabels }) {
  const filters = sanitizeSearchFilters(rawFilters);
  const vis = buildVisibilitySql({ rcRegionIds, gdCountryLabels });
  let pc = 1;
  const clauses2 = [];
  const params2 = [];
  const add2 = (sql, value) => {
    clauses2.push(sql.replace(/\$X/g, `$${pc}`));
    params2.push(value);
    pc += 1;
  };
  const visSql2 = vis.params?.length ? vis.sql.replace(/\$1(?!\d)/g, `$${pc}`) : vis.sql;
  clauses2.push(visSql2);
  for (const v of vis.params || []) {
    params2.push(v);
    pc += 1;
  }

  const queryText = sanitizeSearchText(q);
  const s = normalizeScope(scope);
  if (queryText) {
    const pat = likePattern(queryText);
    if (s === 'title') {
      add2(`ff.name ILIKE $X`, pat);
    } else if (s === 'accounting_order') {
      add2(`ff.mftbc_accounting_order ILIKE $X`, pat);
    } else if (s === 'part_number') {
      add2(
        `(ff.kit_part_number ILIKE $X OR EXISTS (SELECT 1 FROM field_fix_parts fp WHERE fp.field_fix_id = ff.id AND fp.part_number ILIKE $X))`,
        pat,
      );
    } else if (s === 'vin') {
      add2(`EXISTS (SELECT 1 FROM field_fix_vins fv WHERE fv.field_fix_id = ff.id AND fv.vin ILIKE $X)`, pat);
    } else if (s === 'wsc') {
      add2(
        `(ff.wsc_code ILIKE $X OR EXISTS (SELECT 1 FROM field_fix_vins fv WHERE fv.field_fix_id = ff.id AND fv.resolved_wsc_code ILIKE $X))`,
        pat,
      );
    } else {
      add2(
        `(
          ff.name ILIKE $X
          OR ff.wsc_code ILIKE $X
          OR ff.mftbc_accounting_order ILIKE $X
          OR ff.kit_part_number ILIKE $X
          OR EXISTS (SELECT 1 FROM field_fix_vins fv WHERE fv.field_fix_id = ff.id AND (fv.vin ILIKE $X OR fv.resolved_wsc_code ILIKE $X))
          OR EXISTS (SELECT 1 FROM field_fix_parts fp WHERE fp.field_fix_id = ff.id AND fp.part_number ILIKE $X)
        )`,
        pat,
      );
    }
  }

  if (filters?.status) {
    const statusList = String(filters.status)
      .split(',')
      .map((st) => st.trim())
      .filter(Boolean);
    if (statusList.length === 1) add2(`ff.status = $X`, statusList[0]);
    else if (statusList.length > 1) add2(`ff.status = ANY($X::text[])`, statusList);
  }
  if (filters?.type) {
    const typeList = String(filters.type)
      .split(',')
      .map((st) => st.trim())
      .filter(Boolean);
    if (typeList.length === 1) add2(`ff.campaign_type = $X`, typeList[0]);
    else if (typeList.length > 1) add2(`ff.campaign_type = ANY($X::text[])`, typeList);
  }
  applyFieldFixRegionFilter(add2, parseUuidIdList(filters, 'region_ids', 'region_id'));
  applyFieldFixCountryFilter(add2, parseUuidIdList(filters, 'country_ids', 'country_id'));
  if (filters?.vehicle_model_id) add2(`ff.vehicle_model_id = $X::uuid`, String(filters.vehicle_model_id));
  if (filters?.release_date_from) add2(`ff.qm_release_date >= $X::date`, String(filters.release_date_from));
  if (filters?.release_date_to) add2(`ff.qm_release_date <= $X::date`, String(filters.release_date_to));
  if (filters?.end_date_from) add2(`ff.target_end_date >= $X::date`, String(filters.end_date_from));
  if (filters?.end_date_to) add2(`ff.target_end_date <= $X::date`, String(filters.end_date_to));
  applyReportsGalleryFilters(add2, filters, { vinLevel: false, clauses: clauses2 });

  const where = clauses2.length ? `WHERE ${clauses2.join(' AND ')}` : '';
  return { where, params: params2 };
}

function buildVinWhere({ q = '', filters: rawFilters = {}, rcRegionIds, gdCountryLabels }) {
  const filters = sanitizeSearchFilters(rawFilters);
  const clauses2 = [];
  const params2 = [];
  let pc = 1;
  const add2 = (sql, value) => {
    clauses2.push(sql.replace(/\$X/g, `$${pc}`));
    params2.push(value);
    pc += 1;
  };

  const vis = buildVisibilitySql({ rcRegionIds, gdCountryLabels });
  const visSql = vis.params?.length ? vis.sql.replace(/\$1(?!\d)/g, `$${pc}`) : vis.sql;
  clauses2.push(visSql);
  for (const v of vis.params || []) {
    params2.push(v);
    pc += 1;
  }

  const queryText = sanitizeSearchText(q);
  if (queryText) add2(`fv.vin ILIKE $X`, likePattern(queryText));
  if (Array.isArray(rcRegionIds) && rcRegionIds.length > 0) {
    add2(`COALESCE(fv.vin_region_id, c.region_id) = ANY($X::uuid[])`, rcRegionIds);
  }

  if (filters?.status) {
    const statusList = String(filters.status)
      .split(',')
      .map((st) => st.trim())
      .filter(Boolean);
    if (statusList.length === 1) add2(`ff.status = $X`, statusList[0]);
    else if (statusList.length > 1) add2(`ff.status = ANY($X::text[])`, statusList);
  }
  if (filters?.type) {
    const typeList = String(filters.type)
      .split(',')
      .map((st) => st.trim())
      .filter(Boolean);
    if (typeList.length === 1) add2(`ff.campaign_type = $X`, typeList[0]);
    else if (typeList.length > 1) add2(`ff.campaign_type = ANY($X::text[])`, typeList);
  }
  applyVinRegionFilter(add2, parseUuidIdList(filters, 'region_ids', 'region_id'));
  applyVinCountryFilter(add2, parseUuidIdList(filters, 'country_ids', 'country_id'));
  if (filters?.vehicle_model_id) add2(`ff.vehicle_model_id = $X::uuid`, String(filters.vehicle_model_id));
  if (filters?.release_date_from) add2(`ff.qm_release_date >= $X::date`, String(filters.release_date_from));
  if (filters?.release_date_to) add2(`ff.qm_release_date <= $X::date`, String(filters.release_date_to));
  if (filters?.end_date_from) add2(`ff.target_end_date >= $X::date`, String(filters.end_date_from));
  if (filters?.end_date_to) add2(`ff.target_end_date <= $X::date`, String(filters.end_date_to));
  applyReportsGalleryFilters(add2, filters, { vinLevel: true, clauses: clauses2 });

  const where = clauses2.length ? `WHERE ${clauses2.join(' AND ')}` : '';
  return { where, params: params2 };
}

function isoDateOnly(d) {
  if (!d) return '';
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  const t = Date.parse(String(d));
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : '';
}

function mapVinStatusLabel(raw) {
  const s = String(raw || '').toLowerCase();
  if (s === 'completed') return 'Completed';
  if (s === 'not_applicable') return 'Not Applicable';
  return 'In Progress';
}

function deriveDeviation(targetEndDate, completionDate, status) {
  if (!targetEndDate) return 'On Track';
  const target = new Date(targetEndDate);
  if (Number.isNaN(target.getTime())) return 'On Track';
  const completion = completionDate ? new Date(completionDate) : null;
  const isCompleted = String(status).toLowerCase() === 'completed';
  if (isCompleted && completion && !Number.isNaN(completion.getTime())) {
    return completion.getTime() > target.getTime() ? 'Delayed' : 'On Track';
  }
  return Date.now() > target.getTime() ? 'Delayed' : 'On Track';
}

export const FIELD_FIX_EXPORT_COLUMNS = [
  'Field Fix Name',
  'Field Fix Type',
  'Release Date (QM)',
  'Release Date (CS)',
  'CFT No.',
  'WSC Code',
  'Countries',
  'Region',
  'VIN Affected',
  'VIN Completed',
];

export const VIN_EXPORT_COLUMNS = [
  'VIN Number',
  'Field Fix Name',
  'WSC Code',
  'Region',
  'Country',
  'VIN Status',
  'Completion Date',
  'Deviation',
  'Parts Order Status',
];

function fieldFixRowToCells(row, columns) {
  const wsc = String(row.wsc_code || '')
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean)
    .join('; ');
  const map = {
    'Field Fix Name': row.name || '',
    'Field Fix Type': row.campaign_type || '',
    'Release Date (QM)': isoDateOnly(row.qm_release_date),
    'Release Date (CS)': '',
    'CFT No.': row.cft_number || row.ff_qm_code_number || '',
    'WSC Code': wsc,
    Countries: row.country_name || '',
    Region: row.region_name || '',
    'VIN Affected': row.total_vins ?? 0,
    'VIN Completed': row.completed_vins ?? 0,
  };
  return columns.map((col) => map[col] ?? '');
}

function vinRowToCells(row, columns) {
  const vinStatus = mapVinStatusLabel(row.status);
  const map = {
    'VIN Number': row.vin || '',
    'Field Fix Name': row.field_fix_name || '',
    'WSC Code': row.wsc_code || '',
    Region: row.region_name || '',
    Country: row.country_name || '',
    'VIN Status': vinStatus,
    'Completion Date': isoDateOnly(row.completion_date),
    Deviation: deriveDeviation(row.target_end_date, row.completion_date, row.status),
    'Parts Order Status': vinStatus === 'Completed' ? 'Delivered' : 'Pending',
  };
  return columns.map((col) => map[col] ?? '');
}

export class ReportsGalleryExportService {
  /**
   * Stream field-fix report CSV (up to REPORTS_GALLERY_EXPORT_MAX_ROWS rows).
   */
  static async streamFieldFixesCsv(res, options = {}) {
    const columns =
      Array.isArray(options.columns) && options.columns.length > 0
        ? options.columns
        : FIELD_FIX_EXPORT_COLUMNS;

    const { where, params } = buildFieldFixWhere(options);
    const limitIdx = params.length + 1;
    const whereSql = where || 'WHERE TRUE';

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('X-Export-Row-Cap', String(REPORTS_GALLERY_EXPORT_MAX_ROWS));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="field_fix_report_${new Date().toISOString().slice(0, 10)}.csv"`,
    );
    res.write(`\uFEFF${csvLine(columns)}\n`);

    const rowsRes = await query(
      `
      SELECT
        ff.id,
        ff.name,
        ff.campaign_type,
        ff.qm_release_date,
        ff.cft_number,
        ff.ff_qm_code_number,
        ff.wsc_code,
        COALESCE(ff.total_vins, 0)::int AS total_vins,
        COALESCE(ff.completed_vins, 0)::int AS completed_vins,
        COALESCE(vin_regions.region_name, r.name) AS region_name,
        c.name AS country_name
      FROM field_fixes ff
      LEFT JOIN regions r ON ff.region_id = r.id
      LEFT JOIN countries c ON ff.country_id = c.id
      LEFT JOIN LATERAL (
        SELECT STRING_AGG(region_name, ', ' ORDER BY region_name) AS region_name
        FROM (
          SELECT DISTINCT TRIM(reg_eff.name) AS region_name
          FROM field_fix_vins fv
          LEFT JOIN vins vm_vin ON UPPER(TRIM(vm_vin.vin)) = UPPER(TRIM(fv.vin))
          LEFT JOIN countries c_vin ON c_vin.id = COALESCE(fv.country_id, vm_vin.country_id)
          LEFT JOIN regions reg_eff ON reg_eff.id = COALESCE(fv.vin_region_id, c_vin.region_id)
          WHERE fv.field_fix_id = ff.id
            AND TRIM(reg_eff.name) IS NOT NULL
            AND TRIM(reg_eff.name) <> ''
        ) scoped_regions
      ) vin_regions ON TRUE
      ${whereSql}
      ORDER BY ff.id
      LIMIT $${limitIdx}
      `,
      [...params, REPORTS_GALLERY_EXPORT_MAX_ROWS],
    );

    for (const row of rowsRes.rows || []) {
      res.write(`${csvLine(fieldFixRowToCells(row, columns))}\n`);
    }

    res.end();
  }

  /**
   * Stream VIN-level report CSV (up to REPORTS_GALLERY_EXPORT_MAX_ROWS rows).
   */
  static async streamVinsCsv(res, options = {}) {
    const columns =
      Array.isArray(options.columns) && options.columns.length > 0
        ? options.columns
        : VIN_EXPORT_COLUMNS;

    const { where, params } = buildVinWhere(options);
    const limitIdx = params.length + 1;
    const whereSql = where || 'WHERE TRUE';

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('X-Export-Row-Cap', String(REPORTS_GALLERY_EXPORT_MAX_ROWS));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="vin_level_report_${new Date().toISOString().slice(0, 10)}.csv"`,
    );
    res.write(`\uFEFF${csvLine(columns)}\n`);

    const rowsRes = await query(
      `
      SELECT
        fv.id,
        fv.vin,
        ff.name AS field_fix_name,
        ff.target_end_date,
        COALESCE(fv.resolved_wsc_code, ff.wsc_code) AS wsc_code,
        r.name AS region_name,
        COALESCE(c.name, fv.country_name_raw) AS country_name,
        fv.status,
        fv.completion_date
      FROM field_fixes ff
      JOIN field_fix_vins fv ON fv.field_fix_id = ff.id
      LEFT JOIN countries c ON c.id = COALESCE(fv.country_id, ff.country_id)
      LEFT JOIN regions r ON r.id = COALESCE(fv.vin_region_id, c.region_id)
      ${whereSql}
      ORDER BY fv.id
      LIMIT $${limitIdx}
      `,
      [...params, REPORTS_GALLERY_EXPORT_MAX_ROWS],
    );

    for (const row of rowsRes.rows || []) {
      res.write(`${csvLine(vinRowToCells(row, columns))}\n`);
    }

    res.end();
  }
}
