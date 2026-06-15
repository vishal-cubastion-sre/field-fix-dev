import pool, { query } from '../config/database.js';

/**
 * FieldFixSignatureModel — per-field-fix signature applications.
 * Migration: 093_field_fix_signatures.sql
 *
 * Unique on (field_fix_id, slot) — only one signature per slot per FF.
 * On a return/re-release the row should be deleted by the approval reset logic
 * (so the new approver re-signs).
 */
export class FieldFixSignatureModel {
  static async listByFieldFix(fieldFixId) {
    const result = await query(
      `
      SELECT ffs.*, u.name AS signed_by_name, u.email AS signed_by_email
      FROM field_fix_signatures ffs
      LEFT JOIN users u ON u.id = ffs.signed_by_user_id
      WHERE ffs.field_fix_id = $1
      ORDER BY ffs.signed_at ASC
      `,
      [fieldFixId],
    );
    return result.rows;
  }

  static async findBySlot(fieldFixId, slot) {
    const result = await query(
      `SELECT * FROM field_fix_signatures WHERE field_fix_id = $1 AND slot = $2 LIMIT 1`,
      [fieldFixId, slot],
    );
    return result.rows[0] || null;
  }

  /**
   * Upsert a signature for a slot. If a row already exists it's replaced
   * (single signature per slot — re-approval after a return clears slots).
   */
  static async upsert(data, client = null) {
    const db = client || pool;
    const result = await db.query(
      `
      INSERT INTO field_fix_signatures (
        field_fix_id, slot, signed_by_user_id, source,
        file_path, file_name, mime_type, signature_hash, signed_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8, NOW())
      ON CONFLICT (field_fix_id, slot)
      DO UPDATE SET
        signed_by_user_id = EXCLUDED.signed_by_user_id,
        source = EXCLUDED.source,
        file_path = EXCLUDED.file_path,
        file_name = EXCLUDED.file_name,
        mime_type = EXCLUDED.mime_type,
        signature_hash = EXCLUDED.signature_hash,
        signed_at = NOW()
      RETURNING *
      `,
      [
        data.field_fix_id,
        data.slot,
        data.signed_by_user_id,
        data.source,
        data.file_path,
        data.file_name,
        data.mime_type || 'image/png',
        data.signature_hash || null,
      ],
    );
    return result.rows[0];
  }

  /** Clear all signature slots — used when QM chain is reset (return). */
  static async clearAllForFieldFix(fieldFixId, client = null) {
    const db = client || pool;
    await db.query(`DELETE FROM field_fix_signatures WHERE field_fix_id = $1`, [fieldFixId]);
  }

  static async deleteSlot(fieldFixId, slot, client = null) {
    const db = client || pool;
    await db.query(
      `DELETE FROM field_fix_signatures WHERE field_fix_id = $1 AND slot = $2`,
      [fieldFixId, slot],
    );
  }
}
