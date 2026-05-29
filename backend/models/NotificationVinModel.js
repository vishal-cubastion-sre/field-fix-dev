import pool from '../config/database.js';

export class NotificationVinModel {
  static async bulkInsert(notificationId, vins) {
    if (!vins || vins.length === 0) return [];

    const values = [];
    const params = [];
    let paramIdx = 1;

    for (const vin of vins) {
      values.push(`($${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++})`);
      params.push(
        notificationId, vin.vehicle_type, vin.vin,
        vin.engine_type, vin.engine_no, vin.production_date || null
      );
    }

    const result = await pool.query(
      `INSERT INTO notification_vins
       (notification_id, vehicle_type, vin, engine_type, engine_no, production_date)
       VALUES ${values.join(', ')}
       RETURNING *`,
      params
    );
    return result.rows;
  }

  static async findByNotificationId(notificationId) {
    const result = await pool.query(
      'SELECT * FROM notification_vins WHERE notification_id = $1 ORDER BY vin_id',
      [notificationId]
    );
    return result.rows;
  }

  static async countByNotificationId(notificationId) {
    const result = await pool.query(
      'SELECT COUNT(*) as count FROM notification_vins WHERE notification_id = $1',
      [notificationId]
    );
    return parseInt(result.rows[0].count);
  }

  static async deleteByNotificationId(notificationId) {
    await pool.query('DELETE FROM notification_vins WHERE notification_id = $1', [notificationId]);
  }
}
