import BaseMasterModel from './BaseMasterModel.js';

class GdSmType extends BaseMasterModel {
  static get tableName() { return 'gd_smtype'; }
  static get idField() { return 'smtype_id'; }
  static get codeField() { return 'smtype_code'; }
  static get nameField() { return 'smtype_name'; }
}

export default GdSmType;
