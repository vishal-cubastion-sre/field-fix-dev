import { query } from '../config/database.js';

export class MasterCftModel {
  static async findAll(completeOnly = false) {
    let queryText = 'SELECT cft_number, wsc_code, kit_part_number, campaign_type FROM master_cft_data';
    if (completeOnly) {
      queryText += ' WHERE is_complete = TRUE';
    }
    queryText += ' ORDER BY created_at DESC';
    
    try {
      const result = await query(queryText);
      return result.rows;
    } catch {
      // Fallback if is_complete column doesn't exist
      const result = await query('SELECT cft_number, wsc_code, kit_part_number, campaign_type FROM master_cft_data ORDER BY created_at DESC');
      return result.rows;
    }
  }

  static async findAllDetailed() {
    const result = await query('SELECT * FROM master_cft_data ORDER BY created_at DESC');
    return result.rows;
  }

  static async findByCftNumber(cftNumber) {
    const result = await query('SELECT * FROM master_cft_data WHERE cft_number = $1', [cftNumber]);
    return result.rows[0] || null;
  }

  static async getRegionsFromCountries(countryIds) {
    if (!countryIds || !Array.isArray(countryIds) || countryIds.length === 0) {
      return { region_ids: [], regions: [] };
    }

    const result = await query(`
      SELECT DISTINCT r.id, r.code, r.name
      FROM countries c
      JOIN regions r ON c.region_id = r.id
      WHERE c.id = ANY($1::uuid[])
      ORDER BY r.code
    `, [countryIds]);

    const region_ids = result.rows.map(r => r.id);
    return {
      region_ids,
      regions: result.rows
    };
  }

  static async checkColumnsExist() {
    try {
      const result = await query(`
        SELECT column_name FROM information_schema.columns
        WHERE table_name = 'master_cft_data'
        AND column_name IN ('country_ids', 'region_ids', 'wsc_codes', 'd2s_sync_status')
      `);
      return result.rows.length >= 4;
    } catch {
      return false;
    }
  }

  static async create(data, hasNewColumns) {
    if (hasNewColumns) {
      const result = await query(`
        INSERT INTO master_cft_data (
          cft_number, wsc_code, kit_part_number, mftbc_accounting_order,
          region_id, vehicle_model_id, segment_code, countries, parts_json,
          country_ids, region_ids, wsc_codes, d2s_sync_status,
          plant, valid_from_date, bom_usage, psa_code, distribution_channel,
          material_description_id, country_of_origin, seihin_code, hanbai_code,
          hinmoku_code, yuken_code, campaign_type
        ) VALUES (
          $1::text, $2::text, $3::text, $4::text,
          $5::uuid, $6::uuid, $7::text, $8::text, $9::jsonb, $10::jsonb, $11::jsonb, $12::jsonb,
          'pending',
          $13::text, $14::date, $15::text, $16::text, $17::text,
          $18::integer, $19::text, $20::text, $21::text, $22::text, $23::text, $24::text
        )
        ON CONFLICT (cft_number) DO UPDATE SET
          wsc_code = EXCLUDED.wsc_code,
          kit_part_number = EXCLUDED.kit_part_number,
          mftbc_accounting_order = EXCLUDED.mftbc_accounting_order,
          region_id = EXCLUDED.region_id,
          vehicle_model_id = EXCLUDED.vehicle_model_id,
          segment_code = EXCLUDED.segment_code,
          countries = EXCLUDED.countries,
          parts_json = EXCLUDED.parts_json,
          country_ids = EXCLUDED.country_ids,
          region_ids = EXCLUDED.region_ids,
          wsc_codes = EXCLUDED.wsc_codes,
          plant = EXCLUDED.plant,
          valid_from_date = EXCLUDED.valid_from_date,
          bom_usage = EXCLUDED.bom_usage,
          psa_code = EXCLUDED.psa_code,
          distribution_channel = EXCLUDED.distribution_channel,
          material_description_id = EXCLUDED.material_description_id,
          country_of_origin = EXCLUDED.country_of_origin,
          seihin_code = EXCLUDED.seihin_code,
          hanbai_code = EXCLUDED.hanbai_code,
          hinmoku_code = EXCLUDED.hinmoku_code,
          yuken_code = EXCLUDED.yuken_code,
          campaign_type = EXCLUDED.campaign_type,
          d2s_sync_status = 'pending',
          updated_at = NOW()
        RETURNING *
      `, [
        data.cft_number ?? null,
        data.wsc_code ?? null,
        data.kit_part_number ?? null,
        data.mftbc_accounting_order ?? null,
        data.region_id ?? null,
        data.vehicle_model_id ?? null,
        data.segment_code ?? null,
        data.countries ?? null,
        typeof data.parts_json === 'string' ? data.parts_json : JSON.stringify(data.parts_json ?? []),
        typeof data.country_ids === 'string' ? data.country_ids : JSON.stringify(data.country_ids ?? []),
        typeof data.region_ids === 'string' ? data.region_ids : JSON.stringify(data.region_ids ?? []),
        typeof data.wsc_codes === 'string' ? data.wsc_codes : JSON.stringify(data.wsc_codes ?? []),
        data.plant || '5758',
        data.valid_from_date || new Date().toISOString().split('T')[0],
        data.bom_usage || '3',
        data.psa_code || 'PSA_R_KITS',
        data.distribution_channel || 'FE',
        data.material_description_id ?? null,
        data.country_of_origin ?? null,
        data.seihin_code ?? null,
        data.hanbai_code ?? null,
        data.hinmoku_code ?? null,
        data.yuken_code || '00',
        data.campaign_type ?? null
      ]);
      return result.rows[0];
    } else {
      const result = await query(`
        INSERT INTO master_cft_data (
          cft_number, wsc_code, kit_part_number, mftbc_accounting_order,
          region_id, vehicle_model_id, segment_code, countries, parts_json, campaign_type
        ) VALUES ($1::text, $2::text, $3::text, $4::text, $5::uuid, $6::uuid, $7::text, $8::text, $9::jsonb, $10::text)
        ON CONFLICT (cft_number) DO UPDATE SET
          wsc_code = EXCLUDED.wsc_code,
          kit_part_number = EXCLUDED.kit_part_number,
          mftbc_accounting_order = EXCLUDED.mftbc_accounting_order,
          region_id = EXCLUDED.region_id,
          vehicle_model_id = EXCLUDED.vehicle_model_id,
          segment_code = EXCLUDED.segment_code,
          countries = EXCLUDED.countries,
          parts_json = EXCLUDED.parts_json,
          campaign_type = EXCLUDED.campaign_type,
          updated_at = NOW()
        RETURNING *
      `, [
        data.cft_number ?? null,
        data.wsc_code ?? null,
        data.kit_part_number ?? null,
        data.mftbc_accounting_order ?? null,
        data.region_id ?? null,
        data.vehicle_model_id ?? null,
        data.segment_code ?? null,
        data.countries ?? null,
        typeof data.parts_json === 'string' ? data.parts_json : JSON.stringify(data.parts_json ?? []),
        data.campaign_type ?? null
      ]);
      return result.rows[0];
    }
  }

  static async updateD2sStatus(cftNumber, status, errorMessage = null, d2sReference = null) {
    if (status === 'syncing') {
      await query(
        `UPDATE master_cft_data SET d2s_sync_status = 'syncing' WHERE cft_number = $1`,
        [cftNumber]
      );
    } else {
      await query(
        `UPDATE master_cft_data
         SET d2s_sync_status = $2,
             d2s_synced_at = ${status === 'success' ? 'NOW()' : 'd2s_synced_at'},
             d2s_error_message = $3
         WHERE cft_number = $1`,
        [cftNumber, status, errorMessage]
      );
    }
  }
}

