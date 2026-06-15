import '../crypto-polyfill.js';
import path from 'path';
import { BlobServiceClient } from '@azure/storage-blob';
import { DefaultAzureCredential } from '@azure/identity';
import { pipeline } from 'node:stream/promises';
import { createLogger, azureErrorMeta } from '../utils/logger.js';

const log = createLogger('AzureBlobStorage');

/** Optional — local/dev fallback only; production uses managed identity. */
const CONNECTION_ENV = 'AZURE_NOTIFICATION_BLOB_CONNECTION_STRING';
const STORAGE_ACCOUNT_ENV = 'AZURE_STORAGE_ACCOUNT_NAME';
const DEFAULT_CONTAINER_ENV = 'AZURE_NOTIFICATION_BLOB_CONTAINER';
const FIELD_FIX_CONTAINER_ENV = 'AZURE_FIELD_FIX_BLOB_CONTAINER';

let blobServiceClient = null;
let blobAuthMode = null;

export function getDefaultContainerName() {
  return (process.env[DEFAULT_CONTAINER_ENV] || '').trim();
}

/** Optional dedicated container for field-fix uploads; falls back to default. */
export function getFieldFixContainerName() {
  const override = (process.env[FIELD_FIX_CONTAINER_ENV] || '').trim();
  return override || getDefaultContainerName();
}

export function getStorageAccountName() {
  return (process.env[STORAGE_ACCOUNT_ENV] || '').trim();
}

function hasConnectionStringAuth() {
  return Boolean(process.env[CONNECTION_ENV]?.trim());
}

function hasManagedIdentityAuth() {
  return Boolean(getStorageAccountName() && getDefaultContainerName());
}

/** True when blob storage can authenticate (managed identity or connection string) and container is set. */
export function isAzureBlobConfigured() {
  return hasConnectionStringAuth() || hasManagedIdentityAuth();
}

export function getAzureBlobAuthMode() {
  if (hasConnectionStringAuth()) return 'connectionString';
  if (hasManagedIdentityAuth()) return 'managedIdentity';
  return null;
}

function getServiceClient() {
  if (!blobServiceClient) {
    const conn = process.env[CONNECTION_ENV]?.trim();
    if (conn) {
      blobServiceClient = BlobServiceClient.fromConnectionString(conn);
      blobAuthMode = 'connectionString';
      log.info('Blob service client initialized', { auth: blobAuthMode });
    } else {
      const accountName = getStorageAccountName();
      if (!accountName) {
        throw new Error(
          'Azure blob storage is not configured: set AZURE_STORAGE_ACCOUNT_NAME and AZURE_NOTIFICATION_BLOB_CONTAINER (managed identity), or AZURE_NOTIFICATION_BLOB_CONNECTION_STRING for local dev'
        );
      }
      const url = `https://${accountName}.blob.core.windows.net`;
      const credential = new DefaultAzureCredential();
      blobServiceClient = new BlobServiceClient(url, credential);
      blobAuthMode = 'managedIdentity';
      log.info('Blob service client initialized', { auth: blobAuthMode, accountName });
    }
  }
  return blobServiceClient;
}

export function getContainerClient(containerName) {
  const name = (containerName || '').trim();
  if (!name) {
    throw new Error('Blob container name is required');
  }
  return getServiceClient().getContainerClient(name);
}

export function sanitizeBlobFileName(originalName) {
  const base = path.basename(originalName || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
  const trimmed = base.replace(/^_+|_+$/g, '') || 'file';
  return trimmed.slice(0, 200);
}

export async function uploadBlobBuffer(containerName, blobPath, buffer, contentType) {
  const meta = { containerName, blobPath, contentType, sizeBytes: buffer?.length, auth: blobAuthMode || getAzureBlobAuthMode() };
  log.debug('Blob upload started', meta);
  try {
    const container = getContainerClient(containerName);
    const blockBlob = container.getBlockBlobClient(blobPath);
    await blockBlob.uploadData(buffer, {
      blobHTTPHeaders: { blobContentType: contentType || 'application/octet-stream' },
    });
    log.info('Blob upload succeeded', meta);
  } catch (err) {
    log.error('Blob upload failed', azureErrorMeta(err, meta));
    throw err;
  }
}

export async function pipeBlobToResponse(res, containerName, blobPath, downloadFileName) {
  const meta = { containerName, blobPath, downloadFileName, auth: blobAuthMode || getAzureBlobAuthMode() };
  log.debug('Blob download stream started', meta);
  try {
    const container = getContainerClient(containerName);
    const blockBlob = container.getBlockBlobClient(blobPath);
    const download = await blockBlob.download(0);

    const name = downloadFileName || 'download';
    res.setHeader('Content-Type', download.contentType || 'application/octet-stream');
    res.setHeader('Content-Disposition', contentDispositionAttachment(name));

    await pipeline(download.readableStreamBody, res);
    log.info('Blob download stream completed', meta);
  } catch (err) {
    log.error('Blob download stream failed', azureErrorMeta(err, meta));
    throw err;
  }
}

export async function downloadBlobToBuffer(containerName, blobPath) {
  const meta = { containerName, blobPath, auth: blobAuthMode || getAzureBlobAuthMode() };
  log.debug('Blob download to buffer started', meta);
  try {
    const container = getContainerClient(containerName);
    const blockBlob = container.getBlockBlobClient(blobPath);
    const buffer = await blockBlob.downloadToBuffer();
    log.info('Blob download to buffer succeeded', { ...meta, sizeBytes: buffer?.length });
    return buffer;
  } catch (err) {
    log.error('Blob download to buffer failed', azureErrorMeta(err, meta));
    throw err;
  }
}

export async function blobExists(containerName, blobPath) {
  const meta = { containerName, blobPath, auth: blobAuthMode || getAzureBlobAuthMode() };
  try {
    const container = getContainerClient(containerName);
    const blockBlob = container.getBlockBlobClient(blobPath);
    const exists = await blockBlob.exists();
    log.debug('Blob exists check', { ...meta, exists });
    return exists;
  } catch (err) {
    log.error('Blob exists check failed', azureErrorMeta(err, meta));
    throw err;
  }
}

export async function deleteBlobIfExists(containerName, blobPath) {
  const meta = { containerName, blobPath, auth: blobAuthMode || getAzureBlobAuthMode() };
  try {
    const container = getContainerClient(containerName);
    await container.getBlockBlobClient(blobPath).deleteIfExists();
    log.debug('Blob delete attempted', meta);
  } catch (err) {
    log.warn('Blob delete failed (best-effort)', azureErrorMeta(err, meta));
  }
}

function contentDispositionAttachment(fileName) {
  const ascii = fileName.replace(/[^\x20-\x7E]/g, '_');
  const encoded = encodeURIComponent(fileName);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
