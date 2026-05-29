import { request } from '../lib/api';

const normalizeMapping = (record) => ({
  id: record.id,
  roId: record.rc_id,
  countryId: record.country_id,
  regionalOfficeName: record.regioncenter_name,
  countryName: record.country_name,
  isActive: record.is_active
});

export const countryRoMappingService = {
  getAll: async (filters = {}) => {
    const params = new URLSearchParams();

    if (filters.isActive !== undefined) {
      params.append('isActive', String(filters.isActive));
    }
    if (filters.search) {
      params.append('search', filters.search);
    }
    if (filters.sortBy) {
      params.append('sortBy', filters.sortBy);
    }
    if (filters.sortOrder) {
      params.append('sortOrder', filters.sortOrder);
    }

    const queryString = params.toString();
    const url = queryString ? `/api/country-rc-mappings?${queryString}` : '/api/country-rc-mappings';
    const response = await request(url);
    return response.map(normalizeMapping);
  },

  getDropdownData: async () => {
    return await request('/api/country-rc-mappings/dropdowns');
  },

  create: async (data) => {
    const response = await request('/api/country-rc-mappings', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    return normalizeMapping(response);
  },

  update: async (id, data) => {
    const response = await request(`/api/country-rc-mappings/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
    return normalizeMapping(response);
  },

  delete: async (id) => {
    return await request(`/api/country-rc-mappings/${id}`, {
      method: 'DELETE'
    });
  }
};

