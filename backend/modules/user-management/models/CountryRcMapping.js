import pool from '../config/database.js';

class CountryRcMapping {
  static async findAll(filters = {}) {
    const params = [];
    let paramCount = 0;

    let query = `
      SELECT
        m.id,
        m.rc_id,
        m.country_id,
        m.is_active,
        m.created_at,
        m.created_by,
        m.updated_at,
        m.updated_by,
        rc.regioncenter_name,
        c.country_name
      FROM country_rc_mapping m
      JOIN gd_regioncenter rc ON rc.regioncenter_id = m.rc_id
      JOIN gd_countries c ON c.country_id = m.country_id
      WHERE 1=1
    `;

    if (filters.isActive !== undefined) {
      paramCount++;
      query += ` AND m.is_active = $${paramCount}`;
      params.push(filters.isActive);
    }

    if (filters.search) {
      paramCount++;
      const searchTerm = `%${filters.search}%`;
      query += ` AND (rc.regioncenter_name ILIKE $${paramCount} OR c.country_name ILIKE $${paramCount + 1})`;
      params.push(searchTerm, searchTerm);
      paramCount++;
    }

    const allowedSortFields = {
      regioncenter_name: 'rc.regioncenter_name',
      country_name: 'c.country_name',
      created_at: 'm.created_at',
      id: 'm.id'
    };

    const sortField = allowedSortFields[filters.sortBy] || 'm.created_at';
    const sortOrder = (filters.sortOrder || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    query += ` ORDER BY ${sortField} ${sortOrder}`;

    const result = await pool.query(query, params);
    return result.rows;
  }

  static async findById(id) {
    const result = await pool.query(
      `
        SELECT
          m.id,
          m.rc_id,
          m.country_id,
          m.is_active,
          m.created_at,
          m.created_by,
          m.updated_at,
          m.updated_by,
          rc.regioncenter_name,
          c.country_name
        FROM country_rc_mapping m
        JOIN gd_regioncenter rc ON rc.regioncenter_id = m.rc_id
        JOIN gd_countries c ON c.country_id = m.country_id
        WHERE m.id = $1
      `,
      [id]
    );
    return result.rows[0] || null;
  }

  static async findByRcAndCountry(rcId, countryId, excludeId = null) {
    const params = [rcId, countryId];
    let query = `
      SELECT *
      FROM country_rc_mapping
      WHERE rc_id = $1 AND country_id = $2
    `;

    if (excludeId) {
      query += ' AND id <> $3';
      params.push(excludeId);
    }

    const result = await pool.query(query, params);
    return result.rows[0] || null;
  }

  static async findByCountry(countryId, excludeId = null) {
    const params = [countryId];
    let query = `
      SELECT *
      FROM country_rc_mapping
      WHERE country_id = $1
    `;

    if (excludeId) {
      query += ' AND id <> $2';
      params.push(excludeId);
    }

    const result = await pool.query(query, params);
    return result.rows[0] || null;
  }

  static async create(data) {
    const { rc_id, country_id, is_active = true, created_by } = data;
    const result = await pool.query(
      `
        INSERT INTO country_rc_mapping (rc_id, country_id, is_active, created_by)
        VALUES ($1, $2, $3, $4)
        RETURNING *
      `,
      [rc_id, country_id, is_active, created_by]
    );
    return result.rows[0];
  }

  static async update(id, data) {
    const { rc_id, country_id, updated_by, is_active } = data;
    if (is_active !== undefined) {
      const result = await pool.query(
        `
          UPDATE country_rc_mapping
          SET rc_id = $1,
              country_id = $2,
              updated_by = $3,
              is_active = $4,
              updated_at = NOW()
          WHERE id = $5
          RETURNING *
        `,
        [rc_id, country_id, updated_by, is_active, id]
      );
      return result.rows[0] || null;
    }
    const result = await pool.query(
      `
        UPDATE country_rc_mapping
        SET rc_id = $1,
            country_id = $2,
            updated_by = $3,
            updated_at = NOW()
        WHERE id = $4
        RETURNING *
      `,
      [rc_id, country_id, updated_by, id]
    );
    return result.rows[0] || null;
  }

  static async softDelete(id, updatedBy) {
    const result = await pool.query(
      `
        UPDATE country_rc_mapping
        SET is_active = FALSE,
            updated_by = $1,
            updated_at = NOW()
        WHERE id = $2
        RETURNING *
      `,
      [updatedBy, id]
    );
    return result.rows[0] || null;
  }

  static async getActiveRegionCenters() {
    const result = await pool.query(
      `
        SELECT regioncenter_id, regioncenter_name
        FROM gd_regioncenter
        WHERE is_active = TRUE
        ORDER BY regioncenter_name ASC
      `
    );
    return result.rows;
  }

  static async getActiveCountries() {
    const result = await pool.query(
      `
        SELECT country_id, country_name
        FROM gd_countries
        WHERE is_active = TRUE
        ORDER BY country_name ASC
      `
    );
    return result.rows;
  }

  /**
   * Get distinct countries mapped to the given region center names (gd_regioncenter.regioncenter_name).
   * Used by User Management form to show country options based on selected regions.
   */
  static async getCountriesByRegionNames(regionNames) {
    if (!Array.isArray(regionNames) || regionNames.length === 0) {
      return [];
    }
    const names = regionNames.map((n) => (typeof n === 'string' ? n.trim() : String(n).trim())).filter(Boolean);
    if (names.length === 0) return [];

    const result = await pool.query(
      `SELECT DISTINCT gc.country_id, gc.country_code, gc.country_name
       FROM gd_countries gc
       JOIN country_rc_mapping crm ON crm.country_id = gc.country_id AND crm.is_active = true
       JOIN gd_regioncenter grc ON crm.rc_id = grc.regioncenter_id
       WHERE grc.regioncenter_name = ANY($1::text[])
       ORDER BY gc.country_name`,
      [names]
    );
    return result.rows;
  }
}

export default CountryRcMapping;

