/*
 * Phase 14 — Migrate SM_FALCON_DATA_DATA_TABLE → falcon_claim_sync_legacy.
 *
 * STREAMING phase. The source CSV is 494 MB. We process in
 * 1 000-row batches, each within a single transaction, and never
 * buffer the file content.
 *
 * Mapping (verbatim into the legacy stage table):
 *   DIST_CODE        → dist_code
 *   DIST_NAME        → dist_name
 *   VIN              → vin
 *   CHASSIS_NUMBER   → chassis_number
 *   FF_CODE          → ff_code
 *   CLAIM_NUMBER     → claim_number
 *   CLAIM_STATUS     → claim_status
 *   CREATED_DATE     → created_date
 *   EXCELL_ID        → excell_id
 *   FILE_NAME        → file_name
 *   FILE_ID          → file_id
 *   MARK_AS_DELETE   → mark_as_delete
 *
 * For each row we also attempt to resolve `matched_field_fix_id` /
 * `matched_field_fix_vin_id` using the (VIN → field_fix_vin) lookup
 * from phase 10. When matched and CLAIM_STATUS indicates completion
 * we update `field_fix_vins.status = 'completed'` and bump
 * legacy_vin_metadata.legacy_claim_number / legacy_claim_status.
 *
 * The natural UNIQUE on `(vin, ff_code, claim_number)` makes the
 * INSERT idempotent.
 */

import pool from '../../../../config/database.js';
import { streamCsvBatches, countCsvRows } from '../oracleCsv.js';
import { parseOracleDate } from '../oracleDate.js';

const BATCH_SIZE = 500;
const COMPLETED_CLAIM_STATUSES = new Set([
  'C',
  'COMPLETED',
  'COMPLETE',
  'SUCCESS',
  'CLAIMED',
  'CONSUMED',
  'CONS',
  'APPROVED',
  'PAID',
]);

function s(v) {
  if (v === undefined || v === null) return null;
  const t = String(v).trim();
  return t ? t : null;
}

export default async function phase14_falcon(ctx) {
  const { csvFiles, runId, state } = ctx;
  const filePath = csvFiles.SM_FALCON_DATA;
  if (!filePath) {
    await state.setPhaseTotal(0);
    await state.setPhaseSummary({ skipped: 'SM_FALCON_DATA_DATA_TABLE.csv not present' });
    return;
  }

  const total = await countCsvRows(filePath);
  await state.setPhaseTotal(total);

  let inserted = 0;
  let matched = 0;
  let unmatched = 0;
  let statusBumps = 0;

  // We perform a per-VIN lookup against field_fix_vins so the matching
  // succeeds regardless of whether the Falcon row's FF_CODE corresponds
  // to a SM_REF_NO (it usually doesn't — Falcon stores raw C-codes).
  // Cache hits as we go so the 494 MB stream stays I/O bound.
  const vinToFfvin = new Map(); // vin -> { id, field_fix_id }

  for await (const batch of streamCsvBatches(filePath, BATCH_SIZE)) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Resolve any VINs we haven't seen yet in this stream by hitting
      // the DB in a single ANY(...) query per batch.
      const vinsToResolve = [];
      for (const { row } of batch) {
        const vin = s(row.VIN);
        if (vin && !vinToFfvin.has(vin)) vinsToResolve.push(vin);
      }
      if (vinsToResolve.length) {
        const uniqVins = [...new Set(vinsToResolve)];
        const res = await client.query(
          `SELECT id, vin, field_fix_id FROM field_fix_vins WHERE vin = ANY($1::text[])`,
          [uniqVins]
        );
        for (const r of res.rows) {
          // If a VIN belongs to multiple field fixes, keep the first
          // we see — phase 14 is not the right place to attribute a
          // Falcon claim across overlapping field fixes.
          if (!vinToFfvin.has(r.vin)) {
            vinToFfvin.set(r.vin, { id: r.id, field_fix_id: r.field_fix_id });
          }
        }
        // Cache "no match" too so we don't re-query.
        for (const v of uniqVins) {
          if (!vinToFfvin.has(v)) vinToFfvin.set(v, null);
        }
      }

      for (const { row, rowIndex } of batch) {
        const vin = s(row.VIN);
        const ffCode = s(row.FF_CODE);
        const claimNumber = s(row.CLAIM_NUMBER);
        const claimStatus = s(row.CLAIM_STATUS);
        // The natural unique requires all 3 non-null.
        if (!vin || !ffCode || !claimNumber) {
          continue;
        }

        const match = vinToFfvin.get(vin);

        const ins = await client.query(
          `INSERT INTO falcon_claim_sync_legacy
             (legacy_falcon_id, dist_code, dist_name, vin, chassis_number, ff_code,
              claim_number, claim_status, created_date, excell_id, file_name, file_id,
              mark_as_delete, matched_field_fix_id, matched_field_fix_vin_id, raw_data,
              migrated_run_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16::jsonb, $17)
           ON CONFLICT (vin, ff_code, claim_number) DO UPDATE
             SET claim_status = EXCLUDED.claim_status,
                 dist_code = EXCLUDED.dist_code,
                 dist_name = EXCLUDED.dist_name,
                 chassis_number = EXCLUDED.chassis_number,
                 matched_field_fix_id = COALESCE(falcon_claim_sync_legacy.matched_field_fix_id, EXCLUDED.matched_field_fix_id),
                 matched_field_fix_vin_id = COALESCE(falcon_claim_sync_legacy.matched_field_fix_vin_id, EXCLUDED.matched_field_fix_vin_id),
                 raw_data = EXCLUDED.raw_data,
                 migrated_run_id = EXCLUDED.migrated_run_id
           RETURNING (xmax = 0) AS inserted`,
          [
            s(row.FALCON_ID || row.ID),
            s(row.DIST_CODE),
            s(row.DIST_NAME),
            vin,
            s(row.CHASSIS_NUMBER),
            ffCode,
            claimNumber,
            claimStatus,
            parseOracleDate(row.CREATED_DATE),
            s(row.EXCELL_ID),
            s(row.FILE_NAME),
            s(row.FILE_ID),
            s(row.MARK_AS_DELETE),
            match?.field_fix_id || null,
            match?.id || null,
            JSON.stringify(row),
            runId,
          ]
        );
        if (ins.rows[0].inserted) inserted += 1;

        if (match) {
          matched += 1;
          if (
            claimStatus &&
            COMPLETED_CLAIM_STATUSES.has(claimStatus.toUpperCase())
          ) {
            const upd = await client.query(
              `UPDATE field_fix_vins
                  SET status = CASE WHEN status = 'completed' THEN status ELSE 'completed' END,
                      completion_date = COALESCE(completion_date, $2::timestamptz),
                      updated_at = NOW()
                WHERE id = $1 AND status <> 'completed'`,
              [match.id, parseOracleDate(row.CREATED_DATE)]
            );
            statusBumps += upd.rowCount || 0;
          }
          await client.query(
            `UPDATE legacy_vin_metadata
                SET legacy_claim_number = COALESCE(legacy_vin_metadata.legacy_claim_number, $2),
                    legacy_claim_status = COALESCE(legacy_vin_metadata.legacy_claim_status, $3),
                    updated_at = NOW()
              WHERE field_fix_vin_id = $1`,
            [match.id, claimNumber, claimStatus]
          );
        } else {
          unmatched += 1;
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

  // After Falcon ingest, recompute completed_vins per field_fix so the
  // dashboard reflects the bumped statuses.
  await pool.query(
    `UPDATE field_fixes ff
        SET completed_vins = sub.cnt
       FROM (
         SELECT field_fix_id, COUNT(*) AS cnt
           FROM field_fix_vins WHERE status = 'completed' GROUP BY field_fix_id
       ) sub
      WHERE ff.id = sub.field_fix_id`
  );

  await state.setPhaseSummary({
    inserted_new: inserted,
    rows_matched_to_field_fix_vin: matched,
    rows_unmatched: unmatched,
    field_fix_vin_status_bumps_to_completed: statusBumps,
    source_rows: total,
  });
}
