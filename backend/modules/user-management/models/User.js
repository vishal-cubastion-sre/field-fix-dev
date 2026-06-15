import pool from '../config/database.js';
import UserRole from './UserRole.js';
import UserCountry from './UserCountry.js';
import UserRegion from './UserRegion.js';

const USER_FIELD_TO_DB = {
  name: 'name',
  email: 'email',
  passwordHash: 'password_hash',
  language: 'language',
  ssoId: 'sso_id',
  mobile: 'mobile',
  address: 'address',
  region: 'region',
  isActive: 'is_active',
};

function buildUserUpdateClauses(userData, allowedFields) {
  const updates = [];
  const values = [];
  let paramCount = 1;

  for (const field of allowedFields) {
    if (userData[field] === undefined) {
      continue;
    }
    updates.push(`${USER_FIELD_TO_DB[field]} = $${paramCount}`);
    values.push(userData[field]);
    paramCount++;
  }

  return { updates, values, paramCount };
}

const USER_WITH_RELATIONS_QUERY = `
  SELECT u.*,
    COALESCE(
      (SELECT json_agg(json_build_object(
        'id', r.id, 'name', r.name, 'code', r.code,
        'description', r.description, 'isSystemRole', r.is_system_role
      ) ORDER BY r.code)
      FROM user_roles ur JOIN roles r ON ur.role_id = r.id WHERE ur.user_id = u.id),
      '[]'::json
    ) AS roles,
    COALESCE(
      (SELECT json_agg(uc.country ORDER BY uc.country)
       FROM user_countries uc WHERE uc.user_id = u.id),
      '[]'::json
    ) AS country,
    COALESCE(
      (SELECT json_agg(ureg.region ORDER BY ureg.region)
       FROM user_regions ureg WHERE ureg.user_id = u.id),
      '[]'::json
    ) AS regions
  FROM users u
`;

class User {
  static async create(userData) {
    const { 
      name, 
      email, 
      passwordHash, 
      language = 'en', 
      ssoId = null,
      mobile = null,
      address = null,
      region = null,
      isActive = true 
    } = userData;
    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash, language, sso_id, mobile, address, region, is_active) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [name, email, passwordHash, language, ssoId, mobile, address, region, isActive]
    );
    return this.findById(result.rows[0].id);
  }

  static async findById(id) {
    const result = await pool.query(
      `${USER_WITH_RELATIONS_QUERY} WHERE u.id = $1`,
      [id]
    );
    return result.rows[0] || null;
  }

  static async findByEmail(email) {
    const result = await pool.query(
      `${USER_WITH_RELATIONS_QUERY} WHERE u.email = $1`,
      [email]
    );
    return result.rows[0] || null;
  }

  /** Lightweight lookup for login / SSO (avoids roles/countries/regions subqueries). */
  static async findByEmailForAuth(email) {
    const result = await pool.query(
      `SELECT id, email, password_hash, is_active FROM users WHERE email = $1`,
      [email]
    );
    return result.rows[0] || null;
  }

  /** SSO / IAM short id (oauth2-proxy X-Auth-Request-User or Azure oid in email claim). */
  static async findBySsoIdForAuth(ssoId) {
    const trimmed = (ssoId || '').trim();
    if (!trimmed) return null;
    const result = await pool.query(
      `SELECT id, email, password_hash, is_active
       FROM users
       WHERE sso_id IS NOT NULL AND LOWER(sso_id) = LOWER($1)`,
      [trimmed]
    );
    return result.rows[0] || null;
  }

  static async findAll(filters = {}) {
    let queryText = `${USER_WITH_RELATIONS_QUERY} WHERE 1=1`;
    const params = [];
    let pc = 0;

    if (filters.isActive !== undefined) {
      pc++;
      queryText += ` AND u.is_active = $${pc}`;
      params.push(filters.isActive);
    }

    if (filters.search) {
      pc++;
      queryText += ` AND (u.name ILIKE $${pc} OR u.email ILIKE $${pc + 1})`;
      const searchTerm = `%${filters.search}%`;
      params.push(searchTerm, searchTerm);
      pc++;
    }

    if (filters.roleId != null && !Number.isNaN(Number(filters.roleId))) {
      pc++;
      queryText += ` AND EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role_id = $${pc})`;
      params.push(Number(filters.roleId));
    }

    queryText += ' ORDER BY u.created_at DESC';
    const result = await pool.query(queryText, params);
    return result.rows;
  }

  static async update(id, userData) {
    const allowedFields = [
      'name', 'email', 'passwordHash', 'language',
      'ssoId', 'mobile', 'address', 'region', 'isActive',
    ];
    const { updates, values, paramCount } = buildUserUpdateClauses(userData, allowedFields);

    if (updates.length === 0) {
      return this.findById(id);
    }

    values.push(id);
    await pool.query(
      `UPDATE users SET ${updates.join(', ')}, updated_at = NOW() WHERE id = $${paramCount}`,
      values
    );
    return this.findById(id);
  }

  static async activate(id) {
    await pool.query('UPDATE users SET is_active = TRUE, updated_at = NOW() WHERE id = $1', [id]);
    return this.findById(id);
  }

  static async deactivate(id) {
    await pool.query('UPDATE users SET is_active = FALSE, updated_at = NOW() WHERE id = $1', [id]);
    return this.findById(id);
  }

  static async delete(id) {
    await pool.query('DELETE FROM users WHERE id = $1', [id]);
    return true;
  }
}

export default User;
