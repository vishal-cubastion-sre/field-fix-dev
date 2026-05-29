/*
 * Phase 11 — Derive field_fix_region_releases rows from
 * SM_VIN_DETAILS_DATA_TABLE + the legacy region-center → FFP 2.0
 * region-code mapping built in phase 3.
 *
 * FFP 1.0 has one VIN_DETAILS row per (SERVICE_ID, REGIONCENTER,
 * COUNTRY). FFP 2.0 has one region_releases row per (field_fix_id,
 * region_id). We therefore deduplicate by (field_fix_id, region_id)
 * and OR-aggregate the release-state timestamps so a region with at
 * least one "Completed" row records released_to_rc_at = best-known
 * release date, etc.
 *
 * region_releases has no `status` column — releases are entirely
 * timestamp-driven (documents_generated_at / released_to_rc_at /
 * released_to_cs_approver_at / cs_approver_approved_at).
 */

import pool from '../../../../config/database.js';
import { readSmallCsv } from '../oracleCsv.js';
import { parseOracleTimestamp } from '../oracleDate.js';

function s(v) {
  if (v === undefined || v === null) return null;
  const t = String(v).trim();
  return t ? t : null;
}

export default async function phase11_region_releases(ctx) {
  const { csvFiles, fieldFixByLegacyId, refs, state } = ctx;
  const filePath = csvFiles.SM_VIN_DETAILS;
  if (!filePath) {
    await state.setPhaseTotal(0);
    await state.setPhaseSummary({ skipped: 'SM_VIN_DETAILS_DATA_TABLE.csv not present' });
    return;
  }

  const rows = await readSmallCsv(filePath);
  await state.setPhaseTotal(rows.length);

  // Aggregate per (field_fix_id, region_code).
  const agg = new Map();
  let unmappedRC = 0;
  let unmappedFF = 0;

  for (const row of rows) {
    const serviceId = s(row.SERVICE_ID);
    const rcLegacyId = s(row.REGIONCENTER);
    const ff = serviceId ? fieldFixByLegacyId.get(serviceId) : null;
    if (!ff) {
      unmappedFF += 1;
      await state.bumpPhaseProgress(1);
      continue;
    }
    const ffp2RegionCode = refs.regionCenterToFFP2.get(rcLegacyId);
    if (!ffp2RegionCode) {
      unmappedRC += 1;
      await state.bumpPhaseProgress(1);
      continue;
    }
    const region = ctx.regionByCode.get(ffp2RegionCode.toUpperCase());
    if (!region) {
      unmappedRC += 1;
      await state.bumpPhaseProgress(1);
      continue;
    }
    const key = `${ff.id}::${region.id}`;
    const existing = agg.get(key) || {
      field_fix_id: ff.id,
      region_id: region.id,
      released_to_rc_at: null,
      released_to_cs_approver_at: null,
      cs_approver_approved_at: null,
      documents_generated_at: null,
      any_completed: false,
    };

    const created = parseOracleTimestamp(row.CREATED_AT);
    const changed = parseOracleTimestamp(row.CHANGED_AT);
    const newest = changed || created;
    if (newest) {
      if (!existing.documents_generated_at || newest < existing.documents_generated_at) {
        existing.documents_generated_at = newest;
      }
    }
    if (row.PENDING_STATUS === 'Completed') {
      existing.any_completed = true;
      if (newest && (!existing.released_to_rc_at || newest > existing.released_to_rc_at)) {
        existing.released_to_rc_at = newest;
      }
    }
    if (row.PENDING_STATUS === 'GD - Pending' || row.PENDING_STATUS === 'Completed') {
      if (newest && (!existing.cs_approver_approved_at || newest > existing.cs_approver_approved_at)) {
        existing.cs_approver_approved_at = newest;
      }
    }
    agg.set(key, existing);
    await state.bumpPhaseProgress(1);
  }

  const client = await pool.connect();
  let inserted = 0;
  let updated = 0;
  try {
    await client.query('BEGIN');
    for (const item of agg.values()) {
      const res = await client.query(
        `INSERT INTO field_fix_region_releases
           (field_fix_id, region_id, documents_generated_at,
            released_to_rc_at, released_to_cs_approver_at, cs_approver_approved_at,
            created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
         ON CONFLICT (field_fix_id, region_id) DO UPDATE
           SET documents_generated_at = COALESCE(field_fix_region_releases.documents_generated_at, EXCLUDED.documents_generated_at),
               released_to_rc_at = COALESCE(field_fix_region_releases.released_to_rc_at, EXCLUDED.released_to_rc_at),
               released_to_cs_approver_at = COALESCE(field_fix_region_releases.released_to_cs_approver_at, EXCLUDED.released_to_cs_approver_at),
               cs_approver_approved_at = COALESCE(field_fix_region_releases.cs_approver_approved_at, EXCLUDED.cs_approver_approved_at),
               updated_at = NOW()
         RETURNING (xmax = 0) AS inserted`,
        [
          item.field_fix_id,
          item.region_id,
          item.documents_generated_at,
          item.released_to_rc_at,
          item.released_to_cs_approver_at,
          item.cs_approver_approved_at,
        ]
      );
      if (res.rows[0].inserted) inserted += 1;
      else updated += 1;
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  await state.setPhaseSummary({
    detail_rows_consumed: rows.length,
    region_releases_inserted: inserted,
    region_releases_updated: updated,
    unmapped_region_center_rows: unmappedRC,
    unmapped_service_id_rows: unmappedFF,
  });
}
