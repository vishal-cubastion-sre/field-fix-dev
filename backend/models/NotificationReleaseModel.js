import pool from '../config/database.js';

export class NotificationReleaseModel {
  static async create(data) {
    const externalEmails =
      data.external_emails != null && Array.isArray(data.external_emails)
        ? JSON.stringify(data.external_emails)
        : data.external_emails != null
          ? JSON.stringify([data.external_emails])
          : null;
    const result = await pool.query(
      `INSERT INTO notification_releases
       (notification_id, released_by, from_role, to_role, target_regions, target_countries, remarks, external_emails)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
       RETURNING *`,
      [
        data.notification_id, data.released_by,
        data.from_role, data.to_role,
        data.target_regions ? JSON.stringify(data.target_regions) : null,
        data.target_countries ? JSON.stringify(data.target_countries) : null,
        data.remarks || null,
        externalEmails,
      ]
    );
    return result.rows[0];
  }

  static async findByNotificationId(notificationId) {
    const result = await pool.query(
      `SELECT nr.*, u.name as released_by_name
       FROM notification_releases nr
       LEFT JOIN users u ON nr.released_by = u.id
       WHERE nr.notification_id = $1
       ORDER BY nr.release_date ASC`,
      [notificationId]
    );
    return result.rows;
  }

  static async getLatestRelease(notificationId) {
    const result = await pool.query(
      `SELECT nr.*, u.name as released_by_name
       FROM notification_releases nr
       LEFT JOIN users u ON nr.released_by = u.id
       WHERE nr.notification_id = $1
       ORDER BY nr.release_date DESC
       LIMIT 1`,
      [notificationId]
    );
    return result.rows[0] || null;
  }

  static async findByNotificationAndRoles(notificationId, fromRole, toRole) {
    const result = await pool.query(
      `SELECT nr.*, u.name as released_by_name
       FROM notification_releases nr
       LEFT JOIN users u ON nr.released_by = u.id
       WHERE nr.notification_id = $1 AND nr.from_role = $2 AND nr.to_role = $3
       ORDER BY nr.release_date ASC`,
      [notificationId, fromRole, toRole]
    );
    return result.rows;
  }
}
