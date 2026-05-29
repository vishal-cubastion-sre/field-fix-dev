import pool from '../config/database.js';

export class UserModel {
  static async findByEmail(email) {
    const result = await pool.query(`
      SELECT 
        u.*, 
        r.name as role_name 
      FROM users u
      LEFT JOIN user_roles r ON u.role_id = r.id
      WHERE u.email = $1
    `, [email]);
    return result.rows[0] || null;
  }

  static async updateByEmail(email, data) {
    const result = await pool.query(`
      UPDATE users 
      SET 
        first_name = COALESCE($1, first_name),
        last_name = COALESCE($2, last_name),
        phone_number = COALESCE($3, phone_number),
        job_title = COALESCE($4, job_title),
        department = COALESCE($5, department),
        display_name = COALESCE($6, display_name),
        updated_at = NOW()
      WHERE email = $7
      RETURNING *
    `, [data.first_name, data.last_name, data.phone_number, data.job_title, data.department, data.display_name, email]);
    return result.rows[0] || null;
  }
}

