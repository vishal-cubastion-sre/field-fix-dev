import BaseMasterModel from './BaseMasterModel.js';

class GdRegion extends BaseMasterModel {
  static get tableName() { return 'gd_region'; }
  static get idField() { return 'region_id'; }
  static get codeField() { return 'region_code'; }
  static get nameField() { return 'region_name'; }
}

export default GdRegion;
