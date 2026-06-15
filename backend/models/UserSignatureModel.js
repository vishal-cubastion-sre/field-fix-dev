import pool, { query } from '../config/database.js';

/**
 * UserSignatureModel — reusable signature profile per user.
 * Migration: 092_user_signatures.sql
 *
 * Pattern: one active row per user (uq_user_signatures_active partial unique index).
 * Replacing a user's signature inserts a new active row and deactivates the
 * previous one (history preserved for audit).
 */
export class UserSignatureModel {
  static async getActiveForUser(userId) {
    const result = await query(
      `SELECT * FROM user_signatures WHERE user_id = $1 AND active = TRUE LIMIT 1`,
      [userId],
    );
    return result.rows[0] || null;
  }

  static async listForUser(userId, { limit = 25 } = {}) {
    const result = await query(
      `SELECT * FROM user_signatures WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [userId, limit],
    );
    return result.rows;
  }

  /**
   * Replace the active signature. Deactivates the previous active row first,
   * then inserts a new active row inside a transaction.
   *
   * @param {number} userId
   * @param {{
   *   file_path: string, file_name: string, mime_type?: string,
   *   source?: 'drawn'|'uploaded', drawn_data_url?: string|null
   * }} data
   */
  static async replaceActive(userId, data) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE user_signatures SET active = FALSE WHERE user_id = $1 AND active = TRUE`,
        [userId],
      );
      const result = await client.query(
        `
        INSERT INTO user_signatures (
          user_id, file_path, file_name, mime_type, source, drawn_data_url, active
        ) VALUES ($1,$2,$3,$4,$5,$6,TRUE)
        RETURNING *
        `,
        [
          userId,
          data.file_path,
          data.file_name,
          data.mime_type || 'image/png',
          data.source || 'uploaded',
          data.drawn_data_url || null,
        ],
      );
      await client.query('COMMIT');
      return result.rows[0];
    } catch (e) {
      try { await client.query('ROLLBACK'); } catch { /* ignore */ }
      throw e;
    } finally {
      client.release();
    }
  }

  static async deactivate(userId) {
    const result = await query(
      `UPDATE user_signatures SET active = FALSE WHERE user_id = $1 AND active = TRUE RETURNING *`,
      [userId],
    );
    return result.rows[0] || null;
  }
}
