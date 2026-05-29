import { query } from '../config/database.js';

export class UserRecentSearchModel {
  static async listByUser(userId, limit = 10) {
    const lim = Number.isFinite(Number(limit)) ? Math.max(1, Math.min(50, Number(limit))) : 10;
    const res = await query(
      `SELECT id, query, scope, entity_type, entity_id, searched_at
       FROM user_recent_searches
       WHERE user_id = $1
       ORDER BY searched_at DESC
       LIMIT $2`,
      [userId, lim],
    );
    return res.rows || [];
  }

  static async add({ userId, queryText, scope = 'all', entityType = null, entityId = null }) {
    const q = String(queryText || '').trim();
    if (!q) return null;
    const s = String(scope || 'all').trim() || 'all';

    // Keep recents small by de-duping identical (query, scope) for this user.
    const res = await query(
      `WITH del AS (
         DELETE FROM user_recent_searches
         WHERE user_id = $1 AND LOWER(query) = LOWER($2) AND scope = $3
       )
       INSERT INTO user_recent_searches (user_id, query, scope, entity_type, entity_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, query, scope, entity_type, entity_id, searched_at`,
      [userId, q, s, entityType, entityId],
    );
    return res.rows?.[0] || null;
  }

  static async remove(userId, id) {
    const res = await query(
      `DELETE FROM user_recent_searches
       WHERE user_id = $1 AND id = $2`,
      [userId, id],
    );
    return res.rowCount || 0;
  }

  static async clear(userId) {
    const res = await query(`DELETE FROM user_recent_searches WHERE user_id = $1`, [userId]);
    return res.rowCount || 0;
  }
}

