import { MasterCftService } from '../services/MasterCftService.js';

export class MasterCftController {
  static async getList(req, res, next) {
    try {
      const cftList = await MasterCftService.getList(true);
      res.json(cftList);
    } catch (error) {
      next(error);
    }
  }

  static async getAll(req, res, next) {
    try {
      const cftList = await MasterCftService.getAll();
      res.json(cftList);
    } catch (error) {
      next(error);
    }
  }

  static async getByCftNumber(req, res, next) {
    try {
      const { cftNumber } = req.params;
      const cft = await MasterCftService.getByCftNumber(cftNumber);
      res.json(cft);
    } catch (error) {
      if (error.message === 'CFT Number not found in master records') {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }

  static async getRegionsFromCountries(req, res, next) {
    try {
      const { country_ids } = req.body;
      const result = await MasterCftService.getRegionsFromCountries(country_ids);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  static async getSegmentCode(req, res, next) {
    try {
      const { country_count } = req.body;
      const result = await MasterCftService.getSegmentCode(country_count);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  static async generateWscCodes(req, res, next) {
    try {
      const body = req.body || {};
      const result = await MasterCftService.generateWscCodes({
        country_ids: body.country_ids ?? body.countryIds,
        wsc_market_bucket_ids: body.wsc_market_bucket_ids ?? body.wscMarketBucketIds,
        wsc_bucket_codes: body.wsc_bucket_codes ?? body.wscBucketCodes,
        campaign_type: body.campaign_type ?? body.campaignType
      });
      res.json(result);
    } catch (error) {
      const msg = error.message || '';
      if (
        msg === 'country_ids, wsc_market_bucket_ids, or wsc_bucket_codes is required' ||
        msg === 'country_ids array is required'
      ) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async generateKitPartNumber(req, res, next) {
    try {
      const { vehicle_model_id, part_index } = req.body;
      const result = await MasterCftService.generateKitPartNumber(vehicle_model_id, part_index);
      res.json(result);
    } catch (error) {
      if (error.message === 'vehicle_model_id is required') {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async generateAccountingOrder(req, res, next) {
    try {
      const { segment_code, cft_number } = req.body;
      const result = await MasterCftService.generateAccountingOrder(segment_code, cft_number);
      res.json(result);
    } catch (error) {
      if (error.message === 'segment_code and cft_number are required') {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async create(req, res, next) {
    try {
      const cft = await MasterCftService.create(req.body);
      res.status(201).json(cft);
    } catch (error) {
      next(error);
    }
  }

  static async retryD2sSync(req, res, next) {
    try {
      const { cftNumber } = req.params;
      const result = await MasterCftService.retryD2sSync(cftNumber);
      if (result.success) {
        res.json(result);
      } else {
        res.status(500).json(result);
      }
    } catch (error) {
      if (error.message === 'CFT Number not found') {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }

  static async getAllMaterialDescriptions(req, res, next) {
    try {
      const descriptions = await MasterCftService.getAllMaterialDescriptions();
      res.json(descriptions);
    } catch (error) {
      next(error);
    }
  }

  static async getMaterialDescriptionById(req, res, next) {
    try {
      const { id } = req.params;
      const description = await MasterCftService.getMaterialDescriptionById(id);
      if (!description) {
        return res.status(404).json({ error: 'Material description not found' });
      }
      res.json(description);
    } catch (error) {
      next(error);
    }
  }

  static async getSeihinCode(req, res, next) {
    try {
      const { vehicle_model_id } = req.body;
      const result = await MasterCftService.getSeihinCodeByVehicleModel(vehicle_model_id);
      res.json(result || { seihin_code: null });
    } catch (error) {
      next(error);
    }
  }

  static async getHanbaiCode(req, res, next) {
    try {
      const { vehicle_model_id } = req.body;
      const result = await MasterCftService.getHanbaiCodeByVehicleModel(vehicle_model_id);
      res.json(result || { hanbai_code: null });
    } catch (error) {
      next(error);
    }
  }

  static async calculateCountryOfOrigin(req, res, next) {
    try {
      const { country_ids } = req.body;
      const result = await MasterCftService.calculateCountryOfOrigin(country_ids);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  static async getD2sPreview(req, res, next) {
    try {
      const { cftNumber } = req.params;
      const preview = await MasterCftService.getD2sPreviewData(cftNumber);
      res.json(preview);
    } catch (error) {
      if (error.message === 'CFT Number not found') {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }

  static async syncToD2s(req, res, next) {
    try {
      const { cftNumber } = req.params;
      const result = await MasterCftService.syncToD2sApi(cftNumber);
      res.json(result);
    } catch (error) {
      if (error.message === 'CFT Number not found') {
        return res.status(404).json({ error: error.message, success: false });
      }
      const status =
        error.statusCode && error.statusCode >= 400 && error.statusCode !== 200
          ? error.statusCode
          : 502;
      return res.status(status).json({ error: error.message, success: false });
    }
  }
}

