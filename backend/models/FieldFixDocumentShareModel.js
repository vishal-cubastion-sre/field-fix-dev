import pool, { query } from '../config/database.js';
import { parseUuid } from '../utils/uuid.js';

export class FieldFixDocumentShareModel {
  static async deleteForTarget(fieldFixId, { regionId, toRole }, client = null) {
    const ffId = parseUuid(fieldFixId);
    if (!ffId) throw new Error('Invalid field fix id');
    const db = client || pool;
    const region = regionId != null && String(regionId).trim() !== '' ? parseUuid(regionId) : null;
    if (regionId != null && String(regionId).trim() !== '' && !region) {
      throw new Error('Invalid region id');
    }
    if (region) {
      await db.query(
        `DELETE FROM field_fix_document_shares
         WHERE field_fix_id = $1 AND to_role = $2 AND region_id = $3`,
        [ffId, toRole, region],
      );
    } else {
      await db.query(
        `DELETE FROM field_fix_document_shares
         WHERE field_fix_id = $1 AND to_role = $2 AND region_id IS NULL`,
        [ffId, toRole],
      );
    }
  }

  static async insertMany(rows, client = null) {
    const db = client || pool;
    const inserted = [];
    for (const row of rows) {
      const res = await db.query(
        `INSERT INTO field_fix_document_shares (
          field_fix_id, document_id, region_id, from_role, to_role, batch_id, shared_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (field_fix_id, document_id, to_role, COALESCE(region_id::text, ''))
        DO UPDATE SET
          from_role = EXCLUDED.from_role,
          batch_id = EXCLUDED.batch_id,
          shared_by = EXCLUDED.shared_by,
          shared_at = NOW()
        RETURNING *`,
        [
          row.field_fix_id,
          row.document_id,
          row.region_id ?? null,
          row.from_role,
          row.to_role,
          row.batch_id,
          row.shared_by ?? null,
        ],
      );
      inserted.push(res.rows[0]);
    }
    return inserted;
  }

  static async listDocumentIdsByTarget(fieldFixId, { regionId, toRole }) {
    const ffId = parseUuid(fieldFixId);
    if (!ffId) return [];
    const region = regionId != null && String(regionId).trim() !== '' ? parseUuid(regionId) : null;

    let sql = `SELECT document_id FROM field_fix_document_shares WHERE field_fix_id = $1 AND to_role = $2`;
    const params = [ffId, toRole];
    if (region) {
      params.push(region);
      sql += ` AND region_id = $${params.length}`;
    } else {
      sql += ' AND region_id IS NULL';
    }
    const { rows } = await query(sql, params);
    return rows.map((r) => String(r.document_id));
  }

  /** All RC-target shares for a field fix (optionally one region). */
  static async listRcShares(fieldFixId, regionId = null) {
    const ffId = parseUuid(fieldFixId);
    if (!ffId) return [];
    const params = [ffId, 'RC'];
    let sql = `
      SELECT s.*, d.document_type, d.file_name, d.region_id AS doc_region_id, d.wsc_bucket_id
      FROM field_fix_document_shares s
      JOIN field_fix_documents d ON d.id = s.document_id
      WHERE s.field_fix_id = $1 AND s.to_role = $2`;
    if (regionId) {
      const rid = parseUuid(regionId);
      if (!rid) return [];
      params.push(rid);
      sql += ` AND s.region_id = $${params.length}`;
    }
    sql += ' ORDER BY s.shared_at DESC';
    const { rows } = await query(sql, params);
    return rows;
  }

  static async listGdDocumentIds(fieldFixId) {
    const ffId = parseUuid(fieldFixId);
    if (!ffId) return [];
    const { rows } = await query(
      `SELECT document_id FROM field_fix_document_shares
       WHERE field_fix_id = $1 AND to_role = 'GD'`,
      [ffId],
    );
    return rows.map((r) => String(r.document_id));
  }

  static async hasSharesForRegion(fieldFixId, regionId, toRole = 'RC') {
    const ids = await this.listDocumentIdsByTarget(fieldFixId, { regionId, toRole });
    return ids.length > 0;
  }
}
