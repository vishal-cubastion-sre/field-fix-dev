import pool from '../config/database.js';

class UserRole {
  static async findByUser(userId) {
    const result = await pool.query(
      `SELECT ur.*, r.name as role_name, r.code as role_code, r.description, r.is_system_role
       FROM user_roles ur
       INNER JOIN roles r ON ur.role_id = r.id
       WHERE ur.user_id = $1
       ORDER BY r.name ASC`,
      [userId]
    );
    return result.rows.map(row => ({
      ...row,
      roleName: row.role_name,
      roleCode: row.role_code,
      isSystemRole: row.is_system_role
    }));
  }

  static async findByRole(roleId) {
    const result = await pool.query(
      `SELECT ur.*, u.name as user_name, u.email
       FROM user_roles ur
       INNER JOIN users u ON ur.user_id = u.id
       WHERE ur.role_id = $1`,
      [roleId]
    );
    return result.rows.map(row => ({
      ...row,
      userName: row.user_name
    }));
  }

  static async add(userId, roleId) {
    try {
      await pool.query(
        `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)`,
        [userId, roleId]
      );
      return true;
    } catch (error) {
      if (error.code === '23505') { // Unique violation
        throw new Error('User already has this role');
      }
      throw error;
    }
  }

  static async remove(userId, roleId) {
    const result = await pool.query(
      `DELETE FROM user_roles WHERE user_id = $1 AND role_id = $2`,
      [userId, roleId]
    );
    return result.rowCount > 0;
  }

  static async hasRole(userId, roleId) {
    const result = await pool.query(
      `SELECT COUNT(*) as count FROM user_roles WHERE user_id = $1 AND role_id = $2`,
      [userId, roleId]
    );
    return parseInt(result.rows[0].count) > 0;
  }

  static async hasRoleByCode(userId, roleCode) {
    const result = await pool.query(
      `SELECT COUNT(*) as count 
       FROM user_roles ur
       INNER JOIN roles r ON ur.role_id = r.id
       WHERE ur.user_id = $1 AND r.code = $2`,
      [userId, roleCode]
    );
    return parseInt(result.rows[0].count) > 0;
  }

  static async getUserRolesWithDetails(userId) {
    return await this.findByUser(userId);
  }

  static async removeAllUserRoles(userId) {
    await pool.query(
      `DELETE FROM user_roles WHERE user_id = $1`,
      [userId]
    );
    return true;
  }
}

export default UserRole;

