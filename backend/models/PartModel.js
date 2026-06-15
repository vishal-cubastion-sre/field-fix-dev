import { query } from '../config/database.js';

export class PartModel {
  static async findByFieldFixId(fieldFixId) {
    const result = await query(
      'SELECT * FROM field_fix_parts WHERE field_fix_id = $1 ORDER BY created_at',
      [fieldFixId]
    );
    return result.rows;
  }

  static async create(data) {
    const result = await query(`
      INSERT INTO field_fix_parts (field_fix_id, part_number, description, description_jap, quantity_per_vin, order_type, is_alternative, source_of_supply)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `, [
      data.field_fix_id,
      data.part_number,
      data.description || null,
      data.description_jap || null,
      data.quantity_per_vin || 1,
      data.order_type || 'FOC',
      data.is_alternative ?? false,
      data.source_of_supply || null
    ]);
    return result.rows[0];
  }

  static async createBulk(parts) {
    const insertedParts = [];
    for (const part of parts) {
      const result = await query(`
        INSERT INTO field_fix_parts (field_fix_id, part_number, description, description_jap, quantity_per_vin, order_type, is_alternative, source_of_supply)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING *
      `, [
        part.field_fix_id,
        part.part_number,
        part.description || null,
        part.description_jap || null,
        part.quantity_per_vin || 1,
        part.order_type || 'FOC',
        part.is_alternative ?? false,
        part.source_of_supply || null
      ]);
      insertedParts.push(result.rows[0]);
    }
    return insertedParts;
  }

  static async update(id, data) {
    const result = await query(`
      UPDATE field_fix_parts SET
        part_number = COALESCE($1, part_number),
        description = COALESCE($2, description),
        description_jap = COALESCE($3, description_jap),
        quantity_per_vin = COALESCE($4, quantity_per_vin),
        order_type = COALESCE($5, order_type),
        is_alternative = COALESCE($6, is_alternative),
        source_of_supply = COALESCE($7, source_of_supply),
        updated_at = NOW()
      WHERE id = $8
      RETURNING *
    `, [
      data.part_number,
      data.description,
      data.description_jap,
      data.quantity_per_vin,
      data.order_type,
      data.is_alternative,
      data.source_of_supply,
      id,
    ]);
    return result.rows[0] || null;
  }

  static async delete(id) {
    const result = await query('DELETE FROM field_fix_parts WHERE id = $1 RETURNING *', [id]);
    return result.rows[0] || null;
  }

  static async deleteByFieldFixId(fieldFixId, client = null) {
    const run = client ? (text, params) => client.query(text, params) : query;
    await run('DELETE FROM field_fix_parts WHERE field_fix_id = $1', [fieldFixId]);
  }

  /** Replace all parts for a field fix (delete then insert). */
  static async replaceForFieldFix(fieldFixId, parts = [], client = null) {
    const run = client ? (text, params) => client.query(text, params) : query;
    await PartModel.deleteByFieldFixId(fieldFixId, client);
    if (!Array.isArray(parts) || parts.length === 0) return [];

    const insertedParts = [];
    for (const part of parts) {
      const result = await run(
        `
        INSERT INTO field_fix_parts (field_fix_id, part_number, description, description_jap, quantity_per_vin, order_type, is_alternative, source_of_supply)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING *
      `,
        [
          fieldFixId,
          part.part_number,
          part.description || null,
          part.description_jap || null,
          part.quantity_per_vin || 1,
          part.order_type || 'FOC',
          part.is_alternative ?? false,
          part.source_of_supply || null,
        ]
      );
      insertedParts.push(result.rows[0]);
    }
    return insertedParts;
  }
}

