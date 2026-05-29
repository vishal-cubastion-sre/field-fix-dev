/*
 * Phase 12 — Migrate SM_APPROVED_DATA_TABLE → field_fix_approval_history.
 *
 * Each old row becomes one approval-history row. The `action` column
 * is CHECK-constrained to `approved | returned | released` so:
 *   STATUS = '1' → approved
 *   STATUS = '2' → returned
 *   STATUS = '3' → released
 *
 * `acted_by` is VARCHAR(255) display text. We use the user-display map
 * built in phase 3 (UM_USERS) so the FFP 2.0 UI shows a real name
 * rather than the literal "demo_admin" for every historical action.
 *
 * `step` mirrors the historical workflow stage (1 = FA Staff, 2 = PST
 * L4, 3 = QM L4, 4 = QM L3) and is best-effort derived from
 * REF_FROM_TYPE / REF_TYPE_ID. When unknown we use 99.
 *
 * Idempotency: keyed by `legacy_migration_xref(SM_APPROVED, APRVD_ID)`.
 */

import pool from '../../../../config/database.js';
import { streamCsv, countCsvRows } from '../oracleCsv.js';
import { parseOracleTimestamp } from '../oracleDate.js';
import { mapApprovalAction } from '../transforms/statusMapper.js';

function s(v) {
  if (v === undefined || v === null) return null;
  const t = String(v).trim();
  return t ? t : null;
}

function deriveStep(row) {
  const refType = (s(row.REF_FROM_TYPE) || '').toUpperCase();
  if (refType.includes('FA')) return 1;
  if (refType.includes('PST')) return 2;
  if (refType.includes('QM')) return 3;
  if (refType.includes('VP')) return 4;
  if (refType.includes('CSHQ')) return 5;
  if (refType.includes('RC')) return 6;
  if (refType.includes('GD')) return 7;
  return 99;
}

function deriveRole(row) {
  const refType = (s(row.REF_FROM_TYPE) || '').toUpperCase();
  if (refType.includes('FA')) return 'FA_STAFF';
  if (refType.includes('PST')) return 'PST_L4';
  if (refType.includes('QM')) return 'QM_L4';
  if (refType.includes('VP')) return 'QM_L3';
  if (refType.includes('CSHQ')) return 'CS_HQ';
  if (refType.includes('RC')) return 'RC';
  if (refType.includes('GD')) return 'GD';
  return 'LEGACY';
}

export default async function phase12_approval_history(ctx) {
  const { csvFiles, fieldFixByLegacyId, refs, state } = ctx;
  const filePath = csvFiles.SM_APPROVED;
  if (!filePath) {
    await state.setPhaseTotal(0);
    await state.setPhaseSummary({ skipped: 'SM_APPROVED_DATA_TABLE.csv not present' });
    return;
  }

  const total = await countCsvRows(filePath);
  await state.setPhaseTotal(total);

  const client = await pool.connect();
  let inserted = 0;
  let unmapped = 0;
  let unmappedAction = 0;
  try {
    await client.query('BEGIN');
    let counter = 0;
    for await (const { row, rowIndex } of streamCsv(filePath)) {
      const serviceId = s(row.SERVICE_ID);
      const aprvdId = s(row.APRVD_ID);
      const ff = serviceId ? fieldFixByLegacyId.get(serviceId) : null;
      if (!ff || !aprvdId) {
        unmapped += 1;
        await state.bumpPhaseProgress(1);
        continue;
      }
      const action = mapApprovalAction(row.STATUS);
      if (!action) {
        unmappedAction += 1;
        await state.bumpPhaseProgress(1);
        continue;
      }

      // Skip if already migrated.
      const xref = await client.query(
        `SELECT target_pk FROM legacy_migration_xref
           WHERE source_table = 'SM_APPROVED' AND source_pk = $1
             AND target_table = 'field_fix_approval_history'`,
        [aprvdId]
      );
      if (xref.rowCount > 0) {
        await state.bumpPhaseProgress(1);
        continue;
      }

      const createdBy = s(row.CREATED_BY);
      const actedByDisplay = refs.getUserDisplay(createdBy) || `Legacy user ${createdBy || 'unknown'}`;
      const actedAt = parseOracleTimestamp(row.CHANGED_AT) || parseOracleTimestamp(row.CREATED_AT);

      const ins = await client.query(
        `INSERT INTO field_fix_approval_history
           (field_fix_id, step, role, action, remarks, acted_by, acted_at)
         VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, NOW()))
         RETURNING id`,
        [
          ff.id,
          deriveStep(row),
          deriveRole(row),
          action,
          s(row.REMARKS),
          String(actedByDisplay).slice(0, 250),
          actedAt,
        ]
      );

      await client.query(
        `INSERT INTO legacy_migration_xref
           (source_table, source_pk, target_table, target_pk, legacy_business_key)
         VALUES ('SM_APPROVED', $1, 'field_fix_approval_history', $2, $3)
         ON CONFLICT (source_table, source_pk, target_table) DO UPDATE
           SET target_pk = EXCLUDED.target_pk, updated_at = NOW()`,
        [aprvdId, ins.rows[0].id, serviceId]
      );

      inserted += 1;
      counter += 1;
      await state.bumpPhaseProgress(1);
      if (counter % 250 === 0) {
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
    skipped_unmapped: unmapped,
    skipped_unmapped_action: unmappedAction,
  });
}
