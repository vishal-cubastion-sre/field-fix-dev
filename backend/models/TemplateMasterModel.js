import pool, { query } from '../config/database.js';

/**
 * TemplateMasterModel — DB access for the `template_master` table.
 *
 * Migration: 091_template_master.sql
 * Resolution priority (highest -> lowest):
 *   (flow, document_type, region_id, campaign_type)
 *   (flow, document_type, region_id, NULL)
 *   (flow, document_type, NULL, campaign_type)
 *   (flow, document_type, NULL, NULL)
 *
 * Only ONE active row may exist per (flow, document_type, region_id, campaign_type)
 * thanks to uq_template_master_active_scope; setActive() enforces that by
 * deactivating siblings inside a transaction.
 */
export class TemplateMasterModel {
  static async findById(id) {
    const result = await query('SELECT * FROM template_master WHERE id = $1', [id]);
    return result.rows[0] || null;
  }

  static async list({ flow, documentType, regionId, campaignType, active } = {}) {
    const params = [];
    const where = [];

    if (flow) {
      params.push(flow);
      where.push(`flow = $${params.length}`);
    }
    if (documentType) {
      params.push(documentType);
      where.push(`document_type = $${params.length}`);
    }
    if (regionId === null) {
      where.push('region_id IS NULL');
    } else if (regionId) {
      params.push(regionId);
      where.push(`region_id = $${params.length}`);
    }
    if (campaignType === null) {
      where.push('campaign_type IS NULL');
    } else if (campaignType) {
      params.push(campaignType);
      where.push(`campaign_type = $${params.length}`);
    }
    if (typeof active === 'boolean') {
      params.push(active);
      where.push(`active = $${params.length}`);
    }

    const sql = `
      SELECT t.*,
             r.code AS region_code,
             r.name AS region_name,
             b.code AS wsc_bucket_code,
             b.name AS wsc_bucket_name
      FROM template_master t
      LEFT JOIN regions r ON r.id = t.region_id
      LEFT JOIN wsc_market_buckets b ON b.id = t.wsc_bucket_id
      ${where.length > 0 ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY t.flow, t.document_type, t.region_id NULLS FIRST, t.campaign_type NULLS FIRST, t.version DESC
    `;
    const result = await query(sql, params);
    return result.rows;
  }

  /**
   * Highest-priority active template matching the supplied scope.
   * Returns the first row found in priority order; null when nothing matches.
   */
  static async resolveActive({ flow, documentType, regionId, campaignType }) {
    if (!flow || !documentType) return null;

    const variants = [
      { regionId: regionId || null, campaignType: campaignType || null },
      { regionId: regionId || null, campaignType: null },
      { regionId: null, campaignType: campaignType || null },
      { regionId: null, campaignType: null },
    ];

    for (const v of variants) {
      const params = [flow, documentType];
      let sql = `
        SELECT t.*,
               r.code AS region_code,
               r.name AS region_name,
               b.code AS wsc_bucket_code,
               b.name AS wsc_bucket_name
        FROM template_master t
        LEFT JOIN regions r ON r.id = t.region_id
        LEFT JOIN wsc_market_buckets b ON b.id = t.wsc_bucket_id
        WHERE t.active = TRUE
          AND t.flow = $1
          AND t.document_type = $2
      `;
      if (v.regionId) {
        params.push(v.regionId);
        sql += ` AND t.region_id = $${params.length}`;
      } else {
        sql += ` AND t.region_id IS NULL`;
      }
      if (v.campaignType) {
        params.push(v.campaignType);
        sql += ` AND LOWER(t.campaign_type) = LOWER($${params.length})`;
      } else {
        sql += ` AND t.campaign_type IS NULL`;
      }
      sql += ' LIMIT 1';

      const result = await query(sql, params);
      if (result.rows.length > 0) return result.rows[0];
    }
    return null;
  }

  static async insert(data, client = null) {
    const db = client || pool;
    const result = await db.query(
      `
      INSERT INTO template_master (
        template_key, flow, document_type, region_id, wsc_bucket_id,
        campaign_type, file_path, file_name, mime_type, engine,
        version, active, placeholders, description, created_by, updated_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
      RETURNING *
      `,
      [
        data.template_key,
        data.flow,
        data.document_type,
        data.region_id ?? null,
        data.wsc_bucket_id ?? null,
        data.campaign_type ?? null,
        data.file_path,
        data.file_name,
        data.mime_type,
        data.engine || (data.file_name.endsWith('.xlsx') ? 'xlsx' : 'docx'),
        data.version ?? 1,
        data.active ?? true,
        JSON.stringify(data.placeholders || []),
        data.description ?? null,
        data.created_by ?? null,
        data.updated_by ?? data.created_by ?? null,
      ],
    );
    return result.rows[0];
  }

  static async update(id, patch) {
    const fields = [];
    const params = [];
    const allowed = [
      'template_key',
      'file_path',
      'file_name',
      'mime_type',
      'engine',
      'campaign_type',
      'region_id',
      'wsc_bucket_id',
      'description',
      'placeholders',
      'active',
      'version',
      'updated_by',
    ];
    for (const key of allowed) {
      if (patch[key] === undefined) continue;
      params.push(key === 'placeholders' ? JSON.stringify(patch[key] || []) : patch[key]);
      fields.push(`${key} = $${params.length}`);
    }
    if (fields.length === 0) return this.findById(id);
    params.push(id);
    const result = await query(
      `UPDATE template_master SET ${fields.join(', ')} WHERE id = $${params.length} RETURNING *`,
      params,
    );
    return result.rows[0] || null;
  }

  /**
   * Set a template active; deactivates any other active template that would
   * conflict on the same (flow, document_type, region_id, campaign_type) tuple.
   */
  static async setActive(id, active, updatedBy = null) {
    const tpl = await this.findById(id);
    if (!tpl) return null;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (active) {
        await client.query(
          `
          UPDATE template_master
          SET active = FALSE, updated_by = $1
          WHERE id <> $2
            AND active = TRUE
            AND flow = $3
            AND document_type = $4
            AND COALESCE(region_id::text, '') = $5
            AND COALESCE(campaign_type, '') = $6
          `,
          [
            updatedBy,
            id,
            tpl.flow,
            tpl.document_type,
            tpl.region_id ? String(tpl.region_id) : '',
            tpl.campaign_type || '',
          ],
        );
      }
      const result = await client.query(
        `UPDATE template_master SET active = $1, updated_by = $2 WHERE id = $3 RETURNING *`,
        [active, updatedBy, id],
      );
      await client.query('COMMIT');
      return result.rows[0];
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  static async softDelete(id, updatedBy = null) {
    const result = await query(
      `UPDATE template_master SET active = FALSE, updated_by = $1 WHERE id = $2 RETURNING *`,
      [updatedBy, id],
    );
    return result.rows[0] || null;
  }

  /** Look up template by its logical key (used by seed/migration helpers). */
  static async findByKey(templateKey) {
    const result = await query(
      `SELECT * FROM template_master WHERE template_key = $1 ORDER BY version DESC LIMIT 1`,
      [templateKey],
    );
    return result.rows[0] || null;
  }

  /** Latest version number existing for a given key (0 if none). */
  static async getLatestVersionForKey(templateKey) {
    const result = await query(
      `SELECT COALESCE(MAX(version), 0) AS v FROM template_master WHERE template_key = $1`,
      [templateKey],
    );
    return Number(result.rows[0]?.v) || 0;
  }
}
