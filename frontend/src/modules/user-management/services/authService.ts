import { API_URL, request } from '../../../lib/api';

type EnvRecord = { VITE_SSO_ENABLED?: string };

function parseSsoFlag(raw: unknown): boolean | null {
  if (raw == null || raw === '') return null;
  const s = String(raw).trim();
  if (s.startsWith('${')) return null;
  const lower = s.toLowerCase();
  if (lower === 'true') return true;
  if (lower === 'false') return false;
  return null;
}

/**
 * SSO is on only when explicitly true (Helm `SSO_ENABLED`, baked into config.js as `VITE_SSO_ENABLED`, or `VITE_SSO_ENABLED` at build/dev).
 * In dev, if unset, falls back to `VITE_ENABLE_SSO !== 'false'` so local proxy-less dev still works.
 * In production builds, if unset, SSO is off.
 */
export function isSsoEnabled(): boolean {
  const w =
    typeof window !== 'undefined'
      ? (window as unknown as { _env_?: EnvRecord })._env_?.VITE_SSO_ENABLED
      : undefined;
  const fromWindow = parseSsoFlag(w);
  if (fromWindow !== null) return fromWindow;
  const fromVite = parseSsoFlag(import.meta.env.VITE_SSO_ENABLED);
  if (fromVite !== null) return fromVite;
  if (import.meta.env.DEV) {
    return import.meta.env.VITE_ENABLE_SSO !== 'false';
  }
  return false;
}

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
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'include',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/json' },
  });
  if (res.type === 'opaqueredirect') return null;
  if (res.status >= 300 && res.status < 400) return null;
  if (res.status === 0 || !res.ok) return null;
  return (await res.json()) as AuthSessionResult;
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

