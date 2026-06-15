import pool from '../config/database.js';
import { FieldFixService } from './FieldFixService.js';
import { D2S_BLOB_SOURCE } from './d2s/D2sKpiBlobMapper.js';
import {
  elapsedMonths,
  kitPartNumbersForCft,
  normalizeKitPartNumber,
  vinCompletionWindow,
} from './dashboardHelpers.js';

/**
 * Computes the Parts Details ("Parts Consumption") dashboard rows per the
 * Excel formulae spec.  Hierarchy: CFT (parent) -> Kit Part -> Country.
 *
 *  - PART ALLOCATION columns: SUM over `d2s_parts_allocations` where
 *    `source = 'd2s_blob'` (weekly Azure KPI file) for kits owned by the CFT.
 *  - PART_CONSUMED: COUNT(*) of falcon_work_orders rows for those kits (one
 *    consumed kit per VIN claimed; per plan A5 swap to SUM(qty) when Falcon
 *    ships explicit consumption qty).
 *  - BALANCE: totalPossibleQty - partConsumed (per cell J20=E20-I20).
 *  - VIN columns at CFT level only.
 */

const EMPTY_ALLOC = () => ({
  totalPossibleQty: 0,
  ordersCreatedQty: 0,
  allocatedQty: 0,
  totalShipment: 0,
});

function num(v) {
  if (v == null || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function addAlloc(target, row) {
  target.totalPossibleQty += num(row.totalPossibleQty ?? row.possible_order_qty);
  target.ordersCreatedQty += num(row.ordersCreatedQty ?? row.orders_created_qty);
  target.allocatedQty += num(row.allocatedQty ?? row.allocated_qty);
  target.totalShipment += num(row.totalShipment ?? row.total_shipment_qty);
  return target;
}

function isoDateOnly(d) {
  if (!d) return '';
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  const t = Date.parse(String(d));
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : '';
}

const EMPTY_PARTS_TOTALS = () => ({
  totalPossibleQty: 0,
  ordersCreatedQty: 0,
  allocatedQty: 0,
  totalShipment: 0,
  partsConsumed: 0,
});

export class DashboardPartsService {
  /**
   * @param {{ rcRegionId?: string|null, user?: object|null, page?: number, pageSize?: number, limit?: number|null, filters?: object }} [opts]
   * @returns {Promise<{ items: Array, total: number, page: number, pageSize: number, totalPages: number, totals: object }>}
   */
  static async getPartsOverview({
    rcRegionId = null,
    user = null,
    page = 1,
    pageSize = 10,
    limit = null,
    filters = {},
    includeTotals = true,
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
      filters,
    });

    if (total === 0) {
      return {
        items: [],
        total: 0,
        page: safePage,
        pageSize: effectivePageSize,
        totalPages: 1,
        totals: includeTotals ? EMPTY_PARTS_TOTALS() : undefined,
      };
    }

    const pageFieldFixes = scopedRows.map((row) => normalizeFieldFix(row));

    if (!includeTotals) {
      const pageContext = await buildPartsAggregationContext(pageFieldFixes);
      const items = await buildPartsOverviewItems(pageFieldFixes, pageContext);
      return {
        items,
        total,
        page: safePage,
        pageSize: effectivePageSize,
        totalPages: Math.max(1, Math.ceil(total / effectivePageSize)),
        totals: undefined,
      };
    }

    const allRows = await FieldFixService.getBudgetOverviewFieldFixAll({
      user,
      rcRegionId,
      filters,
    });
    const allFieldFixes = allRows.map((row) => normalizeFieldFix(row));
    const context = await buildPartsAggregationContext(allFieldFixes);
    const totals = computePartsTotals(allFieldFixes, context);
    const items = await buildPartsOverviewItems(pageFieldFixes, context);

    return {
      items,
      total,
      page: safePage,
      pageSize: effectivePageSize,
      totalPages: Math.max(1, Math.ceil(total / effectivePageSize)),
      totals,
    };
  }

  /**
   * Grand totals across all in-scope (optionally filtered) field fixes.
   * @param {{ rcRegionId?: string|null, user?: object|null, filters?: object }} [opts]
   */
  static async getPartsTotals({
    rcRegionId = null,
    user = null,
    filters = {},
  } = {}) {
    const allRows = await FieldFixService.getBudgetOverviewFieldFixAll({
      user,
      rcRegionId,
      filters,
    });
    if (allRows.length === 0) return EMPTY_PARTS_TOTALS();
    const allFieldFixes = allRows.map((row) => normalizeFieldFix(row));
    const context = await buildPartsAggregationContext(allFieldFixes);
    return computePartsTotals(allFieldFixes, context);
  }
}

/* -----------------------------------------------------------------------
 *  Internal helpers
 * --------------------------------------------------------------------- */

async function buildPartsAggregationContext(fieldFixes) {
  const cftNumbers = [...new Set(fieldFixes.map((f) => f.ff_qm_code_number).filter(Boolean))];
  const ffIds = fieldFixes.map((f) => f.id);

  const [masterByCft, countriesById, partsByFieldFix] = await Promise.all([
    loadMasterByCft(cftNumbers),
    loadCountriesByIds(),
    loadPartsByFieldFix(ffIds),
  ]);

  const kitsByCft = new Map();
  const allKits = new Set();
  for (const cft of cftNumbers) {
    const kits = await kitPartNumbersForCft(cft, masterByCft.get(cft));
    kitsByCft.set(cft, kits);
    for (const k of kits) allKits.add(k);
  }
  for (const partSet of partsByFieldFix.values()) {
    for (const p of partSet) allKits.add(p);
  }
  const allKitsArr = [...allKits];

  const [allocByKitSold, consumedByCftKitCountryMap] = await Promise.all([
    allocationsByKitAndSoldTo(allKitsArr),
    consumedByCftKitCountry(cftNumbers, allKitsArr),
  ]);

  return {
    kitsByCft,
    partsByFieldFix,
    countriesById,
    allocByKitSold,
    consumedByCftKitCountryMap,
  };
}

function computeCftPartsMetrics(ff, context, { includeKitChildren = false } = {}) {
  const {
    kitsByCft,
    partsByFieldFix,
    countriesById,
    allocByKitSold,
    consumedByCftKitCountryMap,
  } = context;

  const cft = ff.ff_qm_code_number || null;
  const hasFieldFixParts = (partsByFieldFix.get(ff.id)?.size ?? 0) > 0;
  const kits = unionKitPartNumbers(
    cft ? (kitsByCft.get(cft) || []) : [],
    partsByFieldFix.get(ff.id),
  );

  const kitChildren = [];
  const cftAlloc = EMPTY_ALLOC();
  let cftConsumed = 0;

  for (const kit of kits) {
    const allocRows = allocByKitSold.get(normalizeKitPartNumber(kit)) || [];
    const kitAlloc = EMPTY_ALLOC();
    const allocByCountry = new Map();
    for (const r of allocRows) {
      addAlloc(kitAlloc, r);
      const cid = r.country_id || '__null__';
      if (!allocByCountry.has(cid)) allocByCountry.set(cid, EMPTY_ALLOC());
      addAlloc(allocByCountry.get(cid), r);
    }

    const consumedByCountryForKit =
      (cft && consumedByCftKitCountryMap.get(`${cft}|${normalizeKitPartNumber(kit)}`)) ||
      new Map();
    const kitConsumed = [...consumedByCountryForKit.values()].reduce((s, n) => s + num(n), 0);

    const hasAnyAllocation =
      kitAlloc.totalPossibleQty + kitAlloc.ordersCreatedQty +
      kitAlloc.allocatedQty + kitAlloc.totalShipment > 0;
    if (!hasAnyAllocation && kitConsumed === 0) continue;

    if (includeKitChildren) {
      const countryIds = new Set([
        ...allocByCountry.keys(),
        ...consumedByCountryForKit.keys(),
      ]);
      const countryRows = [...countryIds].map((cid) => {
        const alloc = allocByCountry.get(cid) || EMPTY_ALLOC();
        const consumed = num(consumedByCountryForKit.get(cid));
        const meta = cid === '__null__' ? null : countriesById.get(cid);
        return {
          countryId: cid === '__null__' ? null : cid,
          countryCode: meta?.code || null,
          countryName: meta?.name || 'Unassigned',
          allocation: alloc,
          partConsumed: consumed,
          balance: num(alloc.totalPossibleQty) - consumed,
        };
      }).sort((a, b) => num(b.allocation.totalPossibleQty) - num(a.allocation.totalPossibleQty));

      kitChildren.push({
        kitPartNumber: kit,
        allocation: kitAlloc,
        partConsumed: kitConsumed,
        balance: num(kitAlloc.totalPossibleQty) - kitConsumed,
        countries: countryRows,
      });
    }

    addAlloc(cftAlloc, {
      totalPossibleQty: kitAlloc.totalPossibleQty,
      ordersCreatedQty: kitAlloc.ordersCreatedQty,
      allocatedQty: kitAlloc.allocatedQty,
      totalShipment: kitAlloc.totalShipment,
    });
    cftConsumed += kitConsumed;
  }

  return { cft, cftAlloc, cftConsumed, kitChildren, hasFieldFixParts };
}

function computePartsTotals(fieldFixes, context) {
  const totals = EMPTY_PARTS_TOTALS();
  for (const ff of fieldFixes) {
    const { cftAlloc, cftConsumed } = computeCftPartsMetrics(ff, context);
    addAlloc(totals, cftAlloc);
    totals.partsConsumed += cftConsumed;
  }
  return totals;
}

async function buildPartsOverviewItems(fieldFixes, context) {
  const ffIds = fieldFixes.map((f) => f.id);
  const cftNumbers = [...new Set(fieldFixes.map((f) => f.ff_qm_code_number).filter(Boolean))];

  const [affectedByCft, completedByCft] = await Promise.all([
    affectedVinCountsByCft(ffIds),
    completedVinCountsByCft(cftNumbers),
  ]);

  const out = [];
  for (const ff of fieldFixes) {
    const { cft, cftAlloc, cftConsumed, kitChildren, hasFieldFixParts } = computeCftPartsMetrics(
      ff,
      context,
      { includeKitChildren: true },
    );

    const affectedVins = ff.id ? Number(affectedByCft.get(ff.id) || 0) : 0;
    const completedVins = cft ? Number(completedByCft.get(cft) || 0) : 0;
    const pctCompletion = affectedVins > 0 ? completedVins / affectedVins : 0;

    const [last30, last60, last90] = cft
      ? await Promise.all([
          vinCompletionWindow(cft, 30),
          vinCompletionWindow(cft, 60),
          vinCompletionWindow(cft, 90),
        ])
      : [0, 0, 0];

    const pctLast30 = affectedVins > 0 ? last30 / affectedVins : 0;
    const pctLast60 = affectedVins > 0 ? last60 / affectedVins : 0;
    const pctLast90 = affectedVins > 0 ? last90 / affectedVins : 0;

    out.push({
      fieldFixId: ff.id,
      cftNumber: cft || '',
      name: ff.name,
      releaseDate: isoDateOnly(ff.qm_release_date),
      elapsedMonths: elapsedMonths(ff.qm_release_date),
      hasFieldFixParts,
      allocation: cftAlloc,
      partConsumed: cftConsumed,
      balance: num(cftAlloc.totalPossibleQty) - cftConsumed,
      affectedVins,
      completedVins,
      pctCompletion,
      pctLast90,
      pctLast60,
      pctLast30,
      kits: kitChildren,
    });
  }

  return out;
}

function normalizeFieldFix(row) {
  return {
    id: row.id,
    name: row.name || row.field_fix_name || '',
    ff_qm_code_number: row.ff_qm_code_number || row.qm_code || row.cft_number || null,
    qm_release_date: row.qm_release_date || row.release_date || null,
  };
}

function unionKitPartNumbers(cftKits, fieldFixParts) {
  const set = new Set();
  for (const k of cftKits || []) {
    const normalized = normalizeKitPartNumber(k);
    if (normalized) set.add(normalized);
  }
  for (const p of fieldFixParts || []) {
    const normalized = normalizeKitPartNumber(p);
    if (normalized) set.add(normalized);
  }
  return [...set];
}

/**
 * Returns Map<field_fix_id, Set<part_number>> from field_fix_parts.
 * Migrated field fixes have no master_cft_data row; their part numbers are
 * the join key to d2s_parts_allocations.kit_part_number (Excel Material).
 */
async function loadPartsByFieldFix(ffIds) {
  const map = new Map();
  if (ffIds.length === 0) return map;
  const res = await pool.query(
    `SELECT field_fix_id, part_number
     FROM field_fix_parts
     WHERE field_fix_id = ANY($1::uuid[])`,
    [ffIds]
  );
  for (const row of res.rows) {
    const part = normalizeKitPartNumber(row.part_number);
    if (!part) continue;
    if (!map.has(row.field_fix_id)) map.set(row.field_fix_id, new Set());
    map.get(row.field_fix_id).add(part);
  }
  return map;
}

async function loadMasterByCft(cftNumbers) {
  const map = new Map();
  if (cftNumbers.length === 0) return map;
  const res = await pool.query(
    `SELECT cft_number, kit_part_number, parts_json
     FROM master_cft_data
     WHERE cft_number = ANY($1::text[])`,
    [cftNumbers]
  );
  for (const row of res.rows) map.set(row.cft_number, row);
  return map;
}

async function loadCountriesByIds() {
  const res = await pool.query(`SELECT id, code, name FROM countries`);
  const map = new Map();
  for (const row of res.rows) map.set(row.id, { code: row.code, name: row.name });
  return map;
}

/**
 * Returns Map<kitPartNumber, Array<{ sold_to_code, country_id, ...qtys }>>.
 * Joins d2s_parts_allocations with sold_to_country_map so country_id is
 * available without a second query.
 */
async function allocationsByKitAndSoldTo(kits) {
  const map = new Map();
  if (kits.length === 0) return map;
  const normalizedKits = [...new Set(kits.map((k) => normalizeKitPartNumber(k)).filter(Boolean))];
  if (normalizedKits.length === 0) return map;
  const res = await pool.query(
    `SELECT replace(d.kit_part_number, ' ', '') AS kit_part_number,
            d.sold_to_code,
            stm.country_id,
            d.possible_order_qty,
            d.orders_created_qty,
            d.allocated_qty,
            d.total_shipment_qty
     FROM d2s_parts_allocations d
     LEFT JOIN sold_to_country_map stm ON stm.sold_to_code = d.sold_to_code
     WHERE replace(d.kit_part_number, ' ', '') = ANY($1::text[])
       AND d.source = $2`,
    [normalizedKits, D2S_BLOB_SOURCE]
  );
  for (const row of res.rows) {
    const kitKey = normalizeKitPartNumber(row.kit_part_number);
    if (!map.has(kitKey)) map.set(kitKey, []);
    map.get(kitKey).push({
      sold_to_code: row.sold_to_code,
      country_id: row.country_id,
      possible_order_qty: row.possible_order_qty,
      orders_created_qty: row.orders_created_qty,
      allocated_qty: row.allocated_qty,
      total_shipment_qty: row.total_shipment_qty,
    });
  }
  return map;
}

/**
 * Returns Map<"cft|kit", Map<country_id|'__null__', count>>.
 * Per plan A5: "consumed" is treated as COUNT(*) (one consumed kit per VIN).
 */
async function consumedByCftKitCountry(cftNumbers, kits) {
  const out = new Map();
  if (cftNumbers.length === 0 || kits.length === 0) return out;
  const normalizedKits = [...new Set(kits.map((k) => normalizeKitPartNumber(k)).filter(Boolean))];
  if (normalizedKits.length === 0) return out;
  const res = await pool.query(
    `SELECT wo.cft_number AS cft,
            replace(wo.kit_part_number, ' ', '') AS kit,
            COALESCE(wo.country_id, stm.country_id) AS country_id,
            COUNT(*)::int AS consumed
     FROM falcon_work_orders wo
     LEFT JOIN sold_to_country_map stm ON stm.sold_to_code = wo.sold_to_code
     WHERE wo.cft_number = ANY($1::text[])
       AND replace(wo.kit_part_number, ' ', '') = ANY($2::text[])
     GROUP BY wo.cft_number, replace(wo.kit_part_number, ' ', ''), COALESCE(wo.country_id, stm.country_id)`,
    [cftNumbers, normalizedKits]
  );
  for (const row of res.rows) {
    const key = `${row.cft}|${normalizeKitPartNumber(row.kit)}`;
    if (!out.has(key)) out.set(key, new Map());
    const inner = out.get(key);
    const cid = row.country_id || '__null__';
    inner.set(cid, Number(row.consumed) || 0);
  }
  return out;
}

async function affectedVinCountsByCft(ffIds) {
  const map = new Map();
  if (ffIds.length === 0) return map;
  const res = await pool.query(
    `SELECT field_fix_id, COUNT(DISTINCT vin)::int AS c
     FROM field_fix_vins
     WHERE field_fix_id = ANY($1::uuid[])
     GROUP BY field_fix_id`,
    [ffIds]
  );
  for (const row of res.rows) map.set(row.field_fix_id, Number(row.c) || 0);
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
