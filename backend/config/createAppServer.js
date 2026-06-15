import fs from 'fs';
import https from 'node:https';

function readTlsFile(path, label) {
  try {
    return fs.readFileSync(path);
  } catch (err) {
    const e = new Error(`Failed to read ${label} at ${path}`);
    e.cause = err;
    throw e;
  }
}

/**
 * True when TLS is expected at ingress/nginx and this process may listen on HTTP
 * inside the cluster (default in production when no pod TLS certs are configured).
 */
export function isTlsTerminatedAtProxy() {
  const raw = process.env.TLS_TERMINATED_AT_PROXY?.trim().toLowerCase();
  if (raw === 'true' || raw === '1' || raw === 'yes') return true;
  if (raw === 'false' || raw === '0' || raw === 'no') return false;
  return process.env.NODE_ENV === 'production';
}

/**
 * Cleartext HTTP is only used for local dev/test or in-cluster listeners behind ingress TLS.
 */
export function isCleartextHttpPermitted() {
  const nodeEnv = process.env.NODE_ENV;
  if (nodeEnv === 'development' || nodeEnv === 'test') return true;
  return isTlsTerminatedAtProxy();
}

/**
 * Create an HTTP or HTTPS server for the Express app.
 *
 * - Set TLS_KEY_FILE + TLS_CERT_FILE for direct HTTPS (recommended when exposed without a proxy).
 * - Otherwise set TLS_TERMINATED_AT_PROXY=true (default in production) when ingress/nginx terminates TLS.
 *
 * @param {import('express').Express} app
 * @returns {Promise<{ server: import('node:http').Server | import('node:https').Server, protocol: 'http' | 'https' }>}
 */
export async function createAppServer(app) {
  const keyFile = process.env.TLS_KEY_FILE?.trim();
  const certFile = process.env.TLS_CERT_FILE?.trim();

  if (keyFile && certFile) {
    const tlsOptions = {
      key: readTlsFile(keyFile, 'TLS_KEY_FILE'),
      cert: readTlsFile(certFile, 'TLS_CERT_FILE'),
    };
    const caFile = process.env.TLS_CA_FILE?.trim();
    if (caFile) {
      tlsOptions.ca = readTlsFile(caFile, 'TLS_CA_FILE');
    }
    return { server: https.createServer(tlsOptions, app), protocol: 'https' };
  }

  if (!isCleartextHttpPermitted()) {
    throw new Error(
      'Production requires TLS: set TLS_KEY_FILE and TLS_CERT_FILE, or TLS_TERMINATED_AT_PROXY=true when HTTPS is handled by ingress/nginx.',
    );
  }

  const { createCleartextHttpServer } = await import('./cleartextHttpServer.js');
  return { server: createCleartextHttpServer(app), protocol: 'http' };
}
