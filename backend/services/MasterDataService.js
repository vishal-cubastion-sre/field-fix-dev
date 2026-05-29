import { MasterDataModel } from '../models/MasterDataModel.js';

export class MasterDataService {
  static async getRegions() {
    return await MasterDataModel.getRegions();
  }

  static async getWscMarketBuckets() {
    return await MasterDataModel.getWscMarketBuckets();
  }

  static async getCountries(regionId) {
    return await MasterDataModel.getCountries(regionId);
  }

  static async getVehicleModels(category) {
    return await MasterDataModel.getVehicleModels(category);
  }

  static async getAggregates() {
    return await MasterDataModel.getAggregates();
  }

  static async getSubAggregates(aggregateId) {
    return await MasterDataModel.getSubAggregates(aggregateId);
  }

  static async getUserRoles() {
    return await MasterDataModel.getUserRoles();
  }

  static async generateWscCode(regionId, countryId) {
    if (countryId) {
      const wscCode = await MasterDataModel.generateWscCodeForCountry(countryId);
      return { wsc_code: wscCode };
    }
    if (!regionId) {
      throw new Error('region_id or country_id is required');
    }
    const wscCode = await MasterDataModel.generateWscCode(regionId);
    return { wsc_code: wscCode };
  }

  static async generateKitPartNumber(vehicleModelId) {
    if (!vehicleModelId) {
      throw new Error('vehicle_model_id is required');
    }
    const kitPartNumber = await MasterDataModel.generateKitPartNumber(vehicleModelId);
    return { kit_part_number: kitPartNumber };
  }
}

