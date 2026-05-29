import BaseMasterModel from './BaseMasterModel.js';

class GdAggregate extends BaseMasterModel {
  static get tableName() { return 'gd_aggregate'; }
  static get idField() { return 'aggregate_id'; }
  static get codeField() { return 'aggregate_code'; }
  static get nameField() { return 'aggregate_name'; }
}

export default GdAggregate;
