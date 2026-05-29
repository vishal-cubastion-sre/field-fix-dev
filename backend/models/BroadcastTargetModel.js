import pool from '../config/database.js';

export class BroadcastTargetModel {
  static async bulkInsert(notificationId, targets) {
    if (!targets || targets.length === 0) return [];

    const values = [];
    const params = [];
    let paramIdx = 1;

    for (const t of targets) {
      values.push(`($${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++})`);
      params.push(notificationId, t.role, t.region || null, t.country || null);
    }

    const result = await pool.query(
      `INSERT INTO broadcast_target (notification_id, role, region, country)
       VALUES ${values.join(', ')}
       RETURNING *`,
      params
    );
    return result.rows;
  }

  static async findByNotificationId(notificationId) {
    const result = await pool.query(
      'SELECT * FROM broadcast_target WHERE notification_id = $1',
      [notificationId]
    );
    return result.rows;
  }

  static async deleteByNotificationId(notificationId) {
    await pool.query('DELETE FROM broadcast_target WHERE notification_id = $1', [notificationId]);
  }
}
