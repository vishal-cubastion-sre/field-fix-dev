import { request } from '../../../lib/api';

export const apiRegistryService = {
  getAll: async (filters: any = {}) => {
    const params = new URLSearchParams();
    
    if (filters.method) {
      params.append('method', filters.method);
    }
    
    if (filters.moduleKey) {
      params.append('moduleKey', filters.moduleKey);
    }
    
    if (filters.search) {
      params.append('search', filters.search);
    }
    
    const queryString = params.toString();
    const url = queryString ? `/api/api-registry?${queryString}` : '/api/api-registry';
    return await request(url, undefined, { showGlobalLoader: false });
  },

  getById: async (id: number | string) => {
    return await request(`/api/api-registry/${id}`);
  },

  create: async (apiData: any) => {
    return await request('/api/api-registry', {
      method: 'POST',
      body: JSON.stringify(apiData),
    });
  },

  update: async (id: number | string, apiData: any) => {
    return await request(`/api/api-registry/${id}`, {
      method: 'PUT',
      body: JSON.stringify(apiData),
    });
  },

  delete: async (id: number | string) => {
    return await request(`/api/api-registry/${id}`, {
      method: 'DELETE',
    });
  }
};

