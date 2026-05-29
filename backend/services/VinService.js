import { VinModel } from '../models/VinModel.js';

export class VinService {
  static async searchVin(vin, page, pageSize) {
    return await VinModel.findByVin(vin, page, pageSize);
  }

  static async validateVinList(vins) {
    return await VinModel.validateVins(vins);
  }
}

