import pool from '../config/database.js';

class Role {
  static async create(roleData) {
    const { name, code, description, isSystemRole = false } = roleData;
    const result = await pool.query(
      `INSERT INTO roles (name, code, description, is_system_role) 
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [name, code, description, isSystemRole]
    );
    return result.rows[0];
  }

  static async findById(id) {
    const result = await pool.query(
      'SELECT * FROM roles WHERE id = $1',
      [id]
    );
    return result.rows[0] || null;
  }

  static async findByCode(code) {
    const result = await pool.query(
      'SELECT * FROM roles WHERE code = $1',
      [code]
    );
    return result.rows[0] || null;
  }

  static async findAll() {
    const result = await pool.query(
      'SELECT * FROM roles ORDER BY name ASC'
    );
    return result.rows;
  }

  static async update(id, roleData) {
    const allowedFields = ['name', 'code', 'description'];
    const updates = [];
    const values = [];
    let paramCount = 1;

    for (const field of allowedFields) {
      if (roleData[field] !== undefined) {
        const dbField = field === 'code' ? 'code' : field;
        updates.push(`${dbField} = $${paramCount}`);
        values.push(roleData[field]);
        paramCount++;
      }
    }

    if (updates.length === 0) {
      return this.findById(id);
    }

    values.push(id);
    const result = await pool.query(
      `UPDATE roles SET ${updates.join(', ')}, updated_at = NOW() WHERE id = $${paramCount} RETURNING *`,
      values
    );
    return result.rows[0] || null;
  }

  static async delete(id) {
    // Check if it's a system role
    const role = await this.findById(id);
    if (role && role.is_system_role) {
      throw new Error('Cannot delete system role');
    }

    // Check if role is assigned to any users
    const userCheck = await pool.query(
      'SELECT COUNT(*) as count FROM user_roles WHERE role_id = $1',
      [id]
    );
    if (parseInt(userCheck.rows[0].count) > 0) {
      throw new Error('Cannot delete role that is assigned to users');
    }

    await pool.query('DELETE FROM roles WHERE id = $1', [id]);
    return true;
  }
}

export default Role;

