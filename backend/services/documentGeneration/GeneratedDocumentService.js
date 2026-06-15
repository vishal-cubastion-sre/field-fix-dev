/**
 * GeneratedDocumentService — single place that turns a freshly-rendered
 * generated artifact (Buffer) into a durable record:
 *
 *   1. Marks the previous `active` row for the same scope as `superseded`
 *      and links the new row's id via `superseded_by`.
 *   2. Uploads to Azure Blob storage (when configured) under a versioned path:
 *        field-fixes/{ffId}/generated/{scope}/{wscBucketCode|regionCode|qm}/{document_type}/v{n}.{ext}
 *      Falls back to local persistence via persistGeneratedFieldFixDocument
 *      when blob is not configured.
 *   3. Inserts a `field_fix_documents` row with version/template/wsc_bucket.
 *   4. Writes a `document_history` row (action='generated' / 'regenerated').
 *
 * Returns the new field_fix_documents row.
 *
 * Concurrency: relies on the unique partial index
 * uq_field_fix_documents_active_scope to prevent two concurrent generators from
 * inserting two `active` rows for the same scope. The race loser will see a
 * unique-violation and should retry.
 */

import pool from '../../config/database.js';
import { FieldFixDocumentModel } from '../../models/FieldFixDocumentModel.js';
import { DocumentHistoryModel } from '../../models/DocumentHistoryModel.js';
import {
  isAzureBlobConfigured,
  getFieldFixContainerName,
  uploadBlobBuffer,
  sanitizeBlobFileName,
} from '../AzureBlobStorageService.js';
import {
  persistGeneratedFieldFixDocument,
  deriveActorRoleSegment,
} from './persistGeneratedFieldFixDocument.js';

function extForType(documentType) {
  if (documentType === 'cover_letter') return '.docx';
  if (documentType === 'work_order' || documentType === 'vin_list') return '.xlsx';
  return '.bin';
}

function scopeSegment({ scope, regionCode, wscBucketCode, documentType }) {
  if (scope === 'CS') return `cs/${sanitizeBlobFileName(regionCode || 'region')}`;
  if (documentType === 'cover_letter' && !wscBucketCode) return 'qm/global';
  return `qm/${sanitizeBlobFileName(wscBucketCode || 'all')}`;
}

/**
 * Persist a freshly-rendered document.
 *
 * @param {{
 *   fieldFixId: string,
 *   documentType: 'cover_letter'|'work_order'|'vin_list',
 *   scope: 'QM'|'CS',
 *   regionId?: string|null,
 *   regionCode?: string|null,
 *   wscBucketId?: string|null,
 *   wscBucketCode?: string|null,
 *   buffer: Buffer,
 *   mimeType: string,
 *   downloadBaseName?: string,
 *   templateMasterId?: string|null,
 *   actorUserId?: number|null,
 *   actorUser?: object|null,
 *   remarks?: string|null
 * }} args
 * @returns {Promise<{ document: object, isRegeneration: boolean }>}
 */
export async function persistGeneratedDocument(args) {
  const {
    fieldFixId,
    documentType,
    scope,
    regionId,
    regionCode,
    wscBucketId,
    wscBucketCode,
    buffer,
    mimeType,
    downloadBaseName,
    templateMasterId,
    actorUserId,
    actorUser,
    remarks,
  } = args;

  if (!fieldFixId) throw new Error('persistGeneratedDocument: fieldFixId required');
  if (!documentType) throw new Error('persistGeneratedDocument: documentType required');
  if (!buffer || !Buffer.isBuffer(buffer)) {
    throw new Error('persistGeneratedDocument: buffer required');
  }

  const client = await pool.connect();
  let isRegeneration = false;
  let previousDocId = null;
  let nextVersion = 1;

  try {
    await client.query('BEGIN');

    // Find the current active row for this exact scope (region+wsc bucket).
    const activeRes = await client.query(
      `
      SELECT id, version
      FROM field_fix_documents
      WHERE field_fix_id = $1
        AND document_type = $2
        AND status = 'active'
        AND COALESCE(region_id::text, '') = $3
        AND COALESCE(wsc_bucket_id::text, '') = $4
      LIMIT 1
      FOR UPDATE
      `,
      [
        fieldFixId,
        documentType,
        regionId ? String(regionId) : '',
        wscBucketId ? String(wscBucketId) : '',
      ],
    );

    if (activeRes.rows.length > 0) {
      isRegeneration = true;
      previousDocId = activeRes.rows[0].id;
      nextVersion = (Number(activeRes.rows[0].version) || 1) + 1;
      // Mark previous as superseded; superseded_by filled after we insert the new row.
      await client.query(
        `UPDATE field_fix_documents SET status = 'superseded' WHERE id = $1`,
        [previousDocId],
      );
    }

    // Build blob/local destination
    const ext = extForType(documentType);
    const baseSafe = sanitizeBlobFileName(
      String(downloadBaseName || documentType).replace(/\.[a-z0-9]+$/i, ''),
    ).slice(0, 80) || documentType;

    const fileName = `${baseSafe}_v${nextVersion}${ext}`;
    let blobPath = null;
    let localRelative = null;

    if (isAzureBlobConfigured()) {
      const container = getFieldFixContainerName();
      blobPath =
        `field-fixes/${fieldFixId}/generated/` +
        `${scopeSegment({ scope, regionCode, wscBucketCode, documentType })}/${documentType}/${fileName}`;
      await uploadBlobBuffer(container, blobPath, buffer, mimeType);
    } else {
      const persisted = await persistGeneratedFieldFixDocument({
        fieldFixId,
        docType: documentType,
        buffer,
        contentType: mimeType,
        downloadBaseName: fileName,
        user: actorUser,
        regionId,
      });
      localRelative = persisted.localRelativeFromBackend;
    }

    const filePath = blobPath || localRelative;

    // Insert new active row
    const insertRes = await client.query(
      `
      INSERT INTO field_fix_documents (
        field_fix_id, region_id, wsc_bucket_id, template_master_id,
        document_type, file_name, file_path, file_size, mime_type,
        is_auto_generated, created_by, version, status
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'active')
      RETURNING *
      `,
      [
        fieldFixId,
        regionId || null,
        wscBucketId || null,
        templateMasterId || null,
        documentType,
        fileName,
        filePath,
        buffer.length,
        mimeType,
        true,
        actorUserId || null,
        nextVersion,
      ],
    );
    const document = insertRes.rows[0];

    if (previousDocId) {
      await client.query(
        `UPDATE field_fix_documents SET superseded_by = $1 WHERE id = $2`,
        [document.id, previousDocId],
      );
      // History row for the supersede event
      await DocumentHistoryModel.insert(
        {
          document_id: previousDocId,
          field_fix_id: fieldFixId,
          document_type: documentType,
          action: 'superseded',
          actor_user_id: actorUserId ?? null,
          actor_role: actorUser ? deriveActorRoleSegment(actorUser) : null,
          scope_region_id: regionId || null,
          scope_wsc_bucket_id: wscBucketId || null,
          template_master_id: templateMasterId || null,
          version: nextVersion - 1,
          remarks: 'Replaced by regeneration',
          metadata: { superseded_by: document.id },
        },
        client,
      );
    }

    await DocumentHistoryModel.insert(
      {
        document_id: document.id,
        field_fix_id: fieldFixId,
        document_type: documentType,
        action: isRegeneration ? 'regenerated' : 'generated',
        actor_user_id: actorUserId ?? null,
        actor_role: actorUser ? deriveActorRoleSegment(actorUser) : null,
        scope_region_id: regionId || null,
        scope_wsc_bucket_id: wscBucketId || null,
        template_master_id: templateMasterId || null,
        version: nextVersion,
        remarks: remarks ?? null,
        metadata: {
          file_name: fileName,
          file_path: filePath,
          file_size: buffer.length,
          scope,
        },
      },
      client,
    );

    await client.query('COMMIT');
    return { document, isRegeneration };
  } catch (e) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore
    }
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Return the currently active generated document for the given scope, or null.
 */
export async function findActiveDocument({
  fieldFixId,
  documentType,
  regionId,
  wscBucketId,
}) {
  const result = await pool.query(
    `
    SELECT *
    FROM field_fix_documents
    WHERE field_fix_id = $1
      AND document_type = $2
      AND status = 'active'
      AND COALESCE(region_id::text, '') = $3
      AND COALESCE(wsc_bucket_id::text, '') = $4
    LIMIT 1
    `,
    [
      fieldFixId,
      documentType,
      regionId ? String(regionId) : '',
      wscBucketId ? String(wscBucketId) : '',
    ],
  );
  return result.rows[0] || null;
}

/**
 * Soft delete an active generated document. Status -> 'deleted'.
 */
export async function softDeleteGenerated(documentId, actorUserId = null) {
  const result = await pool.query(
    `UPDATE field_fix_documents SET status = 'deleted' WHERE id = $1 AND status = 'active' RETURNING *`,
    [documentId],
  );
  const doc = result.rows[0];
  if (!doc) return null;
  await DocumentHistoryModel.insert({
    document_id: documentId,
    field_fix_id: doc.field_fix_id,
    document_type: doc.document_type,
    action: 'deleted',
    actor_user_id: actorUserId,
    scope_region_id: doc.region_id || null,
    scope_wsc_bucket_id: doc.wsc_bucket_id || null,
    template_master_id: doc.template_master_id || null,
    version: doc.version,
  });
  return doc;
}

export default {
  persistGeneratedDocument,
  findActiveDocument,
  softDeleteGenerated,
  FieldFixDocumentModel,
};
