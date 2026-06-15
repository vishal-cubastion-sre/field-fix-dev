import { API_URL, request } from '../../../lib/api';
import { isSsoEnabled } from '../../../lib/authEntry';

export { isSsoEnabled };

/**
 * Exchange an active oauth2-proxy browser session for an app JWT (nginx auth_request + backend).
 * Same-origin only; uses cookies, not Bearer.
 */
export type AuthSessionResult = {
  token: string;
  user: any;
  permissions?: Array<{ moduleKey: string; moduleName: string; access: string }>;
  selectedRole?: string | null;
};

export async function trySsoSession(): Promise<AuthSessionResult | null> {
  if (!isSsoEnabled()) return null;
  const url = `${API_URL}/api/auth/sso-session`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.type === 'opaqueredirect') return null;
    if (res.status >= 300 && res.status < 400) return null;
    if (res.status === 0 || !res.ok) return null;
    return (await res.json()) as AuthSessionResult;
  } catch {
    clearTimeout(timer);
    return null;
  }
}

export const authService = {
  login: async (email: string, password: string) => {
    return await request<AuthSessionResult>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }, {
      redirectOn401: false,
    });
  },

  register: async (userData: any) => {
    return await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(userData),
    });
  },

  getMe: async () => {
    return await request('/api/auth/me');
  },

  getPermissions: async (roleCode: string | null = null) => {
    const url = roleCode 
      ? `/api/auth/me/permissions?roleCode=${roleCode}`
      : '/api/auth/me/permissions';
    return await request(url);
  },

  logout: () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('permissions');
  }
};

