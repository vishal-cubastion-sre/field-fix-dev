import BaseMasterModel from './BaseMasterModel.js';
import pool from '../../config/database.js';

class GdRegionCenter extends BaseMasterModel {
  static get tableName() { return 'gd_regioncenter'; }
  static get idField() { return 'regioncenter_id'; }
  static get codeField() { return 'regioncenter_code'; }
  static get nameField() { return 'regioncenter_name'; }

  static async delete(id) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM country_rc_mapping WHERE rc_id = $1', [id]);
      await client.query(`DELETE FROM ${this.tableName} WHERE ${this.idField} = $1`, [id]);
      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

export default GdRegionCenter;
