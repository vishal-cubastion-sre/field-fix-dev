import pool from '../config/database.js';

const MODULE_FIELD_TO_DB = {
  name: 'name',
  parentKey: 'parent_key',
  order: '"order"',
  isActive: 'is_active',
};

function buildModuleUpdateClauses(moduleData, allowedFields) {
  const updates = [];
  const values = [];
  let paramCount = 1;

  for (const field of allowedFields) {
    if (moduleData[field] === undefined) {
      continue;
    }
    updates.push(`${MODULE_FIELD_TO_DB[field]} = $${paramCount}`);
    values.push(moduleData[field]);
    paramCount++;
  }

  return { updates, values, paramCount };
}

class Module {
  static async create(moduleData) {
    const { key, name, parentKey = null, order = 0, isActive = true } = moduleData;
    const result = await pool.query(
      `INSERT INTO modules (key, name, parent_key, "order", is_active) 
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [key, name, parentKey, order, isActive]
    );
    return result.rows[0];
  }

  static async findById(id) {
    const result = await pool.query(
      'SELECT * FROM modules WHERE id = $1',
      [id]
    );
    return result.rows[0] || null;
  }

  static async findByKey(key) {
    const result = await pool.query(
      'SELECT * FROM modules WHERE key = $1',
      [key]
    );
    return result.rows[0] || null;
  }

  static async findAll(hierarchical = false) {
    const result = await pool.query(
      'SELECT * FROM modules WHERE is_active = TRUE ORDER BY "order" ASC, name ASC'
    );

    if (!hierarchical) {
      return result.rows;
    }

    // Build hierarchical structure
    const moduleMap = new Map();
    const rootModules = [];

    // First pass: create map
    result.rows.forEach(module => {
      moduleMap.set(module.key, { ...module, children: [] });
    });

    // Second pass: build tree
    result.rows.forEach(module => {
      const moduleNode = moduleMap.get(module.key);
      if (module.parent_key) {
        const parent = moduleMap.get(module.parent_key);
        if (parent) {
          parent.children.push(moduleNode);
        }
      } else {
        rootModules.push(moduleNode);
      }
    });

    return rootModules;
  }

  static async findChildren(parentKey) {
    const result = await pool.query(
      'SELECT * FROM modules WHERE parent_key = $1 AND is_active = TRUE ORDER BY "order" ASC',
      [parentKey]
    );
    return result.rows;
  }

  static async update(key, moduleData) {
    const allowedFields = ['name', 'parentKey', 'order', 'isActive'];
    const { updates, values, paramCount } = buildModuleUpdateClauses(moduleData, allowedFields);

    if (updates.length === 0) {
      return this.findByKey(key);
    }

    values.push(key);
    const result = await pool.query(
      `UPDATE modules SET ${updates.join(', ')}, updated_at = NOW() WHERE key = $${paramCount} RETURNING *`,
      values
    );
    return result.rows[0] || null;
  }

  static async delete(key) {
    // Check if module has children
    const children = await this.findChildren(key);
    if (children.length > 0) {
      throw new Error('Cannot delete module that has children');
    }

    await pool.query('DELETE FROM modules WHERE key = $1', [key]);
    return true;
  }
}

export default Module;

