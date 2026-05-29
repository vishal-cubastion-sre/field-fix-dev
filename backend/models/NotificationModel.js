import pool from '../config/database.js';

/** @type {'int' | 'uuid' | null} */
let cachedNotificationsUserIdType = null;
/** @type {'int' | 'uuid' | null} */
let cachedUsersIdType = null;

/**
 * @param {string} tableName
 * @param {string} columnName
 * @param {string} label for errors
 * @returns {Promise<'int'|'uuid'>}
 */
async function resolvePgColumnIdType(tableName, columnName, label) {
  const result = await pool.query(
    `SELECT data_type
     FROM information_schema.columns
     WHERE table_name = $1
       AND column_name = $2
     ORDER BY
       CASE table_schema
         WHEN current_schema() THEN 0
         WHEN 'public' THEN 1
         ELSE 2
       END
     LIMIT 1`,
    [tableName, columnName]
  );
  const dt = result.rows[0]?.data_type;
  if (dt === 'uuid') {
    return 'uuid';
  }
  if (['integer', 'bigint', 'smallint'].includes(dt)) {
    return 'int';
  }
  if (!dt) {
    const pg = await pool.query(
      `SELECT format_type(a.atttypid, a.atttypmod) AS typ
       FROM pg_attribute a
       JOIN pg_class c ON a.attrelid = c.oid
       JOIN pg_namespace n ON c.relnamespace = n.oid
       WHERE c.relname = $1
         AND a.attname = $2
         AND a.attnum > 0
         AND NOT a.attisdropped
       ORDER BY n.nspname = current_schema() DESC, n.nspname = 'public' DESC
       LIMIT 1`,
      [tableName, columnName]
    );
    const typ = (pg.rows[0]?.typ || '').toLowerCase();
    if (typ === 'uuid') {
      return 'uuid';
    }
    if (typ.includes('int')) {
      return 'int';
    }
    throw new Error(
      `Could not resolve ${label} type; ensure table "${tableName}" and column "${columnName}" exist`
    );
  }
  throw new Error(`Unsupported ${label} data type: ${dt}`);
}

export class NotificationModel {
  /**
   * Resolve PostgreSQL type for notifications.user_id (uuid vs integer family).
   * Cached for process lifetime so broadcast uses the correct unnest() cast.
   * Call clearNotificationsUserIdTypeCache() after migrations that change this column.
   */
  static async getNotificationsUserIdType() {
    if (cachedNotificationsUserIdType) {
      return cachedNotificationsUserIdType;
    }
    cachedNotificationsUserIdType = await resolvePgColumnIdType(
      'notifications',
      'user_id',
      'notifications.user_id'
    );
    return cachedNotificationsUserIdType;
  }

  /**
   * Resolve PostgreSQL type for users.id (uuid vs integer family).
   * Cached for process lifetime. Call clearUsersTableIdTypeCache() after migrations.
   */
  static async getUsersTableIdType() {
    if (cachedUsersIdType) {
      return cachedUsersIdType;
    }
    cachedUsersIdType = await resolvePgColumnIdType('users', 'id', 'users.id');
    return cachedUsersIdType;
  }

  /** Test / migrations: clear cache if column type changes at runtime */
  static clearNotificationsUserIdTypeCache() {
    cachedNotificationsUserIdType = null;
  }

  static clearUsersTableIdTypeCache() {
    cachedUsersIdType = null;
  }

  static clearBroadcastColumnTypeCaches() {
    cachedNotificationsUserIdType = null;
    cachedUsersIdType = null;
  }

  static async findAll(userId = null, limit = 100) {
    let query = `
      SELECT
        n.*,
        ff.name as field_fix_name
      FROM notifications n
      LEFT JOIN field_fixes ff ON n.field_fix_id = ff.id
    `;

    const params = [];
    if (userId) {
      query += ' WHERE n.user_id = $1';
      params.push(userId);
    }

    query += ' ORDER BY n.created_at DESC LIMIT $' + (params.length + 1);
    params.push(limit);

    const result = await pool.query(query, params);
    return result.rows;
  }

  static async markAsRead(id, userId = null) {
    let query = `
      UPDATE notifications
      SET is_read = true, read_at = NOW()
      WHERE id = $1
    `;
    const params = [id];

    if (userId) {
      query += ' AND user_id = $2';
      params.push(userId);
    }

    await pool.query(query, params);
  }

  static async markAllAsRead(userId) {
    await pool.query(
      'UPDATE notifications SET is_read = true, read_at = NOW() WHERE user_id = $1 AND is_read = false',
      [userId]
    );
  }

  static async create(data) {
    const result = await pool.query(
      `INSERT INTO notifications
       (user_id, field_fix_id, type, title, message, link, priority, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
       RETURNING *`,
      [data.user_id, data.field_fix_id, data.type, data.title, data.message, data.link, data.priority, JSON.stringify(data.metadata || {})]
    );
    return result.rows[0];
  }

  /**
   * Insert the same notification row for many users (Manage Users broadcast).
   * Uses unnest for a single round-trip per chunk.
   */
  /**
   * @param {number[]|string[]} userIds
   * @param {'int'|'uuid'} idType - must match DB column type for notifications.user_id / users.id
   */
  static async bulkCreateForUsers(userIds, payload, idType = 'int') {
    if (!Array.isArray(userIds) || userIds.length === 0) {
      return 0;
    }
    if (idType !== 'int' && idType !== 'uuid') {
      throw new Error('bulkCreateForUsers: idType must be "int" or "uuid"');
    }
    const {
      type = 'info',
      title,
      message,
      field_fix_id = null,
      link = null,
      priority = null,
      metadata = {},
    } = payload;
    const metaJson = JSON.stringify(metadata || {});
    const insertSql =
      idType === 'uuid'
        ? `INSERT INTO notifications
         (user_id, field_fix_id, type, title, message, link, priority, metadata)
         SELECT u, $2, $3, $4, $5, $6, $7, $8::jsonb
         FROM unnest($1::uuid[]) AS u`
        : `INSERT INTO notifications
         (user_id, field_fix_id, type, title, message, link, priority, metadata)
         SELECT u, $2, $3, $4, $5, $6, $7, $8::jsonb
         FROM unnest($1::int[]) AS u`;
    const CHUNK = 1000;
    let inserted = 0;
    for (let i = 0; i < userIds.length; i += CHUNK) {
      const chunk = userIds.slice(i, i + CHUNK);
      const result = await pool.query(insertSql, [
        chunk,
        field_fix_id,
        type,
        title,
        message,
        link,
        priority,
        metaJson,
      ]);
      inserted += result.rowCount ?? chunk.length;
    }
    return inserted;
  }

  /**
   * One row per user with distinct title/message (localized bell notifications).
   * @param {Array<{ user_id: number|string; title: string; message: string }>} rows
   * @param {{ type?: string; field_fix_id?: number|null; link?: string|null; priority?: string|null; metadata?: object }} shared
   * @param {'int'|'uuid'} idType
   */
  static async bulkCreateWithPerUserContent(rows, shared, idType = 'int') {
    if (!Array.isArray(rows) || rows.length === 0) {
      return 0;
    }
    if (idType !== 'int' && idType !== 'uuid') {
      throw new Error('bulkCreateWithPerUserContent: idType must be "int" or "uuid"');
    }
    const {
      type = 'info',
      field_fix_id = null,
      link = null,
      priority = null,
      metadata = {},
    } = shared;
    const metaJson = JSON.stringify(metadata || {});
    const insertSql =
      idType === 'uuid'
        ? `INSERT INTO notifications
         (user_id, field_fix_id, type, title, message, link, priority, metadata)
         SELECT u, $2, $3, t, m, $6, $7, $8::jsonb
         FROM unnest($1::uuid[], $4::text[], $5::text[]) AS q(u, t, m)`
        : `INSERT INTO notifications
         (user_id, field_fix_id, type, title, message, link, priority, metadata)
         SELECT u, $2, $3, t, m, $6, $7, $8::jsonb
         FROM unnest($1::int[], $4::text[], $5::text[]) AS q(u, t, m)`;
    const CHUNK = 500;
    let inserted = 0;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK);
      const userIds = chunk.map((r) => r.user_id);
      const titles = chunk.map((r) => String(r.title || '').slice(0, 255));
      const messages = chunk.map((r) => String(r.message || '').slice(0, 10000));
      const result = await pool.query(insertSql, [
        userIds,
        field_fix_id,
        type,
        titles,
        messages,
        link,
        priority,
        metaJson,
      ]);
      inserted += result.rowCount ?? chunk.length;
    }
    return inserted;
  }

  static async deleteExpired() {
    const result = await pool.query(
      'DELETE FROM notifications WHERE expires_at IS NOT NULL AND expires_at < NOW()'
    );
    return result.rowCount;
  }
}

