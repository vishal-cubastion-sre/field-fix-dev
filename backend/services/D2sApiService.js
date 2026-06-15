import { createLogger } from '../utils/logger.js';
import { d2sFetch, normalizeD2sFetchError } from '../utils/d2sHttps.js';
import { buildD2sFfpRequest } from './d2s/D2sSubmissionMapper.js';

const log = createLogger('D2sApiService');

const TOKEN_MAX_AGE_MS = 55 * 60 * 1000;

/** Trim dotenv values; strip optional surrounding quotes from .env entries. */
function envVal(name) {
  const raw = process.env[name];
  if (raw == null) return '';
  return String(raw).trim().replace(/^['"]|['"]$/g, '');
}

/** @type {{ token: string | null, expiresAt: number }} */
let tokenCache = { token: null, expiresAt: 0 };

/** @type {Promise<string> | null} */
let tokenPromise = null;

export function clearD2sTokenCache() {
  tokenCache = { token: null, expiresAt: 0 };
  tokenPromise = null;
}

export function d2sApiEnabled() {
  const flag = envVal('D2S_API_ENABLED').toLowerCase();
  if (flag === 'false' || flag === '0') return false;
  if (flag === 'true' || flag === '1') return true;
  return Boolean(envVal('D2S_API_URL') && envVal('D2S_CLIENT_ID') && envVal('D2S_CLIENT_SECRET'));
}

function getApiUrl() {
  const url = envVal('D2S_API_URL');
  if (!url) {
    const err = new Error('D2S API URL is not configured (D2S_API_URL)');
    err.statusCode = 503;
    throw err;
  }
  return url;
}

/**
 * Derive SAP BTP OAuth token URL from CPI runtime host when not explicitly set.
 * e.g. fuso-integrationsuite-dev-nzag5opx.it-cpi006-rt.cfapps.jp10... →
 *      fuso-integrationsuite-dev-nzag5opx.authentication.jp10.hana.ondemand.com/oauth/token
 */
export function deriveOAuthTokenUrl(apiUrl) {
  try {
    const u = new URL(apiUrl);
    const subaccount = u.hostname.split('.')[0];
    if (!subaccount) return null;
    return `https://${subaccount}.authentication.jp10.hana.ondemand.com/oauth/token`;
  } catch {
    return null;
  }
}

function getOAuthTokenUrl() {
  const explicit = envVal('D2S_OAUTH_TOKEN_URL');
  if (explicit) return explicit;
  const derived = deriveOAuthTokenUrl(getApiUrl());
  if (!derived) {
    const err = new Error('D2S OAuth token URL is not configured (D2S_OAUTH_TOKEN_URL)');
    err.statusCode = 503;
    throw err;
  }
  return derived;
}

function tokenLooksFresh() {
  return Boolean(tokenCache.token) && Date.now() < tokenCache.expiresAt - 30_000;
}

async function fetchOAuthToken() {
  if (process.env.D2S_TEST_BYPASS_AUTH === '1') {
    return 'test-d2s-token';
  }

  const clientId = envVal('D2S_CLIENT_ID');
  const clientSecret = envVal('D2S_CLIENT_SECRET');
  if (!clientId || !clientSecret) {
    const err = new Error('D2S API credentials are not configured (D2S_CLIENT_ID / D2S_CLIENT_SECRET)');
    err.statusCode = 503;
    throw err;
  }

  const tokenUrl = getOAuthTokenUrl();
  const body = new URLSearchParams({ grant_type: 'client_credentials' });
  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

  log.info('Requesting D2S OAuth token', { tokenUrl });

  // SAP BTP typically expects client credentials via HTTP Basic; fall back to form body.
  let res = await d2sFetch(tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${basicAuth}`,
    },
    body,
  });

  if (!res.ok && (res.status === 401 || res.status === 400)) {
    const fallbackBody = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    });
    res = await d2sFetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: fallbackBody,
    });
  }

  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    const err = new Error(`D2S OAuth returned non-JSON (${res.status}): ${text.slice(0, 300)}`);
    err.statusCode = res.status;
    throw err;
  }

  if (!res.ok) {
    const msg = data.error_description || data.error || `D2S OAuth HTTP ${res.status}`;
    const err = new Error(msg);
    err.statusCode = res.status;
    throw err;
  }

  const accessToken = data.access_token;
  if (!accessToken) {
    const err = new Error('D2S OAuth response did not include access_token');
    err.statusCode = 502;
    throw err;
  }

  const expiresIn = Number(data.expires_in) || 3600;
  tokenCache = {
    token: accessToken,
    expiresAt: Date.now() + Math.min(expiresIn, 3600) * 1000,
  };
  if (tokenCache.expiresAt - Date.now() > TOKEN_MAX_AGE_MS) {
    tokenCache.expiresAt = Date.now() + TOKEN_MAX_AGE_MS;
  }

  return accessToken;
}

export async function ensureD2sAccessToken({ force = false } = {}) {
  if (process.env.D2S_TEST_BYPASS_AUTH === '1') {
    return 'test-d2s-token';
  }

  if (!force && tokenLooksFresh()) {
    return tokenCache.token;
  }

  if (!tokenPromise || force) {
    tokenPromise = fetchOAuthToken().catch((err) => {
      tokenPromise = null;
      throw err;
    });
  }
  return tokenPromise;
}

async function parseJsonResponse(res) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    const err = new Error(`D2S API returned non-JSON (${res.status}): ${text.slice(0, 500)}`);
    err.statusCode = res.status;
    err.rawBody = text;
    throw err;
  }
}

function extractD2sResponseRoot(responseBody) {
  return responseBody?.FFP_RESPONSE ?? responseBody?.FFP_REQUEST ?? responseBody;
}

function extractD2sReference(responseBody, requestBody) {
  const root = extractD2sResponseRoot(responseBody);
  const reqId =
    root?.requestMeta?.requestId ||
    requestBody?.FFP_REQUEST?.requestMeta?.requestId;
  if (reqId) return String(reqId);
  return `D2S-${Date.now()}`;
}

function collectD2sPayloadSections(root) {
  if (!root || typeof root !== 'object') return [];
  const sections = [];
  const bom = root.bomData ?? root.bom_data;
  const material = root.materialMasterData ?? root.material_master_data;
  if (Array.isArray(bom)) sections.push(...bom);
  else if (bom && typeof bom === 'object') sections.push(bom);
  if (Array.isArray(material)) sections.push(...material);
  else if (material && typeof material === 'object') sections.push(material);
  return sections;
}

function collectD2sSections(root, primaryKey, legacyKey) {
  if (!root || typeof root !== 'object') return [];
  const data = root[primaryKey] ?? root[legacyKey];
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object') return [data];
  return [];
}

function sectionHasFailure(section) {
  const status = section?.Status ?? section?.status;
  const statusStr = status != null ? String(status).trim() : '';
  return Boolean(statusStr && rowStatusIndicatesFailure(statusStr));
}

function sectionHasSuccess(section) {
  const status = section?.Status ?? section?.status;
  const statusStr = status != null ? String(status).trim() : '';
  return Boolean(statusStr && D2S_SUCCESS_STATUS.test(statusStr));
}

function formatD2sFailureForUser(failures) {
  const joined = failures.join('; ');
  if (/invalid date/i.test(joined)) {
    return (
      `${joined}. SAP often returns "Invalid date" for BOM rows when the child part is not valid in plant 5758 ` +
      '(or BOM customizing is missing), not because the valid-from field format is wrong. ' +
      'Verify the child part exists in SAP D2S UAT or contact the D2S integration team.'
    );
  }
  return joined;
}

function uatPartialMaterialSyncAllowed(root) {
  if (process.env.D2S_UAT_ALLOW_PARTIAL_SYNC !== 'true') return false;
  const bomSections = collectD2sSections(root, 'bomData', 'bom_data');
  const materialSections = collectD2sSections(root, 'materialMasterData', 'material_master_data');
  const bomFailures = bomSections.filter(sectionHasFailure);
  const materialFailures = materialSections.filter(sectionHasFailure);
  const materialSuccesses = materialSections.filter(sectionHasSuccess);
  if (bomFailures.length === 0 || materialFailures.length > 0) return false;
  // Material created in this response, or omitted because it already exists in SAP.
  return materialSections.length === 0 || materialSuccesses.length > 0;
}

function extractTopLevelStatus(responseBody) {
  const root = extractD2sResponseRoot(responseBody);
  const status = root?.Status ?? root?.status;
  const message = root?.Message ?? root?.message;
  return {
    root,
    status: status != null ? String(status).trim() : '',
    message: message != null ? String(message).trim() : '',
  };
}

const D2S_SUCCESS_STATUS = /^ok|success|s$/i;
const D2S_FAILURE_STATUS = /^error|fail|failure|invalid|rejected/i;

function rowStatusIndicatesFailure(status) {
  if (!status) return false;
  if (D2S_SUCCESS_STATUS.test(status)) return false;
  return D2S_FAILURE_STATUS.test(status) || !D2S_SUCCESS_STATUS.test(status);
}

function collectNestedD2sFailures(root) {
  const failures = [];
  for (const section of collectD2sPayloadSections(root)) {
    const status = section?.Status ?? section?.status;
    const statusStr = status != null ? String(status).trim() : '';
    const message = section?.Message ?? section?.message;
    const messageStr = message != null ? String(message).trim() : '';
    if (statusStr && rowStatusIndicatesFailure(statusStr)) {
      failures.push(messageStr || `D2S row returned status: ${statusStr}`);
    }
  }
  return failures;
}

function evaluateD2sSyncOutcome(responseBody, httpOk) {
  const { root, status, message } = extractTopLevelStatus(responseBody);
  if (!httpOk) {
    return { failureReason: message || 'D2S API request failed' };
  }

  const nestedFailures = collectNestedD2sFailures(root);
  if (nestedFailures.length > 0) {
    if (uatPartialMaterialSyncAllowed(root)) {
      const bomFailures = collectD2sSections(root, 'bomData', 'bom_data').filter(sectionHasFailure);
      log.warn('D2S UAT partial sync accepted (material master OK, BOM failed)', {
        bomErrors: bomFailures.map((s) => s?.Message ?? s?.message).filter(Boolean),
      });
      return {
        failureReason: null,
        partial: true,
        warnings: bomFailures.map((s) => String(s?.Message ?? s?.message ?? 'BOM sync failed').trim()),
      };
    }
    return { failureReason: formatD2sFailureForUser(nestedFailures.slice(0, 3)) };
  }

  if (status && rowStatusIndicatesFailure(status)) {
    return { failureReason: message || `D2S returned status: ${status}` };
  }

  if (!status || D2S_SUCCESS_STATUS.test(status)) {
    return { failureReason: null };
  }

  return { failureReason: message || `D2S returned status: ${status}` };
}

function responseIndicatesFailure(responseBody, httpOk) {
  return evaluateD2sSyncOutcome(responseBody, httpOk).failureReason;
}

/** @internal Exported for unit tests */
export {
  responseIndicatesFailure,
  evaluateD2sSyncOutcome,
  extractTopLevelStatus,
  extractD2sResponseRoot,
};

/**
 * POST FFP_REQUEST payload to the configured D2S CPI endpoint.
 */
export async function postD2sPayload(body, { retriedAuth = false } = {}) {
  const url = getApiUrl();
  const timeoutMs = Number(process.env.D2S_API_TIMEOUT_MS) || 120_000;

  // Get credentials for Basic Auth
  const username = envVal('D2S_USERNAME');
  const password = envVal('D2S_PASSWORD');
  
  if (!username || !password) {
    const err = new Error('D2S credentials not configured (D2S_USERNAME / D2S_PASSWORD)');
    err.statusCode = 503;
    throw err;
  }

  const basicAuth = Buffer.from(`${username}:${password}`).toString('base64');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await d2sFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Basic ${basicAuth}`,  // <-- Use Basic Auth instead
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const data = await parseJsonResponse(res);

    const syncOutcome = evaluateD2sSyncOutcome(data, res.ok);
    if (syncOutcome.failureReason) {
      const err = new Error(syncOutcome.failureReason);
      err.statusCode = res.ok ? 502 : res.status || 502;
      err.d2sResponse = data;
      throw err;
    }

    return {
      response: data,
      d2s_reference: extractD2sReference(data, body),
      partial: syncOutcome.partial === true,
      warnings: syncOutcome.warnings ?? [],
    };
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error('D2S API connection timeout - please retry');
      timeoutErr.statusCode = 504;
      throw timeoutErr;
    }
    if (err.statusCode) throw err;
    throw normalizeD2sFetchError(err, 'upload');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Upload preview data to D2S using the exact FFP_REQUEST contract.
 */
export async function uploadPreviewToD2s(preview, options = {}) {
  if (!d2sApiEnabled()) {
    const err = new Error('D2S API is not configured (set D2S_API_ENABLED=true and credentials)');
    err.statusCode = 503;
    throw err;
  }

  const body = buildD2sFfpRequest(preview, options);
  log.info('D2S upload', {
    cftNumber: body.FFP_REQUEST.cftNumber,
    bomRows: body.FFP_REQUEST.bomData.length,
    materialRows: body.FFP_REQUEST.materialMasterData.length,
    requestId: body.FFP_REQUEST.requestMeta.requestId,
  });

  const result = await postD2sPayload(body);
  return {
    success: true,
    partial: result.partial === true,
    warnings: result.warnings ?? [],
    d2s_reference: result.d2s_reference,
    synced_at: new Date().toISOString(),
    request_id: body.FFP_REQUEST.requestMeta.requestId,
    d2s_response: result.response,
    records_synced: {
      bom: body.FFP_REQUEST.bomData.length,
      material_master: body.FFP_REQUEST.materialMasterData.length,
    },
  };
}

export function isD2sApiConfigured() {
  return d2sApiEnabled();
}
