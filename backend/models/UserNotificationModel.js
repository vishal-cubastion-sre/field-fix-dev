import pool from '../config/database.js';

export class UserNotificationModel {
  static async bulkCreate(notificationId, userIds, level) {
    if (!userIds || userIds.length === 0) return [];

    const values = [];
    const params = [];
    let paramIdx = 1;

    for (const userId of userIds) {
      values.push(`($${paramIdx++}, $${paramIdx++}, $${paramIdx++})`);
      params.push(notificationId, userId, level);
    }

    const result = await pool.query(
      `INSERT INTO user_notifications (notification_id, user_id, notification_level)
       VALUES ${values.join(', ')}
       RETURNING *`,
      params
    );
    return result.rows;
  }

  static async findByUserId(userId) {
    const result = await pool.query(
      `SELECT un.*, nm.title, nm.notification_type, nm.cft_number, nm.cft_team,
              nm.priority, nm.status, nm.pending_with, nm.release_date,
              nm.created_date, nm.failure_description, nm.region, nm.countries,
              nm.content_locales, nm.field_fix_id, nm.notification_origin,
              viewer.language AS viewer_language,
              COALESCE(
                (SELECT json_agg(TRIM(uc.country)) FROM user_countries uc WHERE uc.user_id = viewer.id),
                '[]'::json
              ) AS viewer_countries,
              creator.name as creator_name,
              COALESCE(
                (
                  SELECT array_agg(DISTINCT trim(t))
                  FROM notification_releases nr,
                  LATERAL jsonb_array_elements_text(
                    CASE
                      WHEN nr.target_regions IS NOT NULL AND jsonb_typeof(nr.target_regions) = 'array' THEN
                        nr.target_regions
                      WHEN nr.target_regions IS NOT NULL AND jsonb_typeof(nr.target_regions) = 'string' THEN
                        jsonb_build_array(trim(nr.target_regions #>> '{}'))
                      ELSE '[]'::jsonb
                    END
                  ) AS t
                  WHERE nr.notification_id = nm.notification_id
                    AND nr.from_role = 'CS'
                    AND nr.to_role = 'RC'
                    AND nr.target_regions IS NOT NULL
                    AND trim(t) <> ''
                ),
                ARRAY[]::text[]
              ) AS cs_rc_target_regions
       FROM user_notifications un
       JOIN notification_master nm ON un.notification_id = nm.notification_id
       JOIN users viewer ON viewer.id = un.user_id
       LEFT JOIN users creator ON nm.created_by = creator.id
       WHERE un.user_id = $1
       ORDER BY un.received_date DESC`,
      [userId]
    );
    return result.rows;
  }

  static async markAsRead(id, userId) {
    await pool.query(
      `UPDATE user_notifications
       SET read_status = true, read_date = NOW()
       WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );
  }

  static async markAsReadByNotification(notificationId, userId) {
    await pool.query(
      `UPDATE user_notifications
       SET read_status = true, read_date = NOW()
       WHERE notification_id = $1 AND user_id = $2 AND read_status = false`,
      [notificationId, userId]
    );
  }

  static async markAllAsRead(userId) {
    await pool.query(
      'UPDATE user_notifications SET read_status = true, read_date = NOW() WHERE user_id = $1 AND read_status = false',
      [userId]
    );
  }

  static async findByNotificationAndUser(notificationId, userId) {
    const result = await pool.query(
      'SELECT * FROM user_notifications WHERE notification_id = $1 AND user_id = $2',
      [notificationId, userId]
    );
    return result.rows[0] || null;
  }
}
