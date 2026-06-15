import CountryRcMapping from '../models/CountryRcMapping.js';
import { syncWscCountryRegionFromMapping } from '../../../services/wscCountryRegionSync.js';

class CountryRcMappingService {
  async getAll(filters = {}) {
    const queryFilters = {
      isActive: filters.isActive !== undefined ? filters.isActive : true,
      search: filters.search,
      sortBy: filters.sortBy,
      sortOrder: filters.sortOrder
    };
    return await CountryRcMapping.findAll(queryFilters);
  }

  async getById(id) {
    const record = await CountryRcMapping.findById(id);
    if (!record) {
      throw new Error('Mapping not found');
    }
    return record;
  }

  async getDropdownData() {
    const [regionCenters, countries] = await Promise.all([
      CountryRcMapping.getActiveRegionCenters(),
      CountryRcMapping.getActiveCountries()
    ]);

    return { regionCenters, countries };
  }

  async create(data, userId) {
    const rcId = Number(data.rcId);
    const countryId = Number(data.countryId);

    if (!rcId || !countryId) {
      throw new Error('Regional Center and Country are required');
    }

    const existing = await CountryRcMapping.findByCountry(countryId);
    if (existing) {
      if (existing.is_active) {
        throw new Error('This country is already mapped to another Regional Center');
      }
      await CountryRcMapping.update(existing.id, {
        rc_id: rcId,
        country_id: countryId,
        updated_by: userId,
        is_active: true
      });
      const reactivated = await CountryRcMapping.findById(existing.id);
      await syncWscCountryRegionFromMapping(countryId);
      return reactivated;
    }

    const duplicate = await CountryRcMapping.findByRcAndCountry(rcId, countryId);
    if (duplicate) {
      throw new Error('This RC and Country mapping already exists');
    }

    try {
      const created = await CountryRcMapping.create({
        rc_id: rcId,
        country_id: countryId,
        is_active: true,
        created_by: userId
      });
      const createdRow = await CountryRcMapping.findById(created.id);
      await syncWscCountryRegionFromMapping(countryId);
      return createdRow;
    } catch (error) {
      if (error.code === '23505') {
        if (error.constraint === 'uq_country_rc_mapping_country') {
          throw new Error('This country is already mapped to another Regional Center');
        }
        throw new Error('This RC and Country mapping already exists');
      }
      throw error;
    }
  }

  async update(id, data, userId) {
    const existing = await CountryRcMapping.findById(id);
    if (!existing) {
      throw new Error('Mapping not found');
    }

    const rcId = Number(data.rcId);
    const countryId = Number(data.countryId);

    if (!rcId || !countryId) {
      throw new Error('Regional Center and Country are required');
    }

    const duplicateCountry = await CountryRcMapping.findByCountry(countryId, id);
    if (duplicateCountry) {
      throw new Error('This country is already mapped to another Regional Center');
    }

    const duplicate = await CountryRcMapping.findByRcAndCountry(rcId, countryId, id);
    if (duplicate) {
      throw new Error('This RC and Country mapping already exists');
    }

    try {
      await CountryRcMapping.update(id, {
        rc_id: rcId,
        country_id: countryId,
        updated_by: userId
      });
      const updatedRow = await CountryRcMapping.findById(id);
      await syncWscCountryRegionFromMapping(countryId);
      return updatedRow;
    } catch (error) {
      if (error.code === '23505') {
        if (error.constraint === 'uq_country_rc_mapping_country') {
          throw new Error('This country is already mapped to another Regional Center');
        }
        throw new Error('This RC and Country mapping already exists');
      }
      throw error;
    }
  }

  async delete(id, userId) {
    const existing = await CountryRcMapping.findById(id);
    if (!existing) {
      throw new Error('Mapping not found');
    }

    await CountryRcMapping.softDelete(id, userId);
    await syncWscCountryRegionFromMapping(existing.country_id);
    return true;
  }
}

export default new CountryRcMappingService();

