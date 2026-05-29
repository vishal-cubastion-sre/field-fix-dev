import { request } from '../lib/api';

// Field name mappings for each master type
const fieldMappings: { [key: string]: any } = {
  region: {
    id: 'region_id',
    code: 'region_code',
    name: 'region_name'
  },
  regioncenter: {
    id: 'regioncenter_id',
    code: 'regioncenter_code',
    name: 'regioncenter_name'
  },
  countries: {
    id: 'country_id',
    code: 'country_code',
    name: 'country_name',
    isoId: 'country_iso_id'
  },
  model: {
    id: 'model_id',
    code: 'model_code',
    name: 'model_name'
  },
  smtype: {
    id: 'smtype_id',
    code: 'smtype_code',
    name: 'smtype_name'
  },
  aggregate: {
    id: 'aggregate_id',
    code: 'aggregate_code',
    name: 'aggregate_name'
  },
  subaggregate: {
    id: 'subaggregate_id',
    code: 'subaggregate_code',
    name: 'subaggregate_name',
    aggregateId: 'aggregate_id'
  },
  categories: {
    id: 'category_id',
    code: 'category_code',
    name: 'category_name',
    applicableBusiness: 'applicable_business'
  }
};

export const masterService = {
  // Get field mappings for a master type
  getFieldMappings: (type: string) => {
    return fieldMappings[type] || {};
  },

  // Normalize data from API response to frontend format
  normalizeRecord: (type: string, record: any) => {
    const mappings = fieldMappings[type];
    if (!mappings) return record;

    const normalized: any = {
      id: record[mappings.id],
      code: record[mappings.code],
      name: record[mappings.name],
      isActive: record.is_active,
      createdAt: record.created_at,
      updatedAt: record.updated_at
    };

    if (mappings.isoId && record[mappings.isoId] !== undefined) {
      normalized.isoId = record[mappings.isoId];
    }

    if (mappings.aggregateId && record[mappings.aggregateId] !== undefined) {
      normalized.aggregateId = record[mappings.aggregateId];
      normalized.aggregateName = record.aggregate_name;
    }

    if (mappings.applicableBusiness && record[mappings.applicableBusiness] !== undefined) {
      normalized.applicableBusiness = record[mappings.applicableBusiness];
    }

    return normalized;
  },

  // Denormalize data from frontend format to API format
  denormalizeRecord: (type: string, data: any) => {
    const mappings = fieldMappings[type];
    if (!mappings) return data;

    const denormalized: any = {
      [mappings.name]: data.name,
      is_active: data.isActive !== undefined ? data.isActive : 1
    };

    if (mappings.isoId && data.isoId !== undefined) {
      denormalized[mappings.isoId] = data.isoId;
    }

    if (mappings.aggregateId && data.aggregateId !== undefined) {
      denormalized[mappings.aggregateId] = data.aggregateId;
    }

    if (mappings.applicableBusiness && data.applicableBusiness !== undefined) {
      denormalized[mappings.applicableBusiness] = data.applicableBusiness;
    }

    return denormalized;
  },

  getAll: async (type: string, filters: any = {}) => {
    const params = new URLSearchParams();
    
    if (filters.isActive !== undefined) {
      params.append('isActive', String(filters.isActive));
    }
    
    if (filters.search) {
      params.append('search', filters.search);
    }
    
    const queryString = params.toString();
    const url = queryString ? `/api/masters/${type}?${queryString}` : `/api/masters/${type}`;
    const response = await request<any[]>(url);
    
    // Normalize all records
    return response.map((record: any) => masterService.normalizeRecord(type, record));
  },

  getById: async (type: string, id: number | string) => {
    const response = await request<any>(`/api/masters/${type}/${id}`);
    return masterService.normalizeRecord(type, response);
  },

  create: async (type: string, data: any) => {
    const denormalized = masterService.denormalizeRecord(type, data);
    const response = await request<any>(`/api/masters/${type}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(denormalized),
    });
    return masterService.normalizeRecord(type, response);
  },

  update: async (type: string, id: number | string, data: any) => {
    const denormalized = masterService.denormalizeRecord(type, data);
    const response = await request<any>(`/api/masters/${type}/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(denormalized),
    });
    return masterService.normalizeRecord(type, response);
  },

  delete: async (type: string, id: number | string) => {
    return await request<any>(`/api/masters/${type}/${id}`, {
      method: 'DELETE',
    });
  },

  /**
   * Get countries mapped to the given region names (from country_rc_mapping in DB (backend table name)).
   * Returns array of { country_id, country_code, country_name }.
   */
  getCountriesByRegions: async (regionNames: string[]): Promise<{ country_id: number; country_code: string; country_name: string }[]> => {
    if (!regionNames || regionNames.length === 0) return [];
    const params = new URLSearchParams();
    regionNames.forEach((r) => params.append('regions', r));
    return await request<any[]>(`/api/masters/countries-by-regions?${params.toString()}`);
  },
};

