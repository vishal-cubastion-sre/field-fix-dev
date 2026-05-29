/*
 * Phase 9 — Migrate SM_PARTS_DATA_TABLE → field_fix_parts +
 * master_cft_data.parts_json.
 *
 * Each part row is keyed by SERVICE_ID. We:
 *   1) Insert/update one `field_fix_parts` row per non-deleted part.
 *   2) Aggregate the parts back into the parent `master_cft_data.parts_json`
 *      so the parts dashboard can resolve kit/part structure without a
 *      cross-table join.
 *
 * MARK_AS_DELETE='1' rows are skipped.
 *
 * Mapping:
 *   PART_NO       → field_fix_parts.part_number
 *   PART_DES      → field_fix_parts.description
 *   QTY           → field_fix_parts.quantity_per_vin
 *   PO_TYPE       → field_fix_parts.order_type (1 → Billable, 2 → FOC)
 *   SOURCE_SUPPLY → field_fix_parts.source_of_supply (1/2/3/4 mapping)
 *
 * Idempotency: keyed on `(field_fix_id, part_number)`; we delete-then-
 * insert per field fix so re-runs are deterministic. The narrow scope
 * (only this fix's rows) means we never touch unrelated parts.
 */

import pool from '../../../../config/database.js';
import { streamCsv, countCsvRows } from '../oracleCsv.js';
import { mapPartOrderType, mapSourceOfSupply } from '../transforms/statusMapper.js';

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

export default async function phase09_field_fix_parts(ctx) {
  const { csvFiles, fieldFixByLegacyId, state } = ctx;
  const filePath = csvFiles.SM_PARTS;
  if (!filePath) {
    await state.setPhaseTotal(0);
    await state.setPhaseSummary({ skipped: 'SM_PARTS_DATA_TABLE.csv not present' });
    return;
  }

  const total = await countCsvRows(filePath);
  await state.setPhaseTotal(total);

  // First pass — group parts rows by SERVICE_ID so we can do one
  // "delete-then-insert" per parent field fix and accumulate the
  // parts_json payload deterministically.
  const byService = new Map();
  let deleted = 0;
  for await (const { row, rowIndex } of streamCsv(filePath)) {
    if (row.MARK_AS_DELETE === '1') {
      deleted += 1;
      await state.bumpPhaseProgress(1);
      continue;
    }
    const serviceId = nullableString(row.SERVICE_ID);
    const partNo = nullableString(row.PART_NO);
    if (!serviceId || !partNo) {
      await state.bumpPhaseProgress(1);
      continue;
    }
    if (!byService.has(serviceId)) byService.set(serviceId, []);
    byService.get(serviceId).push({ row, rowIndex });
    await state.bumpPhaseProgress(1);
  }

  const client = await pool.connect();
  let insertedParts = 0;
  let groupsTouched = 0;
  let unmatchedGroups = 0;

  try {
    for (const [serviceId, partRows] of byService) {
      const ff = fieldFixByLegacyId.get(serviceId);
      if (!ff) {
        unmatchedGroups += 1;
        continue;
      }

      await client.query('BEGIN');
      // Delete existing migrated parts for this FF so re-runs are clean.
      // (We use the legacy xref to know what we previously inserted.)
      await client.query(
        `DELETE FROM field_fix_parts
           WHERE id IN (
             SELECT target_pk::uuid FROM legacy_migration_xref
              WHERE source_table = 'SM_PARTS'
                AND target_table = 'field_fix_parts'
                AND legacy_business_key = $1
           )`,
        [serviceId]
      );

      for (const { row } of partRows) {
        const partNo = nullableString(row.PART_NO);
        const description = nullableString(row.PART_DES);
        const qty = nullableNumber(row.QTY);
        const orderType = mapPartOrderType(row.PO_TYPE);
        const sourceOfSupply = mapSourceOfSupply(row.SOURCE_SUPPLY);

        const ins = await client.query(
          `INSERT INTO field_fix_parts
             (field_fix_id, part_number, description, quantity_per_vin,
              order_type, is_alternative, source_of_supply, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
           RETURNING id`,
          [
            ff.id,
            partNo,
            description,
            qty ?? 1,
            orderType,
            row.ALTERNATE_PART === '1',
            sourceOfSupply,
          ]
        );
        const newId = ins.rows[0].id;
        insertedParts += 1;

        await client.query(
          `INSERT INTO legacy_migration_xref
             (source_table, source_pk, target_table, target_pk, legacy_business_key)
           VALUES ('SM_PARTS', $1, 'field_fix_parts', $2, $3)
           ON CONFLICT (source_table, source_pk, target_table) DO UPDATE
             SET target_pk = EXCLUDED.target_pk, updated_at = NOW()`,
          [nullableString(row.PARTS_ID) || `${ff.id}:${partNo}`, newId, serviceId]
        );

      }

      // Code Generation is not migrated from FFP 1.0 (see phase 8); we
      // no longer write parts_json back into master_cft_data because
      // there is no stub row to update. The authoritative parts list
      // for the migrated field fix lives in field_fix_parts, which is
      // what the field-fix detail page reads.
      await client.query('COMMIT');
      groupsTouched += 1;
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  await state.setPhaseSummary({
    parts_groups_touched: groupsTouched,
    parts_inserted: insertedParts,
    parts_marked_deleted: deleted,
    parts_groups_unmatched_field_fix: unmatchedGroups,
  });
}
