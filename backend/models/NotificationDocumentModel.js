import pool from '../config/database.js';

export class NotificationDocumentModel {
  static async create(data) {
    const result = await pool.query(
      `INSERT INTO notification_documents
       (notification_id, file_name, file_path, uploaded_by)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [data.notification_id, data.file_name, data.file_path, data.uploaded_by]
    );
    return result.rows[0];
  }

  static async findByNotificationId(notificationId) {
    const result = await pool.query(
      'SELECT * FROM notification_documents WHERE notification_id = $1 ORDER BY uploaded_date',
      [notificationId]
    );
    return result.rows;
  }

  static async findById(documentId) {
    const result = await pool.query(
      'SELECT * FROM notification_documents WHERE document_id = $1',
      [documentId]
    );
    return result.rows[0] || null;
  }

  static async deleteByNotificationId(notificationId) {
    await pool.query('DELETE FROM notification_documents WHERE notification_id = $1', [notificationId]);
  }
}
