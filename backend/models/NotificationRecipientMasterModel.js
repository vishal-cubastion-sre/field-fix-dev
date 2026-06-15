import pool, { query } from '../config/database.js';

/**
 * NotificationRecipientMasterModel — DB access for notification_recipient_master.
 * Migration: 096_notification_recipient_master.sql
 */
export class NotificationRecipientMasterModel {
  static async list({ regionId, countryId, category, active } = {}) {
    const params = [];
    const where = [];

    if (regionId === null) where.push('r.region_id IS NULL');
    else if (regionId) {
      params.push(regionId);
      where.push(`r.region_id = $${params.length}`);
    }
    if (countryId === null) where.push('r.country_id IS NULL');
    else if (countryId) {
      params.push(countryId);
      where.push(`r.country_id = $${params.length}`);
    }
    if (category) {
      params.push(category);
      where.push(`r.category = $${params.length}`);
    }
    if (typeof active === 'boolean') {
      params.push(active);
      where.push(`r.active = $${params.length}`);
    }

    const result = await query(
      `
      SELECT r.*,
             reg.code AS region_code, reg.name AS region_name,
             c.code AS country_code, c.name AS country_name
      FROM notification_recipient_master r
      LEFT JOIN regions reg ON reg.id = r.region_id
      LEFT JOIN countries c ON c.id = r.country_id
      ${where.length > 0 ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY r.category, r.display_order, LOWER(r.email)
      `,
      params,
    );
    return result.rows;
  }

  /** Recipients for a CS cover letter render, keyed by category. */
  static async resolveForRegion(regionId, { categories } = {}) {
    const params = [regionId];
    let categoryFilter = '';
    if (Array.isArray(categories) && categories.length > 0) {
      const placeholders = categories.map((_, i) => `$${i + 2}`).join(', ');
      categoryFilter = `AND r.category IN (${placeholders})`;
      params.push(...categories);
    }
    const result = await query(
      `
      SELECT r.*, reg.code AS region_code, reg.name AS region_name
      FROM notification_recipient_master r
      LEFT JOIN regions reg ON reg.id = r.region_id
      WHERE r.active = TRUE
        AND r.region_id = $1
        ${categoryFilter}
      ORDER BY r.category, r.display_order, LOWER(r.email)
      `,
      params,
    );
    return result.rows;
  }

  static async findById(id) {
    const result = await query('SELECT * FROM notification_recipient_master WHERE id = $1', [id]);
    return result.rows[0] || null;
  }

  static async insert(data) {
    const result = await query(
      `
      INSERT INTO notification_recipient_master (
        region_id, country_id, role_code, recipient_type, category,
        email, name, display_order, is_primary, active, created_by, updated_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      RETURNING *
      `,
      [
        data.region_id ?? null,
        data.country_id ?? null,
        data.role_code ?? null,
        data.recipient_type || 'to',
        data.category || 'cs_cover_letter',
        data.email,
        data.name ?? null,
        data.display_order ?? 0,
        data.is_primary !== false,
        data.active ?? true,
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
      'region_id', 'country_id', 'role_code', 'recipient_type',
      'category', 'email', 'name', 'display_order', 'is_primary', 'active', 'updated_by',
    ];
    for (const key of allowed) {
      if (patch[key] === undefined) continue;
      params.push(patch[key]);
      fields.push(`${key} = $${params.length}`);
    }
    if (fields.length === 0) return this.findById(id);
    params.push(id);
    const result = await query(
      `UPDATE notification_recipient_master SET ${fields.join(', ')} WHERE id = $${params.length} RETURNING *`,
      params,
    );
    return result.rows[0] || null;
  }

  static async softDelete(id, updatedBy = null) {
    const result = await query(
      `UPDATE notification_recipient_master SET active = FALSE, updated_by = $1 WHERE id = $2 RETURNING *`,
      [updatedBy, id],
    );
    return result.rows[0] || null;
  }
}
