import { query } from '../config/database.js';

/**
 * Shared computation helpers for the Budget Monitoring + Parts Details
 * dashboards.  Each function mirrors a column in the Excel formulae spec.
 */

/**
 * Mirrors the Excel cell formula `=(TODAY()-RELEASE_DATE)/30` and renders
 * the result as a stringified integer ready for table display.  Falsy or
 * unparseable dates produce an empty string so callers can `||` for fallback.
 */
export function elapsedMonths(date) {
  if (!date) return '';
  const t = date instanceof Date ? date.getTime() : Date.parse(String(date));
  if (!Number.isFinite(t)) return '';
  const days = Math.max(0, Math.floor((Date.now() - t) / 86_400_000));
  return String(Math.floor(days / 30));
}

/** Strip whitespace so legacy spaced part numbers match D2S Material values. */
export function normalizeKitPartNumber(value) {
  if (value == null || value === '') return '';
  return String(value).trim().replace(/\s+/g, '');
}

function safeParseParts(partsJson) {
  if (!partsJson) return [];
  if (Array.isArray(partsJson)) return partsJson;
  if (typeof partsJson === 'string') {
    try {
      const parsed = JSON.parse(partsJson);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Returns every kit part number "owned" by a CFT: the parent CFT's own
 * kit_part_number plus every parts_json[*].kitPartNumber.  Used to scope
 * D2S allocation queries and Falcon work-order kit_part_number filters.
 *
 * Resolved via SQL by default; pass `cftRow` to skip the lookup when the
 * caller already has the row in memory.
 */
export async function kitPartNumbersForCft(cftNumber, cftRow = null) {
  if (!cftNumber) return [];
  let row = cftRow;
  if (!row) {
    const res = await query(
      `SELECT cft_number, kit_part_number, parts_json
       FROM master_cft_data
       WHERE cft_number = $1
       LIMIT 1`,
      [cftNumber]
    );
    row = res.rows[0] || null;
  }
  if (!row) {
    return [String(cftNumber).trim()].filter(Boolean);
  }
  const set = new Set();
  if (row.kit_part_number) set.add(String(row.kit_part_number).trim());
  for (const p of safeParseParts(row.parts_json)) {
    const kpn = p?.kitPartNumber || p?.kit_part_number;
    if (kpn) set.add(String(kpn).trim());
  }
  return [...set].filter(Boolean);
}

/**
 * Returns the COUNT(DISTINCT vin) of completed Falcon work orders for a
 * given CFT whose completion_date falls within the trailing `days` window
 * (today - days <= completion_date <= today).
 *
 * Used by both Budget and Parts services for the % Completed In Last 1/2/3
 * Months columns.
 */
export async function vinCompletionWindow(cftNumber, days) {
  if (!cftNumber || !Number.isFinite(days) || days <= 0) return 0;
  const res = await query(
    `SELECT COUNT(DISTINCT vin)::int AS c
     FROM falcon_work_orders
     WHERE cft_number = $1
       AND status = 'completed'
       AND completion_date >= (CURRENT_DATE - ($2::int || ' days')::interval)`,
    [cftNumber, days]
  );
  return Number(res.rows[0]?.c || 0);
}

/**
 * Batch VIN completion windows for many CFTs in one query (avoids 3×N round-trips
 * when paginating the budget overview table).
 *
 * @param {string[]} cftNumbers
 * @returns {Promise<Map<string, { last30: number, last60: number, last90: number }>>}
 */
export async function vinCompletionWindowsByCfts(cftNumbers) {
  const map = new Map();
  const list = [...new Set((cftNumbers || []).map((c) => String(c).trim()).filter(Boolean))];
  if (!list.length) return map;

  for (const cft of list) {
    map.set(cft, { last30: 0, last60: 0, last90: 0 });
  }

  // PostgreSQL does not allow COUNT(DISTINCT …) with FILTER; use CASE expressions instead.
  const res = await query(
    `SELECT cft_number AS cft,
            COUNT(DISTINCT CASE
              WHEN status = 'completed'
               AND completion_date >= (CURRENT_DATE - INTERVAL '30 days')
              THEN vin
            END)::int AS last_30,
            COUNT(DISTINCT CASE
              WHEN status = 'completed'
               AND completion_date >= (CURRENT_DATE - INTERVAL '60 days')
              THEN vin
            END)::int AS last_60,
            COUNT(DISTINCT CASE
              WHEN status = 'completed'
               AND completion_date >= (CURRENT_DATE - INTERVAL '90 days')
              THEN vin
            END)::int AS last_90
     FROM falcon_work_orders
     WHERE cft_number = ANY($1::text[])
     GROUP BY cft_number`,
    [list]
  );

  for (const row of res.rows) {
    map.set(row.cft, {
      last30: Number(row.last_30) || 0,
      last60: Number(row.last_60) || 0,
      last90: Number(row.last_90) || 0,
    });
  }

  return map;
}
