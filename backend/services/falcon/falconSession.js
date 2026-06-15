import { createLogger } from '../../utils/logger.js';

const log = createLogger('FalconSession');

/** @type {Record<string, string>} */
let cookieJar = {};
/** @type {Promise<void> | null} */
let loginPromise = null;
let sessionEstablishedAt = 0;

const SESSION_MAX_AGE_MS = 25 * 60 * 1000;

function getBaseUrl() {
  const base = (process.env.FALCON_API_BASE_URL || 'https://test2-falcon.mitsubishi-fuso.com').trim();
  return base.replace(/\/+$/, '');
}

function parseSetCookieHeader(setCookie) {
  const out = {};
  if (!setCookie) return out;
  const chunks = Array.isArray(setCookie)
    ? setCookie
    : String(setCookie)
        .split(/,(?=[^;,]+?=)/)
        .map((s) => s.trim())
        .filter(Boolean);
  for (const chunk of chunks) {
    const part = chunk.split(';')[0];
    const eq = part.indexOf('=');
    if (eq > 0) out[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  return out;
}

function mergeResponseCookies(res) {
  if (!res?.headers) return;
  if (typeof res.headers.getSetCookie === 'function') {
    for (const c of res.headers.getSetCookie()) {
      Object.assign(cookieJar, parseSetCookieHeader(c));
    }
    return;
  }
  const raw = res.headers.get?.('set-cookie');
  if (raw) Object.assign(cookieJar, parseSetCookieHeader(raw));
}

export function getFalconCookieHeader() {
  return Object.entries(cookieJar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

export function clearFalconSession() {
  cookieJar = {};
  loginPromise = null;
  sessionEstablishedAt = 0;
}

function sessionLooksFresh() {
  return (
    Boolean(cookieJar.JSESSIONID) &&
    sessionEstablishedAt > 0 &&
    Date.now() - sessionEstablishedAt < SESSION_MAX_AGE_MS
  );
}

async function fetchWithCookies(url, options = {}) {
  const headers = {
    ...(options.headers || {}),
    ...(Object.keys(cookieJar).length ? { Cookie: getFalconCookieHeader() } : {}),
  };
  const res = await fetch(url, { ...options, headers, redirect: 'manual' });
  mergeResponseCookies(res);
  return res;
}

function resolveUrl(base, location) {
  if (!location) return null;
  if (location.startsWith('http://') || location.startsWith('https://')) return location;
  return `${base}${location.startsWith('/') ? location : `/${location}`}`;
}

async function followRedirects(res, base, maxHops = 8) {
  let current = res;
  for (let hop = 0; hop < maxHops; hop += 1) {
    if (current.status < 300 || current.status >= 400) return current;
    const nextUrl = resolveUrl(base, current.headers.get('location'));
    if (!nextUrl) return current;
    if (/redirectToLogin|login\.action/i.test(nextUrl)) {
      const err = new Error('Falcon session expired or login failed');
      err.statusCode = 401;
      throw err;
    }
    current = await fetchWithCookies(nextUrl);
  }
  return current;
}

/**
 * Establish a Falcon web session (JSESSIONID) via the standard login form.
 * UAT REST endpoints require this; HTTP Basic alone returns the HTML login page.
 */
export async function loginToFalcon() {
  const base = getBaseUrl();
  const user = process.env.FALCON_API_USERNAME || '';
  const pass = process.env.FALCON_API_PASSWORD || '';
  if (!user || !pass) {
    const err = new Error('Falcon API credentials are not configured (FALCON_API_USERNAME / FALCON_API_PASSWORD)');
    err.statusCode = 503;
    throw err;
  }

  cookieJar = {};
  const loginPageRes = await fetchWithCookies(`${base}/login.action`);
  if (loginPageRes.status >= 400) {
    const err = new Error(`Falcon login page HTTP ${loginPageRes.status}`);
    err.statusCode = loginPageRes.status;
    throw err;
  }
  const html = await loginPageRes.text();
  const actionMatch = html.match(/action="([^"]*authenticateUser[^"]*)"/i);
  const authUrl = actionMatch
    ? resolveUrl(base, actionMatch[1])
    : `${base}/authenticateUser`;

  const body = new URLSearchParams({
    j_username: user,
    j_password: pass,
    'twms.security.authn.usePasswordBasedAuthentication': 'true',
  });

  const authRes = await fetchWithCookies(authUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  const afterAuth = await followRedirects(authRes, base);
  if (afterAuth.status >= 400) {
    const err = new Error(`Falcon authentication failed (HTTP ${afterAuth.status})`);
    err.statusCode = afterAuth.status;
    throw err;
  }
  if (!cookieJar.JSESSIONID) {
    const err = new Error('Falcon authentication did not return a session cookie');
    err.statusCode = 401;
    throw err;
  }

  sessionEstablishedAt = Date.now();
  log.info('Falcon session established');
}

export async function ensureFalconSession({ force = false } = {}) {
  if (process.env.FALCON_TEST_BYPASS_SESSION === '1') {
    cookieJar = { JSESSIONID: 'test-session' };
    sessionEstablishedAt = Date.now();
    return;
  }

  if (!force && sessionLooksFresh()) return;

  if (!loginPromise || force) {
    loginPromise = loginToFalcon().catch((err) => {
      loginPromise = null;
      sessionEstablishedAt = 0;
      throw err;
    });
  }
  await loginPromise;
}

export async function falconAuthenticatedFetch(url, options = {}) {
  await ensureFalconSession();
  if (process.env.FALCON_TEST_BYPASS_SESSION === '1') {
    return fetch(url, {
      ...options,
      headers: {
        ...(options.headers || {}),
        Cookie: getFalconCookieHeader(),
      },
    });
  }
  let res = await fetchWithCookies(url, options);
  const contentType = res.headers?.get?.('content-type') || '';
  const isLoginRedirect =
    (res.status >= 300 &&
      res.status < 400 &&
      /login/i.test(res.headers?.get?.('location') || '')) ||
    (res.status === 200 && contentType.includes('text/html'));

  if (isLoginRedirect) {
    clearFalconSession();
    await ensureFalconSession({ force: true });
    res = await fetchWithCookies(url, options);
  }
  return res;
}
