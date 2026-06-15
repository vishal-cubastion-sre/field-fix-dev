import { query } from '../config/database.js';

/**
 * WscBucketController — exposes the wsc_market_buckets master so the admin
 * UI can list buckets, see assigned countries, and toggle the `active` flag
 * added in migration 097.
 *
 * Routes mounted at /api/wsc-buckets.
 */
export class WscBucketController {
  static async list(req, res, next) {
    try {
      const result = await query(
        `
        SELECT b.id, b.code, b.name, b.description, b.sort_order, b.active,
               COUNT(c.id) FILTER (WHERE c.wsc_market_bucket_id = b.id) AS country_count
        FROM wsc_market_buckets b
        LEFT JOIN countries c ON c.wsc_market_bucket_id = b.id
        GROUP BY b.id, b.code, b.name, b.description, b.sort_order, b.active
        ORDER BY b.sort_order, b.code
        `,
      );
      res.json(result.rows.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        description: r.description,
        sort_order: r.sort_order,
        active: r.active,
        country_count: Number(r.country_count) || 0,
      })));
    } catch (error) {
      next(error);
    }
  }

  /** GET /:id/countries — countries currently mapped to a bucket */
  static async listCountries(req, res, next) {
    try {
      const result = await query(
        `
        SELECT c.id, c.code, c.name, c.region_id, r.code AS region_code, r.name AS region_name
        FROM countries c
        LEFT JOIN regions r ON r.id = c.region_id
        WHERE c.wsc_market_bucket_id = $1
        ORDER BY c.name
        `,
        [req.params.id],
      );
      res.json(result.rows);
    } catch (error) {
      next(error);
    }
  }

  static async update(req, res, next) {
    try {
      const { id } = req.params;
      const body = req.body || {};
      const fields = [];
      const params = [];
      if (typeof body.name === 'string') {
        params.push(body.name);
        fields.push(`name = $${params.length}`);
      }
      if (typeof body.description === 'string' || body.description === null) {
        params.push(body.description);
        fields.push(`description = $${params.length}`);
      }
      if (typeof body.active === 'boolean') {
        params.push(body.active);
        fields.push(`active = $${params.length}`);
      }
      if (Number.isFinite(Number(body.sort_order))) {
        params.push(Number(body.sort_order));
        fields.push(`sort_order = $${params.length}`);
      }
      if (fields.length === 0) {
        const result = await query('SELECT * FROM wsc_market_buckets WHERE id = $1', [id]);
        return res.json(result.rows[0] || null);
      }
      params.push(id);
      const result = await query(
        `UPDATE wsc_market_buckets SET ${fields.join(', ')} WHERE id = $${params.length} RETURNING *`,
        params,
      );
      res.json(result.rows[0] || null);
    } catch (error) {
      next(error);
    }
  }

  /** PATCH /countries/:countryId  body: { wsc_bucket_id } — re-assign a country */
  static async reassignCountry(req, res, next) {
    try {
      const { countryId } = req.params;
      const { wsc_bucket_id } = req.body || {};
      const bucketId = wsc_bucket_id || null;
      const result = await query(
        `UPDATE countries SET wsc_market_bucket_id = $1 WHERE id = $2 RETURNING id, name, code, region_id, wsc_market_bucket_id`,
        [bucketId, countryId],
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'Country not found' });
      res.json(result.rows[0]);
    } catch (error) {
      next(error);
    }
  }
}
