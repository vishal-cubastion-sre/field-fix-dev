import BaseMasterModel from './BaseMasterModel.js';

class GdModel extends BaseMasterModel {
  static get tableName() { return 'gd_model'; }
  static get idField() { return 'model_id'; }
  static get codeField() { return 'model_code'; }
  static get nameField() { return 'model_name'; }
}

export default GdModel;
