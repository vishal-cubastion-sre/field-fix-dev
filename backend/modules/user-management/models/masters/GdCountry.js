import BaseMasterModel from './BaseMasterModel.js';

class GdCountry extends BaseMasterModel {
  static get tableName() { return 'gd_countries'; }
  static get idField() { return 'country_id'; }
  static get codeField() { return 'country_code'; }
  static get nameField() { return 'country_name'; }
  static get searchFields() { return ['country_code', 'country_name', 'country_iso_id']; }
  static get allowedUpdateFields() { return ['country_code', 'country_name', 'country_iso_id', 'is_active', 'updated_by']; }
}

export default GdCountry;
