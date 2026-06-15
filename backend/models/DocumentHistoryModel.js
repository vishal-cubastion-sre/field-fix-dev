import pool, { query } from '../config/database.js';

/**
 * DocumentHistoryModel — insert-only audit trail for every generated /
 * regenerated / replaced / uploaded / deleted field-fix document.
 *
 * Migration: 094_document_history.sql
 */
export class DocumentHistoryModel {
  /**
   * @param {{
   *   document_id?: string|null,
   *   field_fix_id: string,
   *   document_type: string,
   *   action: 'generated'|'regenerated'|'uploaded'|'replaced'|'superseded'|'deleted'|'viewed'|'downloaded',
   *   actor_user_id?: number|null,
   *   actor_role?: string|null,
   *   scope_region_id?: string|null,
   *   scope_wsc_bucket_id?: string|null,
   *   template_master_id?: string|null,
   *   version?: number|null,
   *   remarks?: string|null,
   *   metadata?: Record<string, unknown>,
   * }} data
   * @param {*} [client] - optional pg client (transaction)
   */
  static async insert(data, client = null) {
    const db = client || pool;
    const result = await db.query(
      `
      INSERT INTO document_history (
        document_id, field_fix_id, document_type, action,
        actor_user_id, actor_role,
        scope_region_id, scope_wsc_bucket_id, template_master_id,
        version, remarks, metadata
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      RETURNING *
      `,
      [
        data.document_id ?? null,
        data.field_fix_id,
        data.document_type,
        data.action,
        data.actor_user_id ?? null,
        data.actor_role ?? null,
        data.scope_region_id ?? null,
        data.scope_wsc_bucket_id ?? null,
        data.template_master_id ?? null,
        data.version ?? null,
        data.remarks ?? null,
        JSON.stringify(data.metadata ?? {}),
      ],
    );
    return result.rows[0];
  }

  static async listForDocument(documentId, { limit = 100 } = {}) {
    const result = await query(
      `
      SELECT h.*, u.name AS actor_name, u.email AS actor_email
      FROM document_history h
      LEFT JOIN users u ON u.id = h.actor_user_id
      WHERE h.document_id = $1
      ORDER BY h.created_at DESC
      LIMIT $2
      `,
      [documentId, limit],
    );
    return result.rows;
  }

  static async listForFieldFix(fieldFixId, { limit = 200 } = {}) {
    const result = await query(
      `
      SELECT h.*, u.name AS actor_name, u.email AS actor_email
      FROM document_history h
      LEFT JOIN users u ON u.id = h.actor_user_id
      WHERE h.field_fix_id = $1
      ORDER BY h.created_at DESC
      LIMIT $2
      `,
      [fieldFixId, limit],
    );
    return result.rows;
  }
}
