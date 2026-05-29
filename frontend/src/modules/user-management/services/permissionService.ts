import { request } from '../../../lib/api';

export const permissionService = {
  getMatrix: async () => {
    return await request('/api/permissions', undefined, { showGlobalLoader: false });
  },

  getByRole: async (roleId: number | string) => {
    return await request(`/api/permissions/role/${roleId}`);
  },

  bulkUpdate: async (permissions: any[]) => {
    return await request('/api/permissions', {
      method: 'POST',
      body: JSON.stringify({ permissions }),
    });
  },

  update: async (id: number | string, permissionData: any) => {
    return await request(`/api/permissions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(permissionData),
    });
  }
};

