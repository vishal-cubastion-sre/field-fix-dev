import BaseMasterModel from './BaseMasterModel.js';

class GdCategory extends BaseMasterModel {
  static get tableName() { return 'gd_categories'; }
  static get idField() { return 'category_id'; }
  static get codeField() { return 'category_code'; }
  static get nameField() { return 'category_name'; }
  static get searchFields() { return ['category_code', 'category_name', 'applicable_business']; }
  static get allowedUpdateFields() { return ['category_code', 'category_name', 'applicable_business', 'is_active', 'updated_by']; }
}

export default GdCategory;
