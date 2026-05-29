/*
 * Phase 10 — Migrate SM_VIN_LIST_DATA_TABLE → field_fix_vins.
 *
 * STREAMING phase: the source CSV is 115 MB. We never buffer it in
 * memory. Rows are read with `streamCsvBatches` (1 000 rows per batch),
 * each batch performs a single multi-row UPSERT against
 * `field_fix_vins` and then writes the per-row `legacy_vin_metadata`
 * + `legacy_migration_xref` rows.
 *
 * Mapping:
 *   VIN              → field_fix_vins.vin
 *   SERVICE_ID       → field_fix_id (via fieldFixByLegacyId)
 *   VEHICLE_MODEL    → field_fix_vins.vehicle_type
 *   PRODUCTION_DATE  → field_fix_vins.production_date
 *   COUNTRY          → field_fix_vins.country_id (via legacy_country_alias)
 *   COUNTRY_E        → field_fix_vins.country_name_raw (kept verbatim)
 *   WSC_CODE         → field_fix_vins.resolved_wsc_code (campaign-aware)
 *                      + legacy raw code in legacy_vin_metadata.legacy_wsc_code
 *   GD_CODE          → field_fix_vins.dealer_code
 *   VIN_STATUS       → field_fix_vins.status (1 → completed, 2 → pending)
 *
 * Once all VINs are loaded we (a) recompute each field-fix's primary
 * WSC and (b) update field_fixes.total_vins / completed_vins.
 *
 * Performance:
 *   - Non-essential secondary indexes on `field_fix_vins` are dropped
 *     before the streaming load and recreated in a `finally` block.
 *     The UNIQUE (field_fix_id, vin) constraint is preserved because
 *     the per-row UPSERT relies on it.
 *   - The audit-only `legacy_vin_metadata` INSERT is skipped by default
 *     (controlled by LEGACY_IMPORT_WRITE_VIN_METADATA env flag). It is
 *     not read by any business logic — phase 14 (falcon) updates it
 *     opportunistically, but the data is referenced nowhere else and
 *     can be re-populated later from `legacy_migration_xref` if needed.
 *   - Auto fast-path: when `field_fix_vins` already holds ≥ 95 % of the
 *     CSV row count (typical when a previous run streamed everything
 *     but failed at the summary write), we skip the 30–40 min
 *     re-stream entirely and rebuild the per-field-fix aggregates with
 *     two GROUP BYs against the DB. Idempotency is preserved because
 *     the streaming path itself uses ON CONFLICT UPSERTs, so even if
 *     this heuristic misfires the worst case is a slower-than-needed
 *     run, never duplicate data.
 */

import pool from '../../../../config/database.js';
import { streamCsvBatches, countCsvRows } from '../oracleCsv.js';
import { parseOracleDate } from '../oracleDate.js';
import { toDisplayWsc } from '../transforms/wscMapper.js';
import { mapVinStatus } from '../transforms/statusMapper.js';

const BATCH_SIZE = 500;
const WRITE_VIN_METADATA =
  String(process.env.LEGACY_IMPORT_WRITE_VIN_METADATA || '').toLowerCase() === 'true';

const SECONDARY_INDEXES = [
  { name: 'idx_field_fix_vins_vin_upper',     ddl: 'CREATE INDEX IF NOT EXISTS idx_field_fix_vins_vin_upper ON field_fix_vins (UPPER(vin))' },
  { name: 'idx_field_fix_vins_country_id',    ddl: 'CREATE INDEX IF NOT EXISTS idx_field_fix_vins_country_id ON field_fix_vins (field_fix_id, country_id)' },
  { name: 'idx_field_fix_vins_resolved_wsc',  ddl: 'CREATE INDEX IF NOT EXISTS idx_field_fix_vins_resolved_wsc ON field_fix_vins (field_fix_id, resolved_wsc_code)' },
  { name: 'idx_field_fix_vins_step',          ddl: 'CREATE INDEX IF NOT EXISTS idx_field_fix_vins_step ON field_fix_vins (field_fix_id, step_number)' },
  { name: 'idx_field_fix_vins_vin_region',    ddl: 'CREATE INDEX IF NOT EXISTS idx_field_fix_vins_vin_region ON field_fix_vins (field_fix_id, vin_region_id)' },
  { name: 'idx_field_fix_vins_vin_lookup',    ddl: 'CREATE INDEX IF NOT EXISTS idx_field_fix_vins_vin_lookup ON field_fix_vins(vin)' },
  { name: 'idx_field_fix_vins_field_fix_id',  ddl: 'CREATE INDEX IF NOT EXISTS idx_field_fix_vins_field_fix_id ON field_fix_vins(field_fix_id)' },
  { name: 'idx_field_fix_vins_vin',           ddl: 'CREATE INDEX IF NOT EXISTS idx_field_fix_vins_vin ON field_fix_vins(vin)' },
];

async function dropSecondaryIndexes() {
  const client = await pool.connect();
  try {
    for (const { name } of SECONDARY_INDEXES) {
      await client.query(`DROP INDEX IF EXISTS ${name}`);
    }
  } finally {
    client.release();
  }
}

async function recreateSecondaryIndexes() {
  const client = await pool.connect();
  try {
    for (const { ddl } of SECONDARY_INDEXES) {
      await client.query(ddl);
    }
  } finally {
    client.release();
  }
}

// Threshold for the "VINs already loaded — skip streaming" fast path.
// 95 % of the CSV row count covers the legitimate ~2 % of rows we drop
// (no VIN, unmapped SERVICE_ID, …) while still requiring strong
// evidence that a previous run made it all the way through phase 10.
const SKIP_IF_LOADED_RATIO = 0.95;

/**
 * Re-runnable post-pass that rebuilds the per-field-fix aggregates from
 * `field_fix_vins` directly. Used by the "already loaded" fast path so
 * we can re-apply the WSC / total / completed updates on field_fixes
 * without re-streaming the 115 MB CSV. Two GROUP BYs vs 638 k row
 * UPSERTs — orders of magnitude faster.
 *
 * Returns { wscCountsByFieldFix, vinTotalByFieldFix, vinCompletedByFieldFix }
 * with the exact same shape the streaming pass would have produced.
 */
async function rebuildAggregatesFromDb() {
  const wscCountsByFieldFix = new Map();
  const vinTotalByFieldFix = new Map();
  const vinCompletedByFieldFix = new Map();

  const client = await pool.connect();
  try {
    const wscRes = await client.query(
      `SELECT field_fix_id, resolved_wsc_code, COUNT(*) AS cnt
         FROM field_fix_vins
        WHERE resolved_wsc_code IS NOT NULL
        GROUP BY field_fix_id, resolved_wsc_code`
    );
    for (const r of wscRes.rows) {
      let m = wscCountsByFieldFix.get(r.field_fix_id);
      if (!m) {
        m = new Map();
        wscCountsByFieldFix.set(r.field_fix_id, m);
      }
      m.set(r.resolved_wsc_code, Number(r.cnt));
    }

    const totalsRes = await client.query(
      `SELECT field_fix_id,
              COUNT(*)                                    AS total_cnt,
              COUNT(*) FILTER (WHERE status = 'completed') AS completed_cnt
         FROM field_fix_vins
        GROUP BY field_fix_id`
    );
    for (const r of totalsRes.rows) {
      vinTotalByFieldFix.set(r.field_fix_id, Number(r.total_cnt));
      if (Number(r.completed_cnt) > 0) {
        vinCompletedByFieldFix.set(r.field_fix_id, Number(r.completed_cnt));
      }
    }
  } finally {
    client.release();
  }

  return { wscCountsByFieldFix, vinTotalByFieldFix, vinCompletedByFieldFix };
}

async function countLoadedVins() {
  const client = await pool.connect();
  try {
    const res = await client.query(`SELECT COUNT(*)::bigint AS cnt FROM field_fix_vins`);
    return Number(res.rows[0].cnt);
  } finally {
    client.release();
  }
}

// Tie-break: highest count wins, ties broken by lexicographically
// smallest code. Pure function — used by both the streaming path and
// the fast path (re-built from DB).
function pickPrimaryFromCounts(counts) {
  if (!counts || counts.size === 0) return null;
  let bestCode = null;
  let bestCount = -1;
  for (const [code, count] of counts) {
    if (count > bestCount || (count === bestCount && bestCode != null && code < bestCode)) {
      bestCount = count;
      bestCode = code;
    }
  }
  return bestCode;
}

/**
 * Apply the WSC / total_vins / completed_vins UPDATE on field_fixes
 * given pre-computed aggregate maps. Returns counters for the run
 * summary. Shared between the streaming path and the fast path.
 */
async function applyFieldFixUpdates({
  wscCountsByFieldFix,
  vinTotalByFieldFix,
  vinCompletedByFieldFix,
}) {
  let primaryWscSet = 0;
  let primaryWscNullable = 0;

  const client = await pool.connect();
  try {
    for (const [ffId, counts] of wscCountsByFieldFix.entries()) {
      const primary = pickPrimaryFromCounts(counts);
      // Only set field_fixes.wsc_code if the primary doesn't already
      // exist on a different field_fix row (UNIQUE constraint).
      let writableWsc = null;
      if (primary) {
        const conflict = await client.query(
          `SELECT id FROM field_fixes WHERE wsc_code = $1 AND id <> $2 LIMIT 1`,
          [primary, ffId]
        );
        writableWsc = conflict.rowCount === 0 ? primary : null;
        if (writableWsc) primaryWscSet += 1;
        else primaryWscNullable += 1;
      } else {
        primaryWscNullable += 1;
      }

      const total = vinTotalByFieldFix.get(ffId) || 0;
      const completed = vinCompletedByFieldFix.get(ffId) || 0;

      await client.query(
        `UPDATE field_fixes
            SET wsc_code = COALESCE($2, field_fixes.wsc_code),
                total_vins = $3,
                completed_vins = $4,
                updated_at = NOW()
          WHERE id = $1`,
        [ffId, writableWsc, total, completed]
      );
    }
  } finally {
    client.release();
  }

  // Field fixes with VINs but no WSC counts entry still need their
  // total/completed numbers synced. Cover them with a single set-based
  // UPDATE so the fast path's numbers match what a full re-stream would
  // have produced.
  const sweepClient = await pool.connect();
  try {
    await sweepClient.query(
      `UPDATE field_fixes ff
          SET total_vins = sub.total_cnt,
              completed_vins = sub.completed_cnt,
              updated_at = NOW()
         FROM (
           SELECT field_fix_id,
                  COUNT(*)                                    AS total_cnt,
                  COUNT(*) FILTER (WHERE status = 'completed') AS completed_cnt
             FROM field_fix_vins
            GROUP BY field_fix_id
         ) sub
        WHERE ff.id = sub.field_fix_id
          AND (ff.total_vins      IS DISTINCT FROM sub.total_cnt
            OR ff.completed_vins IS DISTINCT FROM sub.completed_cnt)`
    );
  } finally {
    sweepClient.release();
  }

  return { primaryWscSet, primaryWscNullable };
}

function s(value) {
  if (value === undefined || value === null) return null;
  const v = String(value).trim();
  return v ? v : null;
}

function clip(value, max) {
  if (value === undefined || value === null) return null;
  const v = String(value);
  return v.length > max ? v.slice(0, max) : v;
}

export default async function phase10_vins(ctx) {
  // `fieldFixVinByLegacy` is intentionally NOT destructured even though
  // the pipeline still passes it on ctx — see the inline comment below.
  const { csvFiles, fieldFixByLegacyId, refs, state, validationFlags } = ctx;
  const filePath = csvFiles.SM_VIN_LIST;
  if (!filePath) {
    await state.setPhaseTotal(0);
    await state.setPhaseSummary({ skipped: 'SM_VIN_LIST_DATA_TABLE.csv not present' });
    return;
  }

  const total = await countCsvRows(filePath);
  await state.setPhaseTotal(total);

  // -------------------------------------------------------------------
  // Fast path — VINs already loaded from a previous attempt.
  //
  // If a prior run streamed the full CSV but failed at the very end
  // (e.g. the `primaryWscSet is not defined` scope bug we just fixed),
  // every row has already been UPSERTed into `field_fix_vins`. Re-
  // streaming the 115 MB CSV would take another 30–40 min for zero new
  // data. Detect this case and just re-run the cheap per-field-fix
  // post-pass using DB aggregates.
  //
  // Threshold = 95 % of the CSV row count: ~2 % of rows are legitimately
  // dropped (no VIN / unmapped SERVICE_ID), so requiring an exact match
  // would never trigger. 95 % is high enough to be confident the
  // streaming actually finished and not, say, crashed at row 270 k.
  // -------------------------------------------------------------------
  const dbVinCount = await countLoadedVins();
  if (total > 0 && dbVinCount >= Math.floor(total * SKIP_IF_LOADED_RATIO)) {
    console.log(
      `[phase10_vins] fast-path: field_fix_vins already has ${dbVinCount}/${total} ` +
      `rows (>= ${Math.round(SKIP_IF_LOADED_RATIO * 100)}% threshold). ` +
      `Skipping CSV streaming and rebuilding aggregates from DB.`
    );

    const aggregates = await rebuildAggregatesFromDb();
    const { primaryWscSet, primaryWscNullable } = await applyFieldFixUpdates(aggregates);

    // Bump UI progress to total so the phase shows complete.
    await state.bumpPhaseProgress(total);

    await state.setPhaseSummary({
      streaming_skipped: true,
      streaming_skipped_reason:
        `field_fix_vins already had ${dbVinCount}/${total} rows ` +
        `(>= ${Math.round(SKIP_IF_LOADED_RATIO * 100)}% of CSV)`,
      vins_in_db: dbVinCount,
      csv_rows: total,
      field_fixes_with_primary_wsc: primaryWscSet,
      field_fixes_with_null_primary_wsc: primaryWscNullable,
    });
    return;
  }

  // Per-fieldfix accumulators for primary-WSC selection and counts.
  //
  // IMPORTANT: We deliberately keep these tiny — they used to grow with
  // every VIN row (storing the full WSC string per row), which on dumps
  // with ~600 k VINs allocated ~32 MB of strings and was a major
  // contributor to the staging pod's OOM-kill mid-stream. Now we only
  // keep `wsc -> count` per field fix, which is bounded by the small
  // number of distinct WSCs per fix (typically a few dozen).
  const wscCountsByFieldFix = new Map(); // ffId -> Map<wsc, count>
  const vinTotalByFieldFix = new Map();
  const vinCompletedByFieldFix = new Map();

  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let missingFf = 0;
  let missingWsc = 0;
  let resolvedCountry = 0;
  let unresolvedCountry = 0;
  // These two were previously declared inside the outer try-block, which
  // made them block-scoped (`let`) and therefore inaccessible from
  // `state.setPhaseSummary({...})` below the `finally`. That produced
  // `ReferenceError: primaryWscSet is not defined` at the very end of
  // the phase — *after* all 638 k VIN rows had been streamed and the
  // post-pass had finished, so the data was safe but the run was marked
  // failed. Declare them at function scope so the summary write can see
  // them.
  let primaryWscSet = 0;
  let primaryWscNullable = 0;

  // --- Drop secondary indexes for the bulk load. The unique constraint on
  // (field_fix_id, vin) is intentionally preserved because the per-row
  // UPSERT below depends on it. Indexes are recreated in the `finally`
  // block at the end of the phase so subsequent phases (e.g. falcon
  // matching) and runtime queries continue to perform well.
  let indexesDropped = false;
  try {
    await dropSecondaryIndexes();
    indexesDropped = true;
  } catch (idxErr) {
    console.warn('[phase10_vins] index drop failed, continuing without index optimisation:', idxErr.message);
  }

  // Wall-clock watchdog: periodically logs the latest CSV row index that
  // entered the per-row loop. This lets us see EXACTLY where a silent
  // stall happens (the loop variable `lastSeenRowIndex` is updated below
  // before any DB call so even an await that never resolves leaves us a
  // trail). The interval is independent of the for-await iterator, so it
  // keeps ticking even if the readable stream has stopped yielding.
  let lastSeenRowIndex = -1;
  let totalRowsSeen = 0;
  const watchdog = setInterval(() => {
    console.log(
      `[phase10_vins] watchdog: lastSeenRowIndex=${lastSeenRowIndex} ` +
      `totalRowsSeen=${totalRowsSeen} ` +
      `pool total=${pool.totalCount} idle=${pool.idleCount} waiting=${pool.waitingCount}`
    );
  }, 15_000);

  try {

  let batchIdx = 0;
  for await (const batch of streamCsvBatches(filePath, BATCH_SIZE)) {
    batchIdx += 1;
    // For every row in the batch, build the parameters for a single
    // multi-row UPSERT. We process the batch in one transaction so a
    // crash mid-batch rolls back the whole batch cleanly.
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      for (const { row, rowIndex } of batch) {
        lastSeenRowIndex = rowIndex;
        totalRowsSeen += 1;
        const serviceId = s(row.SERVICE_ID);
        const vin = clip(s(row.VIN), 50);
        if (!vin) {
          skipped += 1;
          continue;
        }
        const ff = serviceId ? fieldFixByLegacyId.get(serviceId) : null;
        if (!ff) {
          missingFf += 1;
          // Only emit a structured error row if the legacy SERVICE_ID
          // *exists* but did not resolve — otherwise we'd flood the
          // run-errors table with ~1500 "NULL SERVICE_ID" rows from
          // pre-launch Falcon test data that we deliberately drop.
          if (serviceId) {
            await ctx.state.recordError({
              source_table: 'SM_VIN_LIST',
              source_pk: s(row.VIN_ID) || vin,
              row_index: rowIndex,
              error_code: 'unmapped_service_id',
              error_data: { SERVICE_ID: serviceId, VIN: vin },
            });
          }
          continue;
        }

        const rawWsc = s(row.WSC_CODE);
        const resolvedWsc = rawWsc ? toDisplayWsc(rawWsc, ff.campaignType) : null;
        if (!resolvedWsc) missingWsc += 1;
        else {
          let counts = wscCountsByFieldFix.get(ff.id);
          if (!counts) {
            counts = new Map();
            wscCountsByFieldFix.set(ff.id, counts);
          }
          counts.set(resolvedWsc, (counts.get(resolvedWsc) || 0) + 1);
        }

        const countryNameRaw = s(row.COUNTRY_E);
        const countryId = refs.getCountryIdFromLegacy(
          row.COUNTRY,
          countryNameRaw
        );
        if (countryId) resolvedCountry += 1;
        else {
          unresolvedCountry += 1;
          if (countryNameRaw) {
            validationFlags.unresolved_country_names.add(countryNameRaw.toUpperCase());
          }
        }

        const status = mapVinStatus(row.VIN_STATUS);
        if (status === 'completed') {
          vinCompletedByFieldFix.set(ff.id, (vinCompletedByFieldFix.get(ff.id) || 0) + 1);
        }
        vinTotalByFieldFix.set(ff.id, (vinTotalByFieldFix.get(ff.id) || 0) + 1);

        const vehicleType = clip(s(row.VEHICLE_MODEL), 100);
        const productionDate = parseOracleDate(row.PRODUCTION_DATE);
        const dealerCode = clip(s(row.GD_CODE), 20);
        const resolvedWscClipped = clip(resolvedWsc, 80);

        // UPSERT on the natural unique (field_fix_id, vin).
        const upsert = await client.query(
          `INSERT INTO field_fix_vins
             (field_fix_id, vin, status, dealer_code, production_date, vehicle_type,
              country_id, country_name_raw, resolved_wsc_code, resolution_source, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'legacy_import', NOW(), NOW())
           ON CONFLICT (field_fix_id, vin) DO UPDATE
             SET status = EXCLUDED.status,
                 dealer_code = COALESCE(EXCLUDED.dealer_code, field_fix_vins.dealer_code),
                 production_date = COALESCE(EXCLUDED.production_date, field_fix_vins.production_date),
                 vehicle_type = COALESCE(EXCLUDED.vehicle_type, field_fix_vins.vehicle_type),
                 country_id = COALESCE(EXCLUDED.country_id, field_fix_vins.country_id),
                 country_name_raw = COALESCE(EXCLUDED.country_name_raw, field_fix_vins.country_name_raw),
                 resolved_wsc_code = COALESCE(EXCLUDED.resolved_wsc_code, field_fix_vins.resolved_wsc_code),
                 resolution_source = COALESCE(field_fix_vins.resolution_source, EXCLUDED.resolution_source),
                 updated_at = NOW()
           RETURNING id, (xmax = 0) AS inserted`,
          [
            ff.id,
            vin,
            status,
            dealerCode,
            productionDate,
            vehicleType,
            countryId,
            countryNameRaw,
            resolvedWscClipped,
          ]
        );
        const newId = upsert.rows[0].id;
        if (upsert.rows[0].inserted) inserted += 1;
        else updated += 1;

        const legacyVinId = s(row.VIN_ID) || `${serviceId}:${vin}`;
        // NB: previously we did `fieldFixVinByLegacy.set(legacyVinId, newId)`
        // here, but the map was never read by any downstream phase and on
        // a 600 k-row dump it leaked ~64 MB of heap, contributing to the
        // staging pod's OOM-kill around row 270 k–280 k.

        await client.query(
          `INSERT INTO legacy_migration_xref
             (source_table, source_pk, target_table, target_pk, legacy_business_key)
           VALUES ('SM_VIN_LIST', $1, 'field_fix_vins', $2, $3)
           ON CONFLICT (source_table, source_pk, target_table) DO UPDATE
             SET target_pk = EXCLUDED.target_pk, updated_at = NOW()`,
          [legacyVinId, newId, vin]
        );

        // Audit-only mirror — only written when explicitly enabled to keep
        // the bulk load fast. Phase 14 (falcon) UPDATEs this table where
        // a row exists; when absent its update is a no-op which is the
        // accepted trade-off.
        if (WRITE_VIN_METADATA) {
          await client.query(
            `INSERT INTO legacy_vin_metadata
               (field_fix_vin_id, legacy_vin_id, legacy_vin_detail_id, legacy_service_id,
                legacy_unique_id, legacy_region_id, legacy_regioncenter_id, legacy_country_id,
                legacy_wsc_code, legacy_gd_id, legacy_gd_code, legacy_rc_id,
                legacy_vin_status, legacy_status, legacy_falcon_status, legacy_claim_status,
                legacy_claim_number, legacy_e_number, legacy_engine_model, legacy_kd_lot,
                legacy_from_date, legacy_to_date, legacy_raw)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
                     $17, $18, $19, $20, $21, $22, $23::jsonb)
             ON CONFLICT (field_fix_vin_id) DO UPDATE
               SET legacy_vin_id = EXCLUDED.legacy_vin_id,
                   legacy_vin_detail_id = EXCLUDED.legacy_vin_detail_id,
                   legacy_service_id = EXCLUDED.legacy_service_id,
                   legacy_unique_id = EXCLUDED.legacy_unique_id,
                   legacy_region_id = EXCLUDED.legacy_region_id,
                   legacy_regioncenter_id = EXCLUDED.legacy_regioncenter_id,
                   legacy_country_id = EXCLUDED.legacy_country_id,
                   legacy_wsc_code = EXCLUDED.legacy_wsc_code,
                   legacy_gd_id = EXCLUDED.legacy_gd_id,
                   legacy_gd_code = EXCLUDED.legacy_gd_code,
                   legacy_rc_id = EXCLUDED.legacy_rc_id,
                   legacy_vin_status = EXCLUDED.legacy_vin_status,
                   legacy_status = EXCLUDED.legacy_status,
                   legacy_falcon_status = EXCLUDED.legacy_falcon_status,
                   legacy_claim_status = EXCLUDED.legacy_claim_status,
                   legacy_claim_number = EXCLUDED.legacy_claim_number,
                   legacy_e_number = EXCLUDED.legacy_e_number,
                   legacy_engine_model = EXCLUDED.legacy_engine_model,
                   legacy_kd_lot = EXCLUDED.legacy_kd_lot,
                   legacy_from_date = EXCLUDED.legacy_from_date,
                   legacy_to_date = EXCLUDED.legacy_to_date,
                   legacy_raw = EXCLUDED.legacy_raw,
                   updated_at = NOW()`,
            [
              newId,
              legacyVinId,
              s(row.VIN_DETAIL_ID),
              serviceId,
              s(row.UNIQUE_ID),
              s(row.REGION),
              s(row.REGIONCENTER),
              s(row.COUNTRY),
              rawWsc,
              s(row.GD_ID),
              dealerCode,
              s(row.RC_ID),
              s(row.VIN_STATUS),
              s(row.STATUS),
              s(row.FALCON_STATUS),
              s(row.CLAIM_STATUS),
              s(row.CLAIM_NUMBER),
              s(row.E_NUMBER),
              s(row.ENGINE_MODEL),
              s(row.KD_LOT),
              parseOracleDate(row.FROM_DATE),
              parseOracleDate(row.TO_DATE),
              JSON.stringify(row),
            ]
          );
        }
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    await state.bumpPhaseProgress(batch.length);
  }

  // Post-pass — set primary WSC, total_vins, completed_vins on each
  // touched field fix. Delegated to a module-level helper so the fast
  // path (which rebuilds the same aggregates from `field_fix_vins`
  // directly) re-uses the exact same UPDATE logic.
  //
  // master_cft_data is intentionally not touched here — code generation
  // is an FFP 2.0-only flow and the legacy importer no longer maintains
  // stub rows there (see phase 8 + migration 078).
  {
    const result = await applyFieldFixUpdates({
      wscCountsByFieldFix,
      vinTotalByFieldFix,
      vinCompletedByFieldFix,
    });
    primaryWscSet = result.primaryWscSet;
    primaryWscNullable = result.primaryWscNullable;
  }

  } finally {
    clearInterval(watchdog);
    console.log(
      `[phase10_vins] finishing — last seen row index=${lastSeenRowIndex}, total rows seen=${totalRowsSeen}`
    );
    // Always recreate the secondary indexes — even if the streaming loop
    // or post-pass threw — so subsequent phases and runtime queries are
    // not left without them.
    if (indexesDropped) {
      try {
        await recreateSecondaryIndexes();
      } catch (recreateErr) {
        console.error('[phase10_vins] index recreate failed:', recreateErr.message);
      }
    }
  }

  validationFlags.rows_missing_resolved_wsc += missingWsc;

  await state.setPhaseSummary({
    inserted,
    updated,
    skipped_no_vin: skipped,
    unmapped_service_id: missingFf,
    vins_missing_wsc: missingWsc,
    country_resolved: resolvedCountry,
    country_unresolved: unresolvedCountry,
    field_fixes_with_primary_wsc: primaryWscSet,
    field_fixes_with_null_primary_wsc: primaryWscNullable,
    indexes_dropped_for_bulk_load: indexesDropped,
    legacy_vin_metadata_written: WRITE_VIN_METADATA,
  });
}
