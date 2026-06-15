import { BlobServiceClient } from '@azure/storage-blob';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('D2sBlobStorage');

const D2S_CONN_ENV = 'AZURE_D2S_BLOB_CONNECTION_STRING';
const D2S_CONTAINER_ENV = 'AZURE_D2S_BLOB_CONTAINER';
const D2S_PREFIX_ENV = 'AZURE_D2S_BLOB_PREFIX';

/** @type {import('@azure/storage-blob').BlobServiceClient | null} */
let d2sBlobServiceClient = null;

function envVal(name, fallback = '') {
  const raw = process.env[name];
  if (raw == null || raw === '') return fallback;
  return String(raw).trim().replace(/^['"]|['"]$/g, '');
}

export function isD2sBlobConfigured() {
  return Boolean(envVal(D2S_CONN_ENV));
}

export function getD2sBlobContainerName() {
  return envVal(D2S_CONTAINER_ENV, 'd2s');
}

export function getD2sBlobPrefix() {
  const p = envVal(D2S_PREFIX_ENV, 'd2s/');
  return p.endsWith('/') ? p : `${p}/`;
}

function getD2sServiceClient() {
  if (!d2sBlobServiceClient) {
    const conn = envVal(D2S_CONN_ENV);
    if (!conn) {
      throw new Error('D2S blob storage is not configured (AZURE_D2S_BLOB_CONNECTION_STRING)');
    }
    d2sBlobServiceClient = BlobServiceClient.fromConnectionString(conn);
    log.info('D2S blob service client initialized');
  }
  return d2sBlobServiceClient;
}

function getD2sContainerClient() {
  return getD2sServiceClient().getContainerClient(getD2sBlobContainerName());
}

/**
 * List blobs under a prefix (flat, non-recursive into virtual folders).
 * @returns {Promise<Array<{ name: string, lastModified: Date, size: number }>>}
 */
export async function listD2sBlobsByPrefix(prefix = getD2sBlobPrefix()) {
  const container = getD2sContainerClient();
  const normalized = prefix.endsWith('/') ? prefix : `${prefix}/`;
  const out = [];

  for await (const item of container.listBlobsFlat({ prefix: normalized })) {
    if (!item.name || item.name.endsWith('/')) continue;
    out.push({
      name: item.name,
      lastModified: item.properties.lastModified ?? new Date(0),
      size: item.properties.contentLength ?? 0,
    });
  }
  return out;
}

/**
 * Pick latest blob whose name matches pattern (by lastModified, then name).
 */
export function findLatestBlobMatching(blobs, pattern) {
  const re = pattern instanceof RegExp ? pattern : new RegExp(pattern);
  const matches = blobs.filter((b) => re.test(b.name));
  if (matches.length === 0) return null;

  matches.sort((a, b) => {
    const t = b.lastModified.getTime() - a.lastModified.getTime();
    if (t !== 0) return t;
    return b.name.localeCompare(a.name);
  });
  return matches[0];
}

/** Default KPI file pattern under d2s/d2s/. */
export const D2S_KPI_BLOB_PATTERN = /FFP_KPI_Data_\d+\.xlsx$/i;

export async function findLatestKpiBlob() {
  const prefix = getD2sBlobPrefix();
  const blobs = await listD2sBlobsByPrefix(prefix);
  // Prefer current weekly drop under d2s/ (exclude archive folder d2s-old/).
  const active = blobs.filter(
    (b) => D2S_KPI_BLOB_PATTERN.test(b.name) && !/\/d2s-old\//i.test(b.name)
  );
  const latest = findLatestBlobMatching(
    active.length > 0 ? active : blobs,
    D2S_KPI_BLOB_PATTERN
  );
  if (!latest) {
    return null;
  }
  return {
    path: latest.name,
    lastModified: latest.lastModified,
    size: latest.size,
  };
}

export async function downloadD2sBlobToBuffer(blobPath) {
  const blockBlob = getD2sContainerClient().getBlockBlobClient(blobPath);
  return blockBlob.downloadToBuffer();
}
