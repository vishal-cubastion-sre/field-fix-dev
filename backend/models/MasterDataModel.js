import { query } from '../config/database.js';

export class MasterDataModel {
  static async getRegions() {
    const result = await query('SELECT * FROM regions ORDER BY code');
    return result.rows;
  }

  static async getWscMarketBuckets() {
    const result = await query(
      'SELECT id, code, name, sort_order FROM wsc_market_buckets ORDER BY sort_order ASC, code ASC'
    );
    return result.rows;
  }

  static async getCountries(regionId = null) {
    let queryText = 'SELECT * FROM countries';
    const params = [];

    if (regionId) {
      queryText += ' WHERE region_id = $1';
      params.push(regionId);
    }

    queryText += ' ORDER BY name';
    const result = await query(queryText, params);
    return result.rows;
  }

  static async getVehicleModels(category = null) {
    // Keep canonical vehicle_models while also surfacing active Manage Masters entries from gd_model.
    const canonical = ['HDT', 'MDT', 'LDT', 'HDB', 'MDB', 'LDB'];
    let queryText = `
      SELECT vm.id::text AS id, vm.model_code, vm.name, vm.category
      FROM vehicle_models vm
      WHERE vm.model_code = ANY($1::text[])
      UNION
      SELECT gm.model_id::text AS id, gm.model_code, gm.model_name AS name, NULL::text AS category
      FROM gd_model gm
      WHERE gm.is_active = true
    `;
    const params = [canonical];

    if (category) {
      queryText = `
        SELECT * FROM (${queryText}) m
        WHERE m.category = $2
      `;
      params.push(category);
    }

    queryText += ' ORDER BY model_code';
    const result = await query(queryText, params);
    return result.rows;
  }

  // Aggregate dropdowns read from `aggregates` (UUID PK), which migration
  // 079 keeps in sync with the Master Model (`gd_aggregate`). This way:
  //   - Anything edited in Manage Masters surfaces in form dropdowns.
  //   - `field_fixes.aggregate_id` (UUID FK to aggregates) keeps working.
  // Inactive Master Model rows are flipped to `is_active = false` in the
  // legacy table by the sync trigger and filtered out here.
  static async getAggregates() {
    const result = await query(`
      SELECT id::text AS id,
             code,
             name,
             description,
             master_aggregate_id::text AS master_aggregate_id
        FROM aggregates
       WHERE is_active = TRUE
       ORDER BY name
    `);
    return result.rows;
  }

  static async getSubAggregates(aggregateId = null) {
    const selectColumns = `
      SELECT id::text AS id,
             aggregate_id::text AS aggregate_id,
             code,
             name,
             description,
             master_subaggregate_id::text AS master_subaggregate_id
        FROM sub_aggregates
       WHERE is_active = TRUE
    `;

    if (aggregateId) {
      const result = await query(
        `${selectColumns} AND aggregate_id = $1::uuid ORDER BY name`,
        [aggregateId]
      );
      return result.rows;
    }

    const result = await query(`${selectColumns} ORDER BY name`);
    return result.rows;
  }

  static async getUserRoles() {
    const result = await query('SELECT * FROM user_roles ORDER BY name');
    return result.rows;
  }

  static async generateWscCode(regionId) {
    const result = await query('SELECT generate_wsc_code($1) as wsc_code', [regionId]);
    return result.rows[0].wsc_code;
  }

  static async generateWscCodeForCountry(countryId) {
    const result = await query('SELECT generate_wsc_code_for_country($1) as wsc_code', [countryId]);
    return result.rows[0].wsc_code;
  }

  static async generateKitPartNumber(vehicleModelId) {
    const result = await query('SELECT generate_kit_part_number($1::uuid) as kit_part_number', [vehicleModelId]);
    return result.rows[0].kit_part_number;
  }
}

