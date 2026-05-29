import pool from '../config/database.js';

export class NotificationMasterModel {
  static async create(data) {
    const contentLocales =
      data.content_locales && typeof data.content_locales === 'object'
        ? data.content_locales
        : {};

    const origin =
      data.notification_origin ||
      (data.field_fix_id ? 'field_fix' : 'standalone');
    const pendingWith =
      data.initial_pending_with != null
        ? data.initial_pending_with
        : origin === 'field_fix'
          ? 'CS'
          : 'QM';
    const fieldFixId = data.field_fix_id || null;

    const result = await pool.query(
      `INSERT INTO notification_master
       (notification_type, cft_number, cft_team, title, failure_description,
        region, countries, priority, release_date, expiry_date, vin_count,
        status, pending_with, created_by, content_locales, field_fix_id, notification_origin)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16, $17)
       RETURNING *`,
      [
        data.notification_type, data.cft_number, data.cft_team,
        data.title, data.failure_description,
        data.region, JSON.stringify(data.countries || []),
        data.priority || 'medium', data.release_date, data.expiry_date,
        data.vin_count || 0, 'draft', pendingWith, data.created_by,
        JSON.stringify(contentLocales),
        fieldFixId,
        origin,
      ]
    );
    return result.rows[0];
  }

  static async findById(id) {
    const result = await pool.query(
      'SELECT * FROM notification_master WHERE notification_id = $1', [id]
    );
    return result.rows[0] || null;
  }

  static async findAll() {
    const result = await pool.query(
      `SELECT nm.*, u.name as creator_name
       FROM notification_master nm
       LEFT JOIN users u ON nm.created_by = u.id
       ORDER BY nm.created_date DESC`
    );
    return result.rows;
  }

  static async findByCreator(userId) {
    const result = await pool.query(
      `SELECT * FROM notification_master
       WHERE created_by = $1
       ORDER BY created_date DESC`,
      [userId]
    );
    return result.rows;
  }

  static async findByStatus(status) {
    const result = await pool.query(
      `SELECT nm.*, u.name as creator_name
       FROM notification_master nm
       LEFT JOIN users u ON nm.created_by = u.id
       WHERE nm.status = $1
       ORDER BY nm.created_date DESC`,
      [status]
    );
    return result.rows;
  }

  static async findByPendingWith(pendingWith) {
    const upper = String(pendingWith || '').toUpperCase();
    const excludeFieldFixQm =
      upper === 'QM'
        ? `AND COALESCE(nm.notification_origin, 'standalone') <> 'field_fix'`
        : '';
    const result = await pool.query(
      `SELECT nm.*, u.name as creator_name
       FROM notification_master nm
       LEFT JOIN users u ON nm.created_by = u.id
       WHERE nm.pending_with = $1
       ${excludeFieldFixQm}
       ORDER BY nm.created_date DESC`,
      [pendingWith]
    );
    return result.rows;
  }

  static async findByFieldFixId(fieldFixId) {
    const result = await pool.query(
      `SELECT nm.*, u.name AS creator_name
       FROM notification_master nm
       LEFT JOIN users u ON nm.created_by = u.id
       WHERE nm.field_fix_id = $1
       ORDER BY nm.created_date DESC`,
      [fieldFixId]
    );
    return result.rows;
  }

  static async updateStatus(id, status, pendingWith) {
    const result = await pool.query(
      `UPDATE notification_master
       SET status = $2, pending_with = $3, updated_at = NOW()
       WHERE notification_id = $1
       RETURNING *`,
      [id, status, pendingWith]
    );
    return result.rows[0];
  }

  static async updateVinCount(id, vinCount) {
    await pool.query(
      'UPDATE notification_master SET vin_count = $2, updated_at = NOW() WHERE notification_id = $1',
      [id, vinCount]
    );
  }

  static async updateVinListFile(id, filePath, fileName) {
    await pool.query(
      `UPDATE notification_master
       SET vin_list_file_path = $2, vin_list_file_name = $3, updated_at = NOW()
       WHERE notification_id = $1`,
      [id, filePath, fileName]
    );
  }

  /**
   * Union release target country names into notification_master.countries (JSON array).
   * Enables GD inbox filtering by header country after RC→GD release.
   */
  static async mergeCountries(notificationId, additionalCountries) {
    if (!additionalCountries || additionalCountries.length === 0) return;
    const row = await this.findById(notificationId);
    if (!row) return;
    let existing = row.countries;
    if (typeof existing === 'string') {
      try {
        existing = JSON.parse(existing);
      } catch {
        existing = [];
      }
    }
    if (!Array.isArray(existing)) existing = [];
    const set = new Set(existing.map((c) => (typeof c === 'string' ? c.trim() : String(c))).filter(Boolean));
    for (const c of additionalCountries) {
      if (c != null && String(c).trim()) set.add(String(c).trim());
    }
    const merged = [...set];
    await pool.query(
      `UPDATE notification_master SET countries = $2::jsonb, updated_at = NOW() WHERE notification_id = $1`,
      [notificationId, JSON.stringify(merged)]
    );
  }
}
