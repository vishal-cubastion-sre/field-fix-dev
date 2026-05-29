import { FieldFixService } from '../services/FieldFixService.js';

const FIELD_MAPPING = {
  // Europe Fields (ASCENT)
  'Code Word': 'wsc_code',
  'End date': 'target_end_date',
  'vega Status': 'status',
  'kdm type': 'campaign_type',
  'publication titles': 'name',
  'Category': 'vehicle_model_name',
  'Status': 'status',
  
  // FFP 2.0 Fields
  'WSC Code': 'wsc_code',
  'Target date': 'target_end_date',
  'Field Fix Status': 'status',
  'Field fix type': 'campaign_type',
  'Field fix title': 'name',
  'Model': 'vehicle_model_name',
  'Field fix status': 'status',
};

const DEFAULT_FIELDS = [
  'WSC Code',
  'Target date',
  'Field Fix Status',
  'Field fix type',
  'Field fix title',
  'Model',
];

export class AscentController {
  static async getFieldFixes(req, res, next) {
    try {
      const fieldFixes = await FieldFixService.getAscentFieldFixes();
      
      let requestedFields = [];
      if (req.query.fields) {
         requestedFields = req.query.fields.split(',').map(f => f.trim()).filter(Boolean);
      }
      
      if (requestedFields.length === 0) {
         requestedFields = DEFAULT_FIELDS;
      }

      const formattedData = fieldFixes.map(ff => {
         const obj = {};
         for (const reqField of requestedFields) {
           const dbKey = FIELD_MAPPING[reqField];
           if (dbKey) {
             obj[reqField] = ff[dbKey] ?? null;
           } else {
             // If field is not recognized, just set to null to indicate it was requested but not found
             obj[reqField] = null;
           }
         }
         return obj;
      });

      res.json(formattedData);
    } catch (error) {
      next(error);
    }
  }
}
