import { request } from '../../../lib/api';

const mapUserFromApi = (user: any) => {
  if (!user || typeof user !== 'object') return user;

  const rawId = user.id ?? user.user_id;
  const id =
    rawId !== undefined && rawId !== null && rawId !== ''
      ? typeof rawId === 'string'
        ? rawId.trim()
        : rawId
      : rawId;

  return {
    ...user,
    id,
    // Backend returns snake_case (`is_active`), UI reads camelCase (`isActive`).
    isActive: user.isActive ?? user.is_active ?? false,
    roleId: user.roleId ?? user.role_id ?? user.role?.id ?? user.roles?.[0]?.id ?? null,
    ssoId: user.ssoId ?? user.sso_id ?? null,
  };
};

export const userService = {
  getAll: async (filters: any = {}) => {
    const params = new URLSearchParams();
    
    if (filters.isActive !== undefined) {
      params.append('isActive', String(filters.isActive));
    }
    
    if (filters.roleId) {
      params.append('roleId', String(filters.roleId));
    }
    
    if (filters.search) {
      params.append('search', filters.search);
    }
    
    const queryString = params.toString();
    const url = queryString ? `/api/users?${queryString}` : '/api/users';
    const response = await request(url);
    return Array.isArray(response) ? response.map(mapUserFromApi) : response;
  },

  getById: async (id: number | string) => {
    const response = await request(`/api/users/${id}`);
    return mapUserFromApi(response);
  },

  create: async (userData: any) => {
    return await request('/api/users', {
      method: 'POST',
      body: JSON.stringify(userData),
    });
  },

  update: async (id: number | string, userData: any) => {
    return await request(`/api/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(userData),
    });
  },

  activate: async (id: number | string) => {
    return await request(`/api/users/${id}/activate`, {
      method: 'PATCH',
    });
  },

  deactivate: async (id: number | string) => {
    return await request(`/api/users/${id}/deactivate`, {
      method: 'PATCH',
    });
  },

  delete: async (id: number | string) => {
    return await request(`/api/users/${id}`, {
      method: 'DELETE',
    });
  },

  getUserRoles: async (id: number | string) => {
    return await request(`/api/users/${id}/roles`);
  },

  assignRole: async (userId: number | string, roleId: number | string) => {
    return await request(`/api/users/${userId}/roles`, {
      method: 'POST',
      body: JSON.stringify({ roleId }),
    });
  },

  removeRole: async (userId: number | string, roleId: number | string) => {
    return await request(`/api/users/${userId}/roles/${roleId}`, {
      method: 'DELETE',
    });
  },

  broadcastNotification: async (payload: {
    userIds: Array<number | string>;
    title: string;
    message: string;
    type?: string;
    /** Parsed valid emails; merged with filtered users on the server (unknown → English email only). */
    additionalEmails?: string[];
  }) => {
    return await request<{ sent: number }>('/api/users/broadcast-notification', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

