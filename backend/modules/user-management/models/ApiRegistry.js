import pool from '../config/database.js';

let cachedRoutes = null;
let cacheTimestamp = 0;
const CACHE_TTL = 10 * 60 * 1000; // 10 minutes

const API_FIELD_TO_DB = {
  method: 'method',
  path: 'path',
  moduleKey: 'module_key',
  requiredAccess: 'required_access',
  isActive: 'is_active',
};

function buildUpdateClauses(apiData, allowedFields) {
  const updates = [];
  const values = [];
  let paramCount = 1;

  for (const field of allowedFields) {
    if (apiData[field] === undefined) {
      continue;
    }
    updates.push(`${API_FIELD_TO_DB[field]} = $${paramCount}`);
    values.push(apiData[field]);
    paramCount++;
  }

  return { updates, values, paramCount };
}

class ApiRegistry {
  static async create(apiData) {
    const { method, path, moduleKey, requiredAccess = 'READ', isActive = true } = apiData;
    const result = await pool.query(
      `INSERT INTO api_registry (method, path, module_key, required_access, is_active) 
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [method, path, moduleKey, requiredAccess, isActive]
    );
    this.invalidateCache();
    return result.rows[0];
  }

  static async findById(id) {
    const result = await pool.query('SELECT * FROM api_registry WHERE id = $1', [id]);
    return result.rows[0] || null;
  }

  static async findByMethodAndPath(method, path) {
    const result = await pool.query(
      'SELECT * FROM api_registry WHERE method = $1 AND path = $2 AND is_active = TRUE',
      [method, path]
    );
    return result.rows[0] || null;
  }

  static async findByModule(moduleKey) {
    const result = await pool.query(
      'SELECT * FROM api_registry WHERE module_key = $1 AND is_active = TRUE',
      [moduleKey]
    );
    return result.rows;
  }

  static async findAll() {
    const result = await pool.query(
      `SELECT ar.*, m.name as module_name 
       FROM api_registry ar
       LEFT JOIN modules m ON ar.module_key = m.key
       ORDER BY ar.method, ar.path`
    );
    return result.rows.map(row => ({
      ...row,
      moduleName: row.module_name
    }));
  }

  static async update(id, apiData) {
    const allowedFields = ['method', 'path', 'moduleKey', 'requiredAccess', 'isActive'];
    const { updates, values, paramCount } = buildUpdateClauses(apiData, allowedFields);

    if (updates.length === 0) {
      return this.findById(id);
    }

    values.push(id);
    const result = await pool.query(
      `UPDATE api_registry SET ${updates.join(', ')}, updated_at = NOW() WHERE id = $${paramCount} RETURNING *`,
      values
    );
    this.invalidateCache();
    return result.rows[0] || null;
  }

  static async delete(id) {
    await pool.query('DELETE FROM api_registry WHERE id = $1', [id]);
    this.invalidateCache();
    return true;
  }

  static invalidateCache() {
    cachedRoutes = null;
    cacheTimestamp = 0;
  }

  static async loadRoutes() {
    if (cachedRoutes && (Date.now() - cacheTimestamp) < CACHE_TTL) {
      return cachedRoutes;
    }

    const result = await pool.query(
      'SELECT * FROM api_registry WHERE is_active = TRUE'
    );

    const exactMap = new Map();
    const patternList = [];

    for (const row of result.rows) {
      const key = `${row.method}:${row.path}`;
      exactMap.set(key, row);

      if (row.path.includes(':')) {
        const pattern = row.path.replace(/:[^/]+/g, '[^/]+');
        patternList.push({ regex: new RegExp(`^${pattern}$`), row });
      }
    }

    cachedRoutes = { exactMap, patternList };
    cacheTimestamp = Date.now();
    return cachedRoutes;
  }

  static async matchApi(method, path) {
    const { exactMap, patternList } = await this.loadRoutes();

    const exactKey = `${method}:${path}`;
    const exact = exactMap.get(exactKey);
    if (exact) return exact;

    for (const { regex, row } of patternList) {
      if (row.method === method && regex.test(path)) {
        return row;
      }
    }

    return null;
  }
}

export default ApiRegistry;
