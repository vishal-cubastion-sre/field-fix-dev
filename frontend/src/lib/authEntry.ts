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

/** True when SSO is enabled (runtime config.js or Vite env). */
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

function pathPrefix(): string {
  return (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
}

/**
 * React Router path for the client-side login screen.
 * When SSO is on, use `/` — `/login` is the OIDC callback in nginx, not a SPA route.
 */
export function authEntryRoute(): string {
  return isSsoEnabled() ? '/' : '/login';
}

/** Full browser path for redirects (window.location.assign). */
export function authEntryBrowserPath(): string {
  const base = pathPrefix();
  if (isSsoEnabled()) {
    return base ? `${base}/` : '/';
  }
  return base ? `${base}/login` : '/login';
}

/** Whether the user is already on the client login screen (avoid redirect loops). */
export function isAuthEntryPage(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname;
  const base = pathPrefix();
  if (isSsoEnabled()) {
    const home = base || '/';
    return pathname === home || pathname === `${home}/`;
  }
  const login = base ? `${base}/login` : '/login';
  return pathname === login;
}
