import pool from '../config/database.js';

class RolePermission {
  static async create(permissionData) {
    const { roleId, moduleKey, access = 'NONE' } = permissionData;
    const result = await pool.query(
      `INSERT INTO role_permissions (role_id, module_key, access) 
       VALUES ($1, $2, $3)
       ON CONFLICT (role_id, module_key) DO UPDATE SET access = $3
       RETURNING *`,
      [roleId, moduleKey, access]
    );
    return result.rows[0] || null;
  }

  static async findByRoleAndModule(roleId, moduleKey) {
    const result = await pool.query(
      'SELECT * FROM role_permissions WHERE role_id = $1 AND module_key = $2',
      [roleId, moduleKey]
    );
    return result.rows[0] || null;
  }

  static async findByRole(roleId) {
    const result = await pool.query(
      'SELECT * FROM role_permissions WHERE role_id = $1',
      [roleId]
    );
    return result.rows;
  }

  static async findByRoles(roleIds) {
    if (!roleIds?.length) {
      return [];
    }
    const result = await pool.query(
      'SELECT * FROM role_permissions WHERE role_id = ANY($1::int[])',
      [roleIds]
    );
    return result.rows;
  }

  static async findByModule(moduleKey) {
    const result = await pool.query(
      'SELECT * FROM role_permissions WHERE module_key = $1',
      [moduleKey]
    );
    return result.rows;
  }

  static async getMatrix() {
    const result = await pool.query(
      `SELECT rp.*, r.name as role_name, r.code as role_code, m.name as module_name
       FROM role_permissions rp
       JOIN roles r ON rp.role_id = r.id
       JOIN modules m ON rp.module_key = m.key
       ORDER BY r.name, m.name`
    );
    return result.rows.map(row => ({
      ...row,
      roleName: row.role_name,
      roleCode: row.role_code,
      moduleName: row.module_name
    }));
  }

  static async bulkUpdate(permissions) {
    if (!permissions || permissions.length === 0) {
      return [];
    }

    // Use a transaction for bulk update
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      
      for (const perm of permissions) {
        const { roleId, moduleKey, access = 'NONE' } = perm;
        await client.query(
          `INSERT INTO role_permissions (role_id, module_key, access) 
           VALUES ($1, $2, $3)
           ON CONFLICT (role_id, module_key) DO UPDATE SET access = $3`,
          [roleId, moduleKey, access]
        );
      }
      
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    return this.getMatrix();
  }

  static async update(id, access) {
    const result = await pool.query(
      'UPDATE role_permissions SET access = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
      [access, id]
    );
    return result.rows[0] || null;
  }

  static async delete(id) {
    await pool.query('DELETE FROM role_permissions WHERE id = $1', [id]);
    return true;
  }

  static async deleteByRoleAndModule(roleId, moduleKey) {
    await pool.query(
      'DELETE FROM role_permissions WHERE role_id = $1 AND module_key = $2',
      [roleId, moduleKey]
    );
    return true;
  }
}

export default RolePermission;

