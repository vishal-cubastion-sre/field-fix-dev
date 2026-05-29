import pool, { query } from '../config/database.js';

export class FieldFixDocumentModel {
  static async findByFieldFixAndType(fieldFixId, documentType) {
    const result = await query(
      `SELECT * FROM field_fix_documents
       WHERE field_fix_id = $1 AND document_type = $2
       LIMIT 1`,
      [fieldFixId, documentType]
    );
    return result.rows[0] || null;
  }

  static async findById(id) {
    const result = await query('SELECT * FROM field_fix_documents WHERE id = $1', [id]);
    return result.rows[0] || null;
  }

  /**
   * Look up a document and verify it belongs to the given field fix.
   * Returns null if the document does not exist or does not match the FF.
   * Use this for safe per-FF mutations like delete.
   */
  static async findByIdForFieldFix(id, fieldFixId) {
    const result = await query(
      `SELECT * FROM field_fix_documents WHERE id = $1 AND field_fix_id = $2`,
      [id, fieldFixId]
    );
    return result.rows[0] || null;
  }

  static async listByFieldFixId(fieldFixId) {
    return this.listByFieldFix(fieldFixId);
  }

  /**
   * List documents for a field fix.
   * Optional `regionId` filter narrows by region_id; when provided as `null`,
   * matches NULL region_id (QM-stage / FF-wide); when omitted, returns all.
   * Joins `regions` to surface the region name for UI grouping.
   */
  static async listByFieldFix(fieldFixId, { regionId } = {}) {
    let sql = `
      SELECT
        d.*,
        r.name AS region_name,
        r.code AS region_code
      FROM field_fix_documents d
      LEFT JOIN regions r ON r.id = d.region_id
      WHERE d.field_fix_id = $1
    `;
    const params = [fieldFixId];
    if (regionId === null) {
      sql += ' AND d.region_id IS NULL';
    } else if (typeof regionId === 'string' && regionId.length > 0) {
      params.push(regionId);
      sql += ` AND d.region_id = $${params.length}`;
    }
    sql += ' ORDER BY d.created_at';
    const result = await query(sql, params);
    return result.rows;
  }

  static async deleteById(client, id) {
    await (client || pool).query('DELETE FROM field_fix_documents WHERE id = $1', [id]);
  }

  static async insert(data, client = null) {
    const db = client || pool;
    const result = await db.query(
      `INSERT INTO field_fix_documents (
        field_fix_id, region_id, document_type, file_name, file_path, file_size, mime_type,
        is_auto_generated, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *`,
      [
        data.field_fix_id,
        data.region_id ?? null,
        data.document_type,
        data.file_name,
        data.file_path,
        data.file_size ?? null,
        data.mime_type ?? null,
        data.is_auto_generated ?? false,
        data.created_by ?? null,
      ]
    );
    return result.rows[0];
  }
}
