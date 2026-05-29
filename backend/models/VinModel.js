import { query } from '../config/database.js';

export class VinModel {
  static async validateVins(vins = []) {
    const cleaned = Array.from(
      new Set(
        (Array.isArray(vins) ? vins : [])
          .map(v => String(v || '').trim().toUpperCase())
          .filter(Boolean)
      )
    );

    if (cleaned.length === 0) return { valid: [], invalid: [] };

    const result = await query(
      `
      SELECT
        v.vin,
        v.country_id,
        v.model_name,
        v.production_date,
        c.name as country_name,
        c.region_id
      FROM vins v
      LEFT JOIN countries c ON v.country_id = c.id
      WHERE UPPER(v.vin) = ANY($1::text[])
      `,
      [cleaned]
    );

    const found = new Map(result.rows.map(r => [String(r.vin).toUpperCase(), r]));
    const valid = cleaned.map(v => found.get(v)).filter(Boolean);
    const invalid = cleaned.filter(v => !found.has(v));

    return { valid, invalid };
  }

  static async findByVin(vin, page = 1, pageSize = 10) {
    const offset = (page - 1) * pageSize;

    // Get total count
    const totalResult = await query(
      'SELECT COUNT(*) FROM field_fix_vins WHERE UPPER(vin) = UPPER($1)',
      [vin]
    );
    const total = parseInt(totalResult.rows[0].count);

    // Get paginated results
    const results = await query(`
      SELECT 
        v.field_fix_id as "fieldFixId",
        ff.name as "fieldFixName",
        v.status,
        COALESCE(r.name, ff.region_name) as "regionCenter",
        c.name as "country",
        v.labor_hours as "laborHrs",
        v.target_date as "targetDate",
        v.filing_required as "filingRequired",
        v.filing_date as "filingDate",
        CASE 
            WHEN v.assigned_date IS NOT NULL THEN EXTRACT(DAY FROM (NOW() - v.assigned_date))::INTEGER 
            ELSE 0 
        END as "agingDays"
      FROM field_fix_vins v
      JOIN field_fixes ff ON v.field_fix_id = ff.id
      LEFT JOIN regions r ON ff.region_id = r.id
      LEFT JOIN countries c ON ff.country_id = c.id
      WHERE UPPER(v.vin) = UPPER($1)
      ORDER BY v.created_at DESC
      LIMIT $2 OFFSET $3
    `, [vin, pageSize, offset]);

    return {
      vin,
      page,
      pageSize,
      total,
      results: results.rows
    };
  }
}

