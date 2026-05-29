import { request } from '../../../lib/api';

export const accessObjectService = {
  getAll: async (hierarchical: boolean = false) => {
    const url = hierarchical ? '/api/modules?hierarchical=true' : '/api/modules';
    return await request(url);
  },

  getByKey: async (key: string) => {
    return await request(`/api/modules/${key}`);
  },

  create: async (moduleData: any) => {
    return await request('/api/modules', {
      method: 'POST',
      body: JSON.stringify(moduleData),
    });
  },

  update: async (key: string, moduleData: any) => {
    return await request(`/api/modules/${key}`, {
      method: 'PUT',
      body: JSON.stringify(moduleData),
    });
  },

  delete: async (key: string) => {
    return await request(`/api/modules/${key}`, {
      method: 'DELETE',
    });
  }
};

