import pool from '../config/database.js';
import { FieldFixService } from './FieldFixService.js';
import { elapsedMonths, vinCompletionWindowsByCfts } from './dashboardHelpers.js';

/**
 * Computes the Budget Monitoring dashboard rows per the Excel formulae spec.
 * Hierarchy: CFT (parent) -> Country (child).  Country rows carry
 * Allocated/Expense/Balance only -- per spec, T..Y (VIN columns) live at CFT
 * level only.
 */

const EMPTY_CELLS = () => ({ part: 0, labor: 0, nonOe: 0, services: 0, total: 0 });

function num(v) {
  if (v == null || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function totalOf(cells) {
  return num(cells.part) + num(cells.labor) + num(cells.nonOe) + num(cells.services);
}

function diffCells(a, b) {
  return {
    part: num(a.part) - num(b.part),
    labor: num(a.labor) - num(b.labor),
    nonOe: num(a.nonOe) - num(b.nonOe),
    services: num(a.services) - num(b.services),
    total: num(a.total) - num(b.total),
  };
}

function scaleCells(cells, factor) {
  return {
    part: num(cells.part) * factor,
    labor: num(cells.labor) * factor,
    nonOe: num(cells.nonOe) * factor,
    services: num(cells.services) * factor,
    total: num(cells.total) * factor,
  };
}

function isoDateOnly(d) {
  if (!d) return '';
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  const t = Date.parse(String(d));
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : '';
}

export class DashboardBudgetService {
  /**
   * @param {{ rcRegionId?: string|null, user?: object|null, page?: number, pageSize?: number, limit?: number }} [opts]
   * @returns {Promise<{ items: Array, total: number, page: number, pageSize: number, totalPages: number }>}
   */
  static async getBudgetOverview({
    rcRegionId = null,
    user = null,
    page = 1,
    pageSize = 10,
    limit = null,
  } = {}) {
    const effectivePageSize = Math.min(
      Math.max(1, limit != null ? Number(limit) : Number(pageSize) || 10),
      500,
    );
    const safePage = Math.max(1, Number(page) || 1);

    const { rows: scopedRows, total } = await FieldFixService.getBudgetOverviewFieldFixPage({
      user,
      rcRegionId,
      page: safePage,
      pageSize: effectivePageSize,
    });
    if (total === 0) {
      return { items: [], total: 0, page: safePage, pageSize: effectivePageSize, totalPages: 1 };
    }

    const pageFieldFixes = scopedRows.map((row) => normalizeFieldFix(row));
    const pageFfIds = pageFieldFixes.map((f) => f.id);
    const pageCftNumbers = [...new Set(pageFieldFixes.map((f) => f.ff_qm_code_number).filter(Boolean))];

    const [
      affectedByCft,
      countryAffectedByCft,
      countryNamesById,
      completedByCft,
      expenseByCft,
      countryExpenseByCft,
      vinWindowsByCft,
    ] = await Promise.all([
      affectedVinCountsByCft(pageFfIds, pageCftNumbers),
      affectedVinCountsByCftCountry(pageFfIds),
      loadCountriesByIds(),
      completedVinCountsByCft(pageCftNumbers),
      expenseTotalsByCft(pageCftNumbers),
      expenseTotalsByCftCountry(pageCftNumbers),
      vinCompletionWindowsByCfts(pageCftNumbers),
    ]);

    const out = [];
    for (const ff of pageFieldFixes) {
      const cft = ff.ff_qm_code_number || null;
      const allocated = {
        part: num(ff.planned_oem_parts_cost),
        labor: num(ff.planned_labour_cost),
        nonOe: num(ff.planned_non_oem_cost),
        services: num(ff.planned_services_cost),
      };
      allocated.total = totalOf(allocated);

      const expense = cft ? (expenseByCft.get(cft) || EMPTY_CELLS()) : EMPTY_CELLS();
      expense.total = totalOf(expense);

      const balance = diffCells(allocated, expense);

      const affectedVins = cft ? Number(affectedByCft.get(cft) || 0) : 0;
      const completedVins = cft ? Number(completedByCft.get(cft) || 0) : 0;

      const pctCompletion = affectedVins > 0 ? completedVins / affectedVins : 0;
      const vinWin = cft ? vinWindowsByCft.get(cft) : null;
      const last30 = vinWin?.last30 ?? 0;
      const last60 = vinWin?.last60 ?? 0;
      const last90 = vinWin?.last90 ?? 0;

      const pctLast30 = affectedVins > 0 ? last30 / affectedVins : 0;
      const pctLast60 = affectedVins > 0 ? last60 / affectedVins : 0;
      const pctLast90 = affectedVins > 0 ? last90 / affectedVins : 0;

      // Country children: split allocated proportionally to affected VIN share
      // (per plan A2); expense uses real per-country totals from work-order
      // costs joined through sold_to_country_map.
      const countriesForFf = ff.id ? (countryAffectedByCft.get(ff.id) || []) : [];
      const totalAffectedForFf = countriesForFf.reduce((s, c) => s + Number(c.affected || 0), 0)
        || affectedVins;

      const expenseByCountry = cft ? (countryExpenseByCft.get(cft) || new Map()) : new Map();

      const countries = countriesForFf.map((row) => {
        const share = totalAffectedForFf > 0 ? Number(row.affected || 0) / totalAffectedForFf : 0;
        const allocChild = scaleCells(allocated, share);
        const expChild = expenseByCountry.get(row.country_id || '__null__') || EMPTY_CELLS();
        expChild.total = totalOf(expChild);
        const meta = row.country_id ? countryNamesById.get(row.country_id) : null;
        return {
          countryId: row.country_id || null,
          countryCode: meta?.code || null,
          countryName: meta?.name || row.country_name_raw || 'Unassigned',
          releaseDate: isoDateOnly(ff.qm_release_date),
          elapsedMonths: elapsedMonths(ff.qm_release_date),
          allocated: allocChild,
          expense: expChild,
          balance: diffCells(allocChild, expChild),
        };
      });

      out.push({
        fieldFixId: ff.id,
        cftNumber: cft || '',
        name: ff.name,
        releaseDate: isoDateOnly(ff.qm_release_date),
        elapsedMonths: elapsedMonths(ff.qm_release_date),
        allocated,
        expense,
        balance,
        affectedVins,
        completedVins,
        pctCompletion,
        pctLast90,
        pctLast60,
        pctLast30,
        countries,
      });
    }

    return {
      items: out,
      total,
      page: safePage,
      pageSize: effectivePageSize,
      totalPages: Math.max(1, Math.ceil(total / effectivePageSize)),
    };
  }
}

/* -----------------------------------------------------------------------
 *  Internal helpers (kept colocated since only Budget uses them at this
 *  exact join shape).
 * --------------------------------------------------------------------- */

function normalizeFieldFix(row) {
  return {
    id: row.id,
    name: row.name || row.field_fix_name || '',
    ff_qm_code_number: row.ff_qm_code_number || row.qm_code || row.cft_number || null,
    qm_release_date: row.qm_release_date || row.release_date || null,
    planned_oem_parts_cost: row.planned_oem_parts_cost ?? 0,
    planned_labour_cost: row.planned_labour_cost ?? 0,
    planned_non_oem_cost: row.planned_non_oem_cost ?? 0,
    planned_services_cost: row.planned_services_cost ?? 0,
  };
}

async function affectedVinCountsByCft(ffIds, cftNumbers) {
  const map = new Map();
  if (cftNumbers.length === 0 || ffIds.length === 0) return map;
  const res = await pool.query(
    `SELECT ff.ff_qm_code_number AS cft, COUNT(DISTINCT v.vin)::int AS c
     FROM field_fix_vins v
     JOIN field_fixes ff ON ff.id = v.field_fix_id
     WHERE ff.id = ANY($1::uuid[])
       AND ff.ff_qm_code_number IS NOT NULL
     GROUP BY ff.ff_qm_code_number`,
    [ffIds]
  );
  for (const row of res.rows) map.set(row.cft, Number(row.c) || 0);
  return map;
}

async function affectedVinCountsByCftCountry(ffIds) {
  const map = new Map();
  if (ffIds.length === 0) return map;
  const res = await pool.query(
    `SELECT v.field_fix_id AS ff_id,
            v.country_id    AS country_id,
            v.country_name_raw AS country_name_raw,
            COUNT(DISTINCT v.vin)::int AS affected
     FROM field_fix_vins v
     WHERE v.field_fix_id = ANY($1::uuid[])
     GROUP BY v.field_fix_id, v.country_id, v.country_name_raw
     ORDER BY affected DESC`,
    [ffIds]
  );
  for (const row of res.rows) {
    if (!map.has(row.ff_id)) map.set(row.ff_id, []);
    map.get(row.ff_id).push({
      country_id: row.country_id,
      country_name_raw: row.country_name_raw,
      affected: row.affected,
    });
  }
  return map;
}

async function loadCountriesByIds() {
  const res = await pool.query(`SELECT id, code, name FROM countries`);
  const map = new Map();
  for (const row of res.rows) map.set(row.id, { code: row.code, name: row.name });
  return map;
}

async function completedVinCountsByCft(cftNumbers) {
  const map = new Map();
  if (cftNumbers.length === 0) return map;
  const res = await pool.query(
    `SELECT cft_number AS cft, COUNT(DISTINCT vin)::int AS c
     FROM falcon_work_orders
     WHERE cft_number = ANY($1::text[])
       AND status = 'completed'
     GROUP BY cft_number`,
    [cftNumbers]
  );
  for (const row of res.rows) map.set(row.cft, Number(row.c) || 0);
  return map;
}

async function expenseTotalsByCft(cftNumbers) {
  const map = new Map();
  if (cftNumbers.length === 0) return map;
  // Each closed WO has a single cost set: aggregate cost buckets per CFT.
  const res = await pool.query(
    `SELECT wo.cft_number AS cft,
            COALESCE(SUM(c.cost_part_jpy), 0)     AS part,
            COALESCE(SUM(c.cost_labor_jpy), 0)    AS labor,
            COALESCE(SUM(c.cost_non_oe_jpy), 0)   AS non_oe,
            COALESCE(SUM(c.cost_services_jpy), 0) AS services
     FROM falcon_work_orders wo
     JOIN falcon_work_order_costs c ON c.work_order_number = wo.work_order_number
     WHERE wo.cft_number = ANY($1::text[])
     GROUP BY wo.cft_number`,
    [cftNumbers]
  );
  for (const row of res.rows) {
    map.set(row.cft, {
      part: num(row.part),
      labor: num(row.labor),
      nonOe: num(row.non_oe),
      services: num(row.services),
      total: num(row.part) + num(row.labor) + num(row.non_oe) + num(row.services),
    });
  }
  return map;
}

async function expenseTotalsByCftCountry(cftNumbers) {
  const result = new Map(); // cft -> Map<country_id|'__null__', cells>
  if (cftNumbers.length === 0) return result;
  // Country comes from sold_to_country_map joined through sold_to_code; fall
  // back to falcon_work_orders.country_id when explicitly set.
  const res = await pool.query(
    `SELECT wo.cft_number AS cft,
            COALESCE(wo.country_id, stm.country_id) AS country_id,
            COALESCE(SUM(c.cost_part_jpy), 0)     AS part,
            COALESCE(SUM(c.cost_labor_jpy), 0)    AS labor,
            COALESCE(SUM(c.cost_non_oe_jpy), 0)   AS non_oe,
            COALESCE(SUM(c.cost_services_jpy), 0) AS services
     FROM falcon_work_orders wo
     JOIN falcon_work_order_costs c ON c.work_order_number = wo.work_order_number
     LEFT JOIN sold_to_country_map stm ON stm.sold_to_code = wo.sold_to_code
     WHERE wo.cft_number = ANY($1::text[])
     GROUP BY wo.cft_number, COALESCE(wo.country_id, stm.country_id)`,
    [cftNumbers]
  );
  for (const row of res.rows) {
    if (!result.has(row.cft)) result.set(row.cft, new Map());
    const inner = result.get(row.cft);
    const cid = row.country_id || '__null__';
    inner.set(cid, {
      part: num(row.part),
      labor: num(row.labor),
      nonOe: num(row.non_oe),
      services: num(row.services),
    });
  }
  return result;
}
