import BaseMasterModel from './BaseMasterModel.js';
import pool from '../../config/database.js';

class GdSubAggregate extends BaseMasterModel {
  static get tableName() { return 'gd_subaggregate'; }
  static get idField() { return 'subaggregate_id'; }
  static get codeField() { return 'subaggregate_code'; }
  static get nameField() { return 'subaggregate_name'; }
  static get allowedUpdateFields() { return ['subaggregate_code', 'subaggregate_name', 'aggregate_id', 'is_active', 'updated_by']; }

  static async findAll(filters = {}) {
    let query = `SELECT sa.*, a.aggregate_name, a.aggregate_code
                 FROM gd_subaggregate sa
                 LEFT JOIN gd_aggregate a ON sa.aggregate_id = a.aggregate_id
                 WHERE 1=1`;
    const params = [];
    let paramCount = 0;

    if (filters.isActive !== undefined) {
      paramCount++;
      query += ` AND sa.is_active = $${paramCount}`;
      params.push(filters.isActive);
    }

    if (filters.search) {
      paramCount++;
      const searchTerm = `%${filters.search}%`;
      query += ` AND (sa.subaggregate_code ILIKE $${paramCount} OR sa.subaggregate_name ILIKE $${paramCount + 1})`;
      params.push(searchTerm, searchTerm);
      paramCount++;
    }

    query += ' ORDER BY sa.created_at DESC';
    const result = await pool.query(query, params);
    return result.rows;
  }

  static async findById(id) {
    const result = await pool.query(
      `SELECT sa.*, a.aggregate_name, a.aggregate_code
       FROM gd_subaggregate sa
       LEFT JOIN gd_aggregate a ON sa.aggregate_id = a.aggregate_id
       WHERE sa.subaggregate_id = $1`,
      [id]
    );
    return result.rows[0] || null;
  }
}

export default GdSubAggregate;
