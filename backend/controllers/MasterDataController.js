import { MasterDataService } from '../services/MasterDataService.js';
import { parseUuid } from '../utils/uuid.js';

export class MasterDataController {
  static async getRegions(req, res, next) {
    try {
      const regions = await MasterDataService.getRegions();
      res.json(regions);
    } catch (error) {
      next(error);
    }
  }

  static async getWscMarketBuckets(req, res, next) {
    try {
      const rows = await MasterDataService.getWscMarketBuckets();
      res.json(rows);
    } catch (error) {
      next(error);
    }
  }

  static async getCountries(req, res, next) {
    try {
      const { region_id } = req.query;
      let regionId = null;
      if (region_id != null && String(region_id).trim() !== '') {
        regionId = parseUuid(region_id);
        if (!regionId) {
          return res.status(400).json({ error: 'region_id must be a valid UUID' });
        }
      }
      const countries = await MasterDataService.getCountries(regionId);
      res.json(countries);
    } catch (error) {
      next(error);
    }
  }

  static async getVehicleModels(req, res, next) {
    try {
      const { category } = req.query;
      const vehicleModels = await MasterDataService.getVehicleModels(category);
      res.json(vehicleModels);
    } catch (error) {
      next(error);
    }
  }

  static async getAggregates(req, res, next) {
    try {
      const aggregates = await MasterDataService.getAggregates();
      res.json(aggregates);
    } catch (error) {
      next(error);
    }
  }

  static async getSubAggregates(req, res, next) {
    try {
      const { aggregate_id } = req.query;
      let aggregateId = null;
      if (aggregate_id != null && String(aggregate_id).trim() !== '') {
        aggregateId = parseUuid(aggregate_id);
        if (!aggregateId) {
          return res.status(400).json({ error: 'aggregate_id must be a valid UUID' });
        }
      }
      const subAggregates = await MasterDataService.getSubAggregates(aggregateId);
      res.json(subAggregates);
    } catch (error) {
      next(error);
    }
  }

  static async getUserRoles(req, res, next) {
    try {
      const userRoles = await MasterDataService.getUserRoles();
      res.json(userRoles);
    } catch (error) {
      next(error);
    }
  }

  static async generateWscCode(req, res, next) {
    try {
      const { region_id, country_id } = req.body;
      const result = await MasterDataService.generateWscCode(region_id, country_id);
      res.json(result);
    } catch (error) {
      if (error.message === 'region_id or country_id is required') {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async generateKitPartNumber(req, res, next) {
    try {
      const { vehicle_model_id } = req.body;
      const result = await MasterDataService.generateKitPartNumber(vehicle_model_id);
      res.json(result);
    } catch (error) {
      if (error.message === 'vehicle_model_id is required') {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }
}

