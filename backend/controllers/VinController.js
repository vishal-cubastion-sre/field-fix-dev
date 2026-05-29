import { VinService } from '../services/VinService.js';

export class VinController {
  static async search(req, res, next) {
    try {
      const { vin } = req.params;
      const page = parseInt(req.query.page) || 1;
      const pageSize = parseInt(req.query.pageSize) || 10;
      
      const result = await VinService.searchVin(vin, page, pageSize);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  static async validate(req, res, next) {
    try {
      const { vins } = req.body || {};
      const result = await VinService.validateVinList(vins);
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
}

