/*
 * Phase 7 — Migrate SERVICE_MEASURE_DATA_TABLE rows into field_fixes.
 *
 * Mapping (per the user's migration plan):
 *   SM_REF_NO            → field_fixes.cft_number  (canonical migrated CFT key)
 *   QM_DOC_NO            → field_fixes.ff_qm_code_number
 *   CAMPAIGN_NAME        → field_fixes.name
 *   SM_TYPE              → field_fixes.campaign_type (1/2/24 → Service/Recall/Fix Before Registration)
 *   VERTICLE             → field_fixes.vehicle_scope_category
 *   AGGREGATE            → field_fixes.aggregate_id        (via ReferenceMaps)
 *   SUB_AGGREGATE        → field_fixes.sub_aggregate_id    (via ReferenceMaps)
 *   APPLICABLE_MODEL     → field_fixes.severity (Severe → High, Normal → Medium)
 *   SM_RELEASE_DATE      → field_fixes.qm_release_date
 *   EST_TARGET_DATE      → field_fixes.target_end_date
 *   LABOUR_HRS           → field_fixes.labor_hours
 *   PARTS_APPLICABLE     → field_fixes.parts_not_applicable (1 → false, 0/null → true)
 *   PQR_NO               → field_fixes.pqr_trp_number
 *   REMARKS              → field_fixes.remarks
 *   PENDING_STATUS/...   → field_fixes.status (mapped via statusMapper)
 *   CREATED_TS           → field_fixes.created_at (raw text preserved in metadata)
 *
 * Owner: every field fix gets `created_by = updated_by = demoAdminUserId`.
 *
 * Unmappable columns (SM_FOR, DASHBOARD_STATUS, CATEGORY_ID, etc.) and
 * the raw row are preserved in `legacy_field_fix_metadata`.
 *
 * Idempotency: on second run we recognise the row by
 * `legacy_migration_xref(source_table='SERVICE_MEASURE', source_pk=SERVICE_ID)`
 * and UPDATE the existing field_fix instead of inserting a new one.
 *
 * field_fixes.wsc_code is intentionally NULL here — phase 10 derives
 * the primary WSC after VINs are loaded so the UNIQUE column gets the
 * correct most-common value.
 */

import pool from '../../../../config/database.js';
import { streamCsv, countCsvRows } from '../oracleCsv.js';
import { parseOracleDate, parseOracleTimestamp } from '../oracleDate.js';
import {
  mapCampaignType,
  mapFieldFixStatus,
  mapSeverity,
  mapVehicleScope,
} from '../transforms/statusMapper.js';

function nullableNumber(value) {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function nullableString(value) {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  return s ? s : null;
}

// Trim values to the actual FFP 2.0 column widths. The Oracle dump
// occasionally has free-text "campaign names" of 400+ characters and
// QM doc numbers padded with notes — keep the salvageable prefix and
// stash the full original text in legacy_field_fix_metadata.legacy_raw.
function clip(value, max) {
  if (value === undefined || value === null) return null;
  const s = String(value);
  return s.length > max ? s.slice(0, max) : s;
}

function partsNotApplicable(partsApplicableRaw) {
  // FFP 1.0 PARTS_APPLICABLE: 1 = parts applicable, 0 = not applicable.
  // FFP 2.0 parts_not_applicable defaults to FALSE.
  if (partsApplicableRaw === '0') return true;
  return false;
}

export default async function phase07_field_fixes(ctx) {
  const { csvFiles, refs, state, demoAdminUserId, fieldFixByLegacyId, smRefByLegacyId, validationFlags } = ctx;
  const filePath = csvFiles.SERVICE_MEASURE;
  if (!filePath) throw new Error('SERVICE_MEASURE_DATA_TABLE.csv is required');

  const total = await countCsvRows(filePath);
  await state.setPhaseTotal(total);

  const client = await pool.connect();
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let archived = 0;
  let lowConfidence = 0;
  const ambiguous = [];

  try {
    await client.query('BEGIN');

    for await (const { row, rowIndex } of streamCsv(filePath)) {
      const serviceId = nullableString(row.SERVICE_ID);
      if (!serviceId) {
        skipped += 1;
        await state.bumpPhaseProgress(1);
        continue;
      }

      const smRefNoRaw = nullableString(row.SM_REF_NO) || `LEGACY_${serviceId}`;
      const smRefNo = clip(smRefNoRaw, 50);
      const qmDocNo = clip(nullableString(row.QM_DOC_NO), 50);
      const name = clip(nullableString(row.CAMPAIGN_NAME) || `Migrated Field Fix ${smRefNo}`, 250);
      const campaignType = mapCampaignType(row.SM_TYPE);
      if (!campaignType) {
        // Field fix has no usable campaign type — skip but log.
        await state.recordError({
          source_table: 'SERVICE_MEASURE',
          source_pk: serviceId,
          row_index: rowIndex,
          error_code: 'invalid_campaign_type',
          error_data: { SM_TYPE: row.SM_TYPE, SM_REF_NO: smRefNo },
        });
        skipped += 1;
        await state.bumpPhaseProgress(1);
        continue;
      }

      const severity = mapSeverity(row.APPLICABLE_MODEL);
      const vehicleScope = mapVehicleScope(row.VERTICLE);
      const aggregateId = refs.aggregateByLegacyId.get(nullableString(row.AGGREGATE)) || null;
      const subAggregateId =
        refs.subAggregateByLegacyId.get(nullableString(row.SUB_AGGREGATE)) || null;

      const archivedFlag =
        row.FIELD_FIX_ARCHIVED === '1' || row.FIELD_FIX_ARCHIVED === 1;
      const statusResult = mapFieldFixStatus({
        pendingStatus: row.PENDING_STATUS,
        archivedFlag,
        smStatus: row.STATUS,
      });
      if (archivedFlag) archived += 1;
      if (statusResult.flag) {
        lowConfidence += 1;
        if (statusResult.flag === 'ambiguous_pending_status' && ambiguous.length < 25) {
          ambiguous.push({ service_id: serviceId, sm_ref_no: smRefNo, pending_status: row.PENDING_STATUS });
        }
        validationFlags[statusResult.flag] =
          (validationFlags[statusResult.flag] || 0) + 1;
      }

      const qmReleaseDate = parseOracleDate(row.SM_RELEASE_DATE);
      const targetEndDate = parseOracleDate(row.EST_TARGET_DATE);
      const labourHrs = nullableNumber(row.LABOUR_HRS);
      const pqrNo = clip(nullableString(row.PQR_NO), 50);
      const remarks = nullableString(row.REMARKS);
      const createdAt = parseOracleTimestamp(row.CREATED_TS);
      const partsNotApp = partsNotApplicable(row.PARTS_APPLICABLE);
      const vinsAffected = nullableNumber(row.VINS_AFFECTED);

      // Was this SERVICE_ID already migrated?
      const xref = await client.query(
        `SELECT target_pk FROM legacy_migration_xref
          WHERE source_table = 'SERVICE_MEASURE' AND source_pk = $1 AND target_table = 'field_fixes'`,
        [serviceId]
      );

      let fieldFixId;
      if (xref.rowCount > 0) {
        fieldFixId = xref.rows[0].target_pk;
        await client.query(
          `UPDATE field_fixes SET
              name              = $2,
              campaign_type     = $3,
              severity          = $4,
              vehicle_scope_category = $5,
              aggregate_id      = $6,
              sub_aggregate_id  = $7,
              status            = $8,
              qm_release_date   = $9,
              target_end_date   = $10,
              labor_hours       = $11,
              pqr_trp_number    = $12,
              remarks           = $13,
              parts_not_applicable = $14,
              total_vins        = COALESCE($15, field_fixes.total_vins),
              ff_qm_code_number = $16,
              cft_number        = $17,
              updated_by        = $18,
              updated_at        = NOW()
           WHERE id = $1`,
          [
            fieldFixId,
            name,
            campaignType,
            severity,
            vehicleScope,
            aggregateId,
            subAggregateId,
            statusResult.status,
            qmReleaseDate,
            targetEndDate,
            labourHrs,
            pqrNo,
            remarks,
            partsNotApp,
            vinsAffected,
            qmDocNo,
            smRefNo,
            demoAdminUserId,
          ]
        );
        updated += 1;
      } else {
        const ins = await client.query(
          `INSERT INTO field_fixes
             (name, campaign_type, severity, status, vehicle_scope_category,
              aggregate_id, sub_aggregate_id, qm_release_date, target_end_date,
              labor_hours, pqr_trp_number, remarks, parts_not_applicable,
              total_vins, ff_qm_code_number, cft_number, version,
              created_by, updated_by, cs_approver_signed_off, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 'Migrated',
                   $17, $17, true, COALESCE($18, NOW()), NOW())
           RETURNING id`,
          [
            name,
            campaignType,
            severity,
            statusResult.status,
            vehicleScope,
            aggregateId,
            subAggregateId,
            qmReleaseDate,
            targetEndDate,
            labourHrs,
            pqrNo,
            remarks,
            partsNotApp,
            vinsAffected,
            qmDocNo,
            smRefNo,
            demoAdminUserId,
            createdAt,
          ]
        );
        fieldFixId = ins.rows[0].id;
        inserted += 1;
      }

      // Cache for downstream phases.
      fieldFixByLegacyId.set(serviceId, {
        id: fieldFixId,
        smRefNo,
        campaignType,
        status: statusResult.status,
      });
      smRefByLegacyId.set(serviceId, smRefNo);

      // legacy_migration_xref UPSERT.
      await client.query(
        `INSERT INTO legacy_migration_xref
           (source_table, source_pk, target_table, target_pk, legacy_business_key, extra)
         VALUES ('SERVICE_MEASURE', $1, 'field_fixes', $2, $3, $4::jsonb)
         ON CONFLICT (source_table, source_pk, target_table) DO UPDATE
           SET target_pk = EXCLUDED.target_pk,
               legacy_business_key = EXCLUDED.legacy_business_key,
               extra = EXCLUDED.extra,
               updated_at = NOW()`,
        [
          serviceId,
          fieldFixId,
          smRefNo,
          JSON.stringify({
            status_confidence: statusResult.confidence,
            status_flag: statusResult.flag,
          }),
        ]
      );

      // legacy_field_fix_metadata UPSERT.
      await client.query(
        `INSERT INTO legacy_field_fix_metadata
           (field_fix_id, legacy_service_id, legacy_unique_id, legacy_sm_ref_no,
            legacy_qm_doc_no, legacy_status, legacy_pending_status,
            legacy_dashboard_status, legacy_sm_status, legacy_sm_for,
            legacy_category_id, legacy_parent_sm_id, legacy_child_sm_status,
            legacy_group_id, legacy_archived_flag, legacy_archived_date,
            legacy_first_claim_date, legacy_completion_pct, legacy_raw)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
                 $15, $16, $17, $18, $19::jsonb)
         ON CONFLICT (field_fix_id) DO UPDATE
           SET legacy_service_id = EXCLUDED.legacy_service_id,
               legacy_unique_id = EXCLUDED.legacy_unique_id,
               legacy_sm_ref_no = EXCLUDED.legacy_sm_ref_no,
               legacy_qm_doc_no = EXCLUDED.legacy_qm_doc_no,
               legacy_status = EXCLUDED.legacy_status,
               legacy_pending_status = EXCLUDED.legacy_pending_status,
               legacy_dashboard_status = EXCLUDED.legacy_dashboard_status,
               legacy_sm_status = EXCLUDED.legacy_sm_status,
               legacy_sm_for = EXCLUDED.legacy_sm_for,
               legacy_category_id = EXCLUDED.legacy_category_id,
               legacy_parent_sm_id = EXCLUDED.legacy_parent_sm_id,
               legacy_child_sm_status = EXCLUDED.legacy_child_sm_status,
               legacy_group_id = EXCLUDED.legacy_group_id,
               legacy_archived_flag = EXCLUDED.legacy_archived_flag,
               legacy_archived_date = EXCLUDED.legacy_archived_date,
               legacy_first_claim_date = EXCLUDED.legacy_first_claim_date,
               legacy_completion_pct = EXCLUDED.legacy_completion_pct,
               legacy_raw = EXCLUDED.legacy_raw,
               updated_at = NOW()`,
        [
          fieldFixId,
          serviceId,
          nullableString(row.UNIQUE_ID),
          smRefNo,
          qmDocNo,
          nullableString(row.STATUS),
          nullableString(row.PENDING_STATUS),
          nullableString(row.DASHBOARD_STATUS),
          nullableString(row.SM_STATUS),
          nullableString(row.SM_FOR),
          nullableString(row.CATEGORY_ID),
          nullableString(row.PARENT_SM_ID),
          nullableString(row.CHILD_SM_STATUS),
          nullableString(row.GROUP_ID),
          archivedFlag,
          parseOracleTimestamp(row.FIELD_FIX_ARCHIVED_DATE),
          parseOracleDate(row.FIRST_CLAIM_DATE),
          nullableNumber(row.VIN_COMPLETION_PERCENTAGE),
          JSON.stringify(row),
        ]
      );

      await state.bumpPhaseProgress(1);

      // Periodic intermediate commit so a 670-row stream does not all
      // happen in one giant transaction (we keep transactions small to
      // reduce the lock surface).
      if ((inserted + updated) % 100 === 0) {
        await client.query('COMMIT');
        await client.query('BEGIN');
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  await state.setPhaseSummary({
    inserted,
    updated,
    skipped,
    archived,
    low_confidence_status: lowConfidence,
    ambiguous_pending_status_samples: ambiguous,
  });
}
