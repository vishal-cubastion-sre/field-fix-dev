#!/usr/bin/env node
/*
  Post-import validator for the dashboard demo CSV pack.

  Computes per-CFT rollups directly from the DB (field_fixes joined with
  falcon_work_orders, falcon_work_order_costs, d2s_parts_allocations,
  sold_to_country_map) and compares them to the expected metrics shipped
  in `26_expected_dashboard_rollup.csv`.

  Usage:
    node backend/scripts/validate_dashboard_demo_rollups.js [path/to/pack.zip]

  Exit code is non-zero when any required metric mismatches.

  Numeric comparisons use a small tolerance for monetary/percentage values
  to absorb formatting differences (e.g. trailing zeroes, JPY rounding).
*/

import '../load-env.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import PizZip from 'pizzip';
import { query } from '../config/database.js';
import { parseCsv } from './import_dashboard_demo_csv_pack.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MONEY_TOL = 1; // JPY rounding tolerance
const PCT_TOL = 0.005; // percentage point tolerance

function defaultZipPath() {
    const candidates = [
        path.resolve(process.cwd(), 'ffp_dashboard_demo_csv_pack.zip'),
        path.resolve(__dirname, '../../ffp_dashboard_demo_csv_pack.zip'),
        path.resolve(process.env.HOME || '', 'Downloads/ffp_dashboard_demo_csv_pack.zip'),
    ];
    for (const c of candidates) {
        if (fs.existsSync(c)) return c;
    }
    return candidates[0];
}

function loadExpected(zipPath) {
    const buf = fs.readFileSync(zipPath);
    const zip = new PizZip(buf);
    const file = zip.file('26_expected_dashboard_rollup.csv');
    if (!file) throw new Error('26_expected_dashboard_rollup.csv missing from ZIP');
    return parseCsv(file.asText());
}

async function computeRollups() {
    const sql = `
        WITH ff AS (
            SELECT ff.id,
                   ff.cft_number,
                   ff.name AS field_fix_name,
                   ff.status,
                   ff.campaign_type,
                   ff.total_vins AS affected_vins,
                   COALESCE(ff.planned_oem_parts_cost, 0)
                   + COALESCE(ff.planned_labour_cost, 0)
                   + COALESCE(ff.planned_services_cost, 0)
                   + COALESCE(ff.planned_non_oem_cost, 0) AS planned_budget_total_jpy,
                   ff.kit_part_number AS parent_kit
            FROM field_fixes ff
            WHERE ff.cft_number IS NOT NULL
        ),
        cft_kits AS (
            SELECT m.cft_number,
                   k AS kit_part_number
            FROM master_cft_data m
            CROSS JOIN LATERAL (
                SELECT m.kit_part_number AS k
                UNION ALL
                SELECT child.value->>'kitPartNumber' AS k
                FROM jsonb_array_elements(COALESCE(m.parts_json, '[]'::jsonb)) AS child
                WHERE child.value ? 'kitPartNumber'
            ) sub
            WHERE k IS NOT NULL
        ),
        falcon_per_cft AS (
            -- falcon_part_consumed_rows = total work-order rows for the CFT
            -- (each row represents one part-consumption event regardless of
            -- the status flag).  falcon_completed_vins counts unique VINs with
            -- status='completed'.
            SELECT fwo.cft_number,
                   COUNT(*) AS falcon_part_consumed_rows,
                   COUNT(DISTINCT fwo.vin) FILTER (WHERE fwo.status = 'completed') AS falcon_completed_vins,
                   COUNT(DISTINCT fwo.vin) FILTER (
                       WHERE fwo.status = 'completed'
                         AND fwo.completion_date >= (CURRENT_DATE - INTERVAL '30 days')
                   ) AS completed_last_30_days,
                   COUNT(DISTINCT fwo.vin) FILTER (
                       WHERE fwo.status = 'completed'
                         AND fwo.completion_date >= (CURRENT_DATE - INTERVAL '60 days')
                   ) AS completed_last_60_days,
                   COUNT(DISTINCT fwo.vin) FILTER (
                       WHERE fwo.status = 'completed'
                         AND fwo.completion_date >= (CURRENT_DATE - INTERVAL '90 days')
                   ) AS completed_last_90_days
            FROM falcon_work_orders fwo
            GROUP BY fwo.cft_number
        ),
        falcon_costs_per_cft AS (
            SELECT fwo.cft_number,
                   COALESCE(SUM(fwc.cost_part_jpy), 0)     AS falcon_expense_part_jpy,
                   COALESCE(SUM(fwc.cost_labor_jpy), 0)    AS falcon_expense_labor_jpy,
                   COALESCE(SUM(fwc.cost_non_oe_jpy), 0)   AS falcon_expense_non_oe_jpy,
                   COALESCE(SUM(fwc.cost_services_jpy), 0) AS falcon_expense_services_jpy
            FROM (SELECT DISTINCT cft_number, work_order_number FROM falcon_work_orders) fwo
            JOIN falcon_work_order_costs fwc
              ON fwc.work_order_number = fwo.work_order_number
            GROUP BY fwo.cft_number
        ),
        d2s_per_cft AS (
            SELECT k.cft_number,
                   COALESCE(SUM(d.possible_order_qty), 0) AS d2s_total_possible_qty,
                   COALESCE(SUM(d.orders_created_qty), 0) AS d2s_orders_created_qty,
                   COALESCE(SUM(d.allocated_qty), 0)      AS d2s_allocated_qty,
                   COALESCE(SUM(d.total_shipment_qty), 0) AS d2s_total_shipment_qty
            FROM cft_kits k
            JOIN d2s_parts_allocations d ON d.kit_part_number = k.kit_part_number
            GROUP BY k.cft_number
        ),
        country_split AS (
            -- The packaged rollup countries column is the per-CFT
            -- breakdown of affected VINs (field_fix_vins), not of falcon
            -- completions.  Match the same shape by counting VINs grouped by
            -- their country via the field_fix_vins.country_id FK.
            SELECT ff_inner.cft_number,
                   c.code AS country_code,
                   COUNT(DISTINCT ffv.vin) AS vins
            FROM field_fixes ff_inner
            JOIN field_fix_vins ffv ON ffv.field_fix_id = ff_inner.id
            JOIN countries c ON c.id = ffv.country_id
            WHERE ff_inner.cft_number IS NOT NULL
            GROUP BY ff_inner.cft_number, c.code
        ),
        country_strings AS (
            SELECT cft_number,
                   string_agg(country_code || ':' || vins, '|' ORDER BY vins DESC, country_code) AS countries
            FROM country_split
            GROUP BY cft_number
        )
        SELECT
            ff.cft_number,
            ff.field_fix_name,
            ff.status,
            ff.campaign_type,
            ff.affected_vins,
            ff.planned_budget_total_jpy::float8 AS planned_budget_total_jpy,
            COALESCE(fc.falcon_expense_part_jpy, 0)::float8     AS falcon_expense_part_jpy,
            COALESCE(fc.falcon_expense_labor_jpy, 0)::float8    AS falcon_expense_labor_jpy,
            COALESCE(fc.falcon_expense_non_oe_jpy, 0)::float8   AS falcon_expense_non_oe_jpy,
            COALESCE(fc.falcon_expense_services_jpy, 0)::float8 AS falcon_expense_services_jpy,
            (COALESCE(fc.falcon_expense_part_jpy, 0)
             + COALESCE(fc.falcon_expense_labor_jpy, 0)
             + COALESCE(fc.falcon_expense_non_oe_jpy, 0)
             + COALESCE(fc.falcon_expense_services_jpy, 0))::float8 AS falcon_expense_total_jpy,
            (ff.planned_budget_total_jpy
              - (COALESCE(fc.falcon_expense_part_jpy, 0)
                 + COALESCE(fc.falcon_expense_labor_jpy, 0)
                 + COALESCE(fc.falcon_expense_non_oe_jpy, 0)
                 + COALESCE(fc.falcon_expense_services_jpy, 0)))::float8 AS budget_balance_jpy,
            COALESCE(fp.falcon_completed_vins, 0) AS falcon_completed_vins,
            CASE WHEN ff.affected_vins > 0
                 THEN ROUND(COALESCE(fp.falcon_completed_vins, 0)::numeric / ff.affected_vins, 4)
                 ELSE 0 END::float8 AS pct_completion,
            COALESCE(fp.completed_last_30_days, 0) AS completed_last_30_days,
            COALESCE(fp.completed_last_60_days, 0) AS completed_last_60_days,
            COALESCE(fp.completed_last_90_days, 0) AS completed_last_90_days,
            COALESCE(dp.d2s_total_possible_qty, 0) AS d2s_total_possible_qty,
            COALESCE(dp.d2s_orders_created_qty, 0) AS d2s_orders_created_qty,
            COALESCE(dp.d2s_allocated_qty, 0)      AS d2s_allocated_qty,
            COALESCE(dp.d2s_total_shipment_qty, 0) AS d2s_total_shipment_qty,
            COALESCE(fp.falcon_part_consumed_rows, 0) AS falcon_part_consumed_rows,
            (COALESCE(dp.d2s_total_possible_qty, 0)
              - COALESCE(fp.falcon_part_consumed_rows, 0)) AS parts_balance_possible_minus_consumed,
            COALESCE(cs.countries, '') AS countries
        FROM ff
        LEFT JOIN falcon_per_cft fp ON fp.cft_number = ff.cft_number
        LEFT JOIN falcon_costs_per_cft fc ON fc.cft_number = ff.cft_number
        LEFT JOIN d2s_per_cft dp ON dp.cft_number = ff.cft_number
        LEFT JOIN country_strings cs ON cs.cft_number = ff.cft_number
        ORDER BY ff.cft_number
    `;
    const res = await query(sql);
    return res.rows;
}

// Numeric metrics where small differences (e.g. JPY rounding) are acceptable.
const MONETARY_FIELDS = new Set([
    'planned_budget_total_jpy',
    'falcon_expense_part_jpy',
    'falcon_expense_labor_jpy',
    'falcon_expense_non_oe_jpy',
    'falcon_expense_services_jpy',
    'falcon_expense_total_jpy',
    'budget_balance_jpy',
]);
const PERCENT_FIELDS = new Set(['pct_completion']);

// Fields that depend on CURRENT_DATE; skipped because the CSV was pinned at
// a fixed reference date and would drift over time.  Use --strict to enforce.
const DATE_DRIFTY_FIELDS = new Set([
    'completed_last_30_days',
    'completed_last_60_days',
    'completed_last_90_days',
]);

const COUNTRIES_FIELD = 'countries';

function normalisedCountries(value) {
    // Order-independent comparison of "AU:6|ID:6|MY:6" strings.
    return String(value || '')
        .split('|')
        .filter(Boolean)
        .map((s) => s.trim())
        .sort()
        .join('|');
}

function compareRow(expected, actual, opts) {
    const diffs = [];
    for (const key of Object.keys(expected)) {
        if (key === 'cft_number' || key === 'field_fix_name') continue;
        if (DATE_DRIFTY_FIELDS.has(key) && !opts.strict) continue;
        const exp = expected[key];
        const act = actual[key];
        if (key === COUNTRIES_FIELD) {
            if (normalisedCountries(exp) !== normalisedCountries(act)) {
                diffs.push({ key, expected: exp, actual: act });
            }
            continue;
        }
        const expN = Number(exp);
        const actN = Number(act);
        if (!Number.isFinite(expN) || !Number.isFinite(actN)) {
            if (String(exp).trim() !== String(act).trim()) {
                diffs.push({ key, expected: exp, actual: act });
            }
            continue;
        }
        const tol = MONETARY_FIELDS.has(key)
            ? MONEY_TOL
            : PERCENT_FIELDS.has(key)
                ? PCT_TOL
                : 0;
        if (Math.abs(expN - actN) > tol) {
            diffs.push({ key, expected: expN, actual: actN });
        }
    }
    return diffs;
}

async function main() {
    const args = process.argv.slice(2);
    const strict = args.includes('--strict');
    const positional = args.filter((a) => !a.startsWith('--'));
    const zipPath = positional[0] ? path.resolve(positional[0]) : defaultZipPath();
    console.log(`Validating rollups against ${zipPath}`);

    const expectedRows = loadExpected(zipPath);
    const expectedByCft = new Map(expectedRows.map((r) => [r.cft_number, r]));
    const actualRows = await computeRollups();
    const actualByCft = new Map(actualRows.map((r) => [r.cft_number, r]));

    let mismatchCount = 0;
    let missing = 0;
    const skippedDateMetrics = [];
    for (const cft of expectedByCft.keys()) {
        const exp = expectedByCft.get(cft);
        const act = actualByCft.get(cft);
        if (!act) {
            console.log(`  ✗ ${cft} — missing in DB`);
            missing++;
            continue;
        }
        const diffs = compareRow(exp, act, { strict });
        if (diffs.length === 0) {
            console.log(`  ✓ ${cft.padEnd(15)} OK`);
        } else {
            mismatchCount++;
            console.log(`  ✗ ${cft.padEnd(15)} ${diffs.length} diff(s)`);
            for (const d of diffs) {
                console.log(`      ${d.key}: expected=${d.expected} actual=${d.actual}`);
            }
        }
    }

    for (const cft of actualByCft.keys()) {
        if (!expectedByCft.has(cft)) {
            console.log(`  · ${cft} present in DB but not in expected rollup`);
        }
    }

    if (!strict) {
        skippedDateMetrics.push(
            'completed_last_30_days',
            'completed_last_60_days',
            'completed_last_90_days',
        );
        console.log(
            `\nNote: ${skippedDateMetrics.join(', ')} skipped (date-relative).`
              + '  Re-run with --strict on the CSV reference date to enforce.'
        );
    }

    const ok = mismatchCount === 0 && missing === 0;
    console.log(
        `\nResult: ${ok ? 'PASS' : 'FAIL'}  (mismatches=${mismatchCount}, missing=${missing})`
    );
    process.exit(ok ? 0 : 1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    main().catch((err) => {
        console.error('Validation failed:', err);
        process.exit(1);
    });
}

export { computeRollups, loadExpected, compareRow };
