import fs from 'fs';
import http from 'http';
import https from 'https';

/** @type {import('https').Agent | undefined} */
let httpsAgent;

function envVal(name) {
  const raw = process.env[name];
  if (raw == null) return '';
  return String(raw).trim().replace(/^['"]|['"]$/g, '');
}

function tlsInsecureEnabled() {
  const v = envVal('D2S_TLS_INSECURE').toLowerCase();
  return v === 'true' || v === '1';
}

function needsCustomTls() {
  return tlsInsecureEnabled() || Boolean(envVal('D2S_CA_CERT_PATH'));
}

function getHttpsAgent() {
  if (httpsAgent !== undefined) return httpsAgent;

  const insecure = tlsInsecureEnabled();
  const caPath = envVal('D2S_CA_CERT_PATH');
  if (!insecure && !caPath) {
    httpsAgent = undefined;
    return httpsAgent;
  }

  const opts = {};
  if (insecure) opts.rejectUnauthorized = false;
  if (caPath) opts.ca = fs.readFileSync(caPath);
  httpsAgent = new https.Agent(opts);
  return httpsAgent;
}

/** Reset cached agent (tests). */
export function resetD2sHttpsDispatcher() {
  httpsAgent = undefined;
}

function nodeRequest(url, options = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const isHttps = u.protocol === 'https:';
    const lib = isHttps ? https : http;
    const headers = { ...(options.headers || {}) };
    let body = options.body;
    if (body instanceof URLSearchParams) {
      body = body.toString();
    }
    if (body != null && !headers['Content-Length'] && !headers['content-length']) {
      const len = Buffer.isBuffer(body) ? body.length : Buffer.byteLength(String(body));
      headers['Content-Length'] = String(len);
    }

    const req = lib.request(
      {
        protocol: u.protocol,
        hostname: u.hostname,
        port: u.port || (isHttps ? 443 : 80),
        path: `${u.pathname}${u.search}`,
        method: options.method || 'GET',
        headers,
        agent: isHttps ? getHttpsAgent() : undefined,
        signal: options.signal,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 300,
            status: res.statusCode,
            headers: {
              get: (name) => res.headers[String(name).toLowerCase()] ?? null,
            },
            text: async () => text,
          });
        });
      }
    );

    req.on('error', reject);
    if (options.signal) {
      options.signal.addEventListener('abort', () => {
        req.destroy();
        reject(new DOMException('The operation was aborted.', 'AbortError'));
      });
    }
    if (body != null) req.write(body);
    req.end();
  });
}

/**
 * fetch() for D2S/SAP CPI with optional corporate CA or dev TLS bypass.
 */
export async function d2sFetch(url, options = {}) {
  try {
    if (needsCustomTls()) {
      return await nodeRequest(url, options);
    }
    return await fetch(url, options);
  } catch (err) {
    throw normalizeD2sFetchError(err);
  }
}

export function normalizeD2sFetchError(err, context = 'request') {
  const cause = err?.cause || err;
  const code = cause?.code || err?.code || '';
  const msg = cause?.message || err?.message || 'fetch failed';

  if (code === 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY' || /certificate/i.test(msg)) {
    const e = new Error(
      'D2S TLS certificate validation failed. For local dev set D2S_TLS_INSECURE=true in backend/.env, or set D2S_CA_CERT_PATH / NODE_EXTRA_CA_CERTS to your corporate root CA.'
    );
    e.statusCode = 503;
    e.causeCode = code;
    return e;
  }

  const e = new Error(`D2S ${context} failed: ${msg}`);
  e.statusCode = 503;
  if (code) e.causeCode = code;
  return e;
}
