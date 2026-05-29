import { request } from '../../../lib/api';

export const roleService = {
  getAll: async () => {
    return await request('/api/roles');
  },

  getById: async (id: number | string) => {
    return await request(`/api/roles/${id}`);
  },

  create: async (roleData: any) => {
    return await request('/api/roles', {
      method: 'POST',
      body: JSON.stringify(roleData),
    });
  },

  update: async (id: number | string, roleData: any) => {
    return await request(`/api/roles/${id}`, {
      method: 'PUT',
      body: JSON.stringify(roleData),
    });
  },

  delete: async (id: number | string) => {
    return await request(`/api/roles/${id}`, {
      method: 'DELETE',
    });
  }
};

