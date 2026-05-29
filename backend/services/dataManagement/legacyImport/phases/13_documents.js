/*
 * Phase 13 — Migrate SM_ATTACHMENTS_DATA_TABLE → field_fix_documents
 * (metadata only).
 *
 * Per the migration decision we do NOT migrate the binary files —
 * `file_path` stores the original URL/relative path verbatim so an
 * operator can later retrieve files from the legacy storage tier.
 *
 * Attachment type mapping (from the plan):
 *   1 → qm_document
 *   2 → region_document
 *   3 → region_document
 *   4 → region_document
 *   5 → other
 *
 * Skip rows whose MARK_AS_DELETE is set.
 *
 * `created_by` falls back to `demoAdminUserId` (the FK is to users(id)
 * and we do not migrate legacy users).
 */

import pool from '../../../../config/database.js';
import { streamCsv, countCsvRows } from '../oracleCsv.js';
import { parseOracleTimestamp } from '../oracleDate.js';
import { mapDocumentType } from '../transforms/statusMapper.js';

function s(v) {
  if (v === undefined || v === null) return null;
  const t = String(v).trim();
  return t ? t : null;
}

export default async function phase13_documents(ctx) {
  const { csvFiles, fieldFixByLegacyId, demoAdminUserId, state } = ctx;
  const filePath = csvFiles.SM_ATTACHMENTS;
  if (!filePath) {
    await state.setPhaseTotal(0);
    await state.setPhaseSummary({ skipped: 'SM_ATTACHMENTS_DATA_TABLE.csv not present' });
    return;
  }

  const total = await countCsvRows(filePath);
  await state.setPhaseTotal(total);

  const client = await pool.connect();
  let inserted = 0;
  let deleted = 0;
  let unmapped = 0;
  let missingPath = 0;
  try {
    await client.query('BEGIN');
    let counter = 0;
    for await (const { row, rowIndex } of streamCsv(filePath)) {
      if (row.MARK_AS_DELETE === '1') {
        deleted += 1;
        await state.bumpPhaseProgress(1);
        continue;
      }
      const serviceId = s(row.SERVICE_ID);
      const attachId = s(row.ATTACH_ID);
      const ff = serviceId ? fieldFixByLegacyId.get(serviceId) : null;
      if (!ff || !attachId) {
        unmapped += 1;
        await state.bumpPhaseProgress(1);
        continue;
      }

      const fileName = s(row.ATTACH_NAME) || `legacy_attachment_${attachId}`;
      const filePathValue = s(row.ATTACH_URL) || `legacy://unknown/${attachId}`;
      if (!s(row.ATTACH_URL)) missingPath += 1;
      const documentType = mapDocumentType(row.ATTACH_TYPE);
      const createdAt = parseOracleTimestamp(row.CREATED_TS);

      // Skip if already migrated.
      const xref = await client.query(
        `SELECT target_pk FROM legacy_migration_xref
           WHERE source_table = 'SM_ATTACHMENTS' AND source_pk = $1
             AND target_table = 'field_fix_documents'`,
        [attachId]
      );
      if (xref.rowCount > 0) {
        await state.bumpPhaseProgress(1);
        continue;
      }

      const ins = await client.query(
        `INSERT INTO field_fix_documents
           (field_fix_id, document_type, file_name, file_path,
            file_size, mime_type, is_auto_generated, created_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, false, $7, COALESCE($8, NOW()))
         RETURNING id`,
        [
          ff.id,
          documentType,
          fileName.slice(0, 250),
          filePathValue.slice(0, 490),
          null,
          null,
          demoAdminUserId,
          createdAt,
        ]
      );

      await client.query(
        `INSERT INTO legacy_migration_xref
           (source_table, source_pk, target_table, target_pk, legacy_business_key)
         VALUES ('SM_ATTACHMENTS', $1, 'field_fix_documents', $2, $3)
         ON CONFLICT (source_table, source_pk, target_table) DO UPDATE
           SET target_pk = EXCLUDED.target_pk, updated_at = NOW()`,
        [attachId, ins.rows[0].id, serviceId]
      );

      inserted += 1;
      counter += 1;
      await state.bumpPhaseProgress(1);
      if (counter % 500 === 0) {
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
    skipped_deleted: deleted,
    skipped_unmapped: unmapped,
    placeholder_file_path: missingPath,
  });
}
