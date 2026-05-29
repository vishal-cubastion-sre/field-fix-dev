import pool from '../../config/database.js';

class BaseMasterModel {
  static get tableName() { throw new Error('Subclass must define tableName'); }
  static get idField() { throw new Error('Subclass must define idField'); }
  static get codeField() { throw new Error('Subclass must define codeField'); }
  static get nameField() { throw new Error('Subclass must define nameField'); }
  static get searchFields() { return [this.codeField, this.nameField]; }
  static get allowedUpdateFields() { return [this.codeField, this.nameField, 'is_active', 'updated_by']; }

  static async findAll(filters = {}) {
    let queryText = `SELECT * FROM ${this.tableName} WHERE 1=1`;
    const params = [];
    let pc = 0;

    if (filters.isActive !== undefined) {
      pc++;
      queryText += ` AND is_active = $${pc}`;
      params.push(filters.isActive);
    }

    if (filters.search) {
      const searchTerm = `%${filters.search}%`;
      const clauses = this.searchFields.map(field => {
        pc++;
        params.push(searchTerm);
        return `${field} ILIKE $${pc}`;
      });
      queryText += ` AND (${clauses.join(' OR ')})`;
    }

    queryText += ' ORDER BY created_at DESC';
    const result = await pool.query(queryText, params);
    return result.rows;
  }

  static async findById(id) {
    const result = await pool.query(
      `SELECT * FROM ${this.tableName} WHERE ${this.idField} = $1`,
      [id]
    );
    return result.rows[0] || null;
  }

  static async findByCode(code) {
    const result = await pool.query(
      `SELECT * FROM ${this.tableName} WHERE ${this.codeField} = $1`,
      [code]
    );
    return result.rows[0] || null;
  }

  /**
   * Find a row with the same display name (trimmed, case-insensitive).
   * @param {string} name
   * @param {{ excludeId?: string|number }} [options] — exclude this id (e.g. current row on update)
   */
  static async findByName(name, { excludeId } = {}) {
    if (name === undefined || name === null) {
      return null;
    }
    const trimmed = String(name).trim();
    if (!trimmed) {
      return null;
    }
    let queryText = `
      SELECT * FROM ${this.tableName}
      WHERE LOWER(TRIM(${this.nameField})) = LOWER($1::text)`;
    const params = [trimmed];
    if (excludeId !== undefined && excludeId !== null && excludeId !== '') {
      queryText += ` AND ${this.idField}::text != $2::text`;
      params.push(String(excludeId));
    }
    queryText += ' LIMIT 1';
    const result = await pool.query(queryText, params);
    return result.rows[0] || null;
  }

  static async create(data) {
    const fields = Object.keys(data).filter(k => data[k] !== undefined);
    const values = fields.map(k => data[k]);
    const placeholders = fields.map((_, i) => `$${i + 1}`);

    const result = await pool.query(
      `INSERT INTO ${this.tableName} (${fields.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING *`,
      values
    );
    return result.rows[0];
  }

  static async update(id, data) {
    const allowed = this.allowedUpdateFields;
    const updates = [];
    const values = [];
    let pc = 0;

    for (const field of allowed) {
      if (data[field] !== undefined) {
        pc++;
        updates.push(`${field} = $${pc}`);
        values.push(data[field]);
      }
    }

    if (updates.length === 0) {
      return this.findById(id);
    }

    pc++;
    values.push(id);
    const result = await pool.query(
      `UPDATE ${this.tableName} SET ${updates.join(', ')}, updated_at = NOW() WHERE ${this.idField} = $${pc} RETURNING *`,
      values
    );
    return result.rows[0];
  }

  static async delete(id) {
    await pool.query(`DELETE FROM ${this.tableName} WHERE ${this.idField} = $1`, [id]);
    return true;
  }
}

export default BaseMasterModel;
