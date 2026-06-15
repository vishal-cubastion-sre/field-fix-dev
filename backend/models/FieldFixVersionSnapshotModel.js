import { query } from '../config/database.js';
import { parseUuid } from '../utils/uuid.js';

export class FieldFixVersionSnapshotModel {
  static async findByFieldFixAndVersion(fieldFixId, versionLabel) {
    const ffId = parseUuid(fieldFixId);
    if (!ffId) return null;
    const result = await query(
      `SELECT * FROM field_fix_version_snapshots
       WHERE field_fix_id = $1 AND version_label = $2
       LIMIT 1`,
      [ffId, String(versionLabel || '').trim()],
    );
    return result.rows[0] || null;
  }

  static async listByFieldFixId(fieldFixId, { includePayload = false } = {}) {
    const ffId = parseUuid(fieldFixId);
    if (!ffId) return [];
    const cols = includePayload
      ? 'id, field_fix_id, version_label, snapshot_json, created_by, derived, created_at'
      : 'id, field_fix_id, version_label, created_by, derived, created_at';
    const result = await query(
      `SELECT ${cols}
       FROM field_fix_version_snapshots
       WHERE field_fix_id = $1
       ORDER BY created_at ASC`,
      [ffId],
    );
    return result.rows;
  }

  static async insertIfMissing(
    { fieldFixId, versionLabel, snapshotJson, createdBy = null, derived = false },
    client = null,
  ) {
    const ffId = parseUuid(fieldFixId);
    if (!ffId) {
      throw new Error('Invalid field fix id');
    }
    const label = String(versionLabel || '').trim();
    if (!label) {
      throw new Error('version_label is required');
    }
    const q = client?.query?.bind(client) ?? query;
    const result = await q(
      `INSERT INTO field_fix_version_snapshots
         (field_fix_id, version_label, snapshot_json, created_by, derived)
       VALUES ($1, $2, $3::jsonb, $4, $5)
       ON CONFLICT (field_fix_id, version_label) DO NOTHING
       RETURNING *`,
      [ffId, label, JSON.stringify(snapshotJson ?? {}), createdBy, Boolean(derived)],
    );
    return result.rows[0] || null;
  }
}
