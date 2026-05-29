import fs from 'fs/promises';

import { createReadStream } from 'fs';

import path from 'path';

import { pipeline } from 'node:stream/promises';

import { createLogger, azureErrorMeta } from '../utils/logger.js';

import {
  isAzureBlobConfigured,
  getDefaultContainerName,
  getStorageAccountName,
  getAzureBlobAuthMode,
  sanitizeBlobFileName,
  uploadBlobBuffer,
  pipeBlobToResponse,
} from './AzureBlobStorageService.js';



const log = createLogger('NotificationBlobStorage');



/** Set to false, 0, no, or off to store campaign notification files on disk (local dev). */

const USE_BLOB_FLAG_ENV = 'USE_NOTIFICATION_BLOB_STORAGE';

/** Root folder for local uploads; relative to process.cwd() (run backend from `backend/`). Default: upload */

const LOCAL_UPLOAD_DIR_ENV = 'NOTIFICATION_LOCAL_UPLOAD_DIR';



function isNotificationBlobDisabledByEnv() {

  const v = process.env[USE_BLOB_FLAG_ENV]?.trim().toLowerCase();

  if (!v) return false;

  return ['0', 'false', 'no', 'off'].includes(v);

}



function getLocalUploadRoot() {

  const rel = (process.env[LOCAL_UPLOAD_DIR_ENV] || 'upload').trim() || 'upload';

  return path.resolve(process.cwd(), rel);

}



function getStorageMode() {

  if (isNotificationBlobDisabledByEnv()) return 'localDisk';

  if (isAzureBlobConfigured()) return 'azureBlob';

  return 'unconfigured';

}



function buildUploadLogMeta(blobPath, buffer, contentType, context = {}) {

  return {

    blobPath,

    contentType,

    sizeBytes: buffer?.length,

    storageMode: getStorageMode(),

    containerName: getStorageMode() === 'azureBlob' ? getDefaultContainerName() : undefined,

    storageAccountName: getStorageMode() === 'azureBlob' ? getStorageAccountName() || undefined : undefined,

    auth: getStorageMode() === 'azureBlob' ? getAzureBlobAuthMode() : undefined,

    ...context,

  };

}



/** Normalize logical blob key to a safe path under the local upload root. */

function resolveLocalFilePath(blobPath) {

  const normalized = String(blobPath || '').replace(/\\/g, '/').replace(/^\/+/, '');

  const segments = normalized.split('/').filter(Boolean);

  for (const s of segments) {

    if (s === '.' || s === '..') {

      throw new Error('Invalid file path');

    }

  }

  if (segments.length === 0) {

    throw new Error('Invalid file path');

  }

  const root = getLocalUploadRoot();

  const full = path.join(root, ...segments);

  const rootResolved = path.resolve(root);

  const fullResolved = path.resolve(full);

  if (fullResolved !== rootResolved && !fullResolved.startsWith(rootResolved + path.sep)) {

    throw new Error('Invalid file path');

  }

  return fullResolved;

}



function contentDispositionAttachment(fileName) {

  const ascii = fileName.replace(/[^\x20-\x7E]/g, '_');

  const encoded = encodeURIComponent(fileName);

  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;

}



function guessContentType(filePath) {

  const ext = path.extname(filePath).toLowerCase();

  const map = {

    '.pdf': 'application/pdf',

    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',

    '.xls': 'application/vnd.ms-excel',

    '.doc': 'application/msword',

    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',

    '.png': 'image/png',

    '.jpg': 'image/jpeg',

    '.jpeg': 'image/jpeg',

    '.gif': 'image/gif',

    '.webp': 'image/webp',

    '.txt': 'text/plain',

    '.csv': 'text/csv',

  };

  return map[ext] || 'application/octet-stream';

}



export function isNotificationLocalDiskMode() {

  return isNotificationBlobDisabledByEnv();

}



export function isNotificationBlobConfigured() {

  if (isNotificationBlobDisabledByEnv()) {

    return true;

  }

  return isAzureBlobConfigured();

}



export function sanitizeNotificationBlobFileName(originalName) {

  return sanitizeBlobFileName(originalName);

}



export async function uploadNotificationBlobBuffer(blobPath, buffer, contentType) {

  if (isNotificationBlobDisabledByEnv()) {

    const full = resolveLocalFilePath(blobPath);

    await fs.mkdir(path.dirname(full), { recursive: true });

    await fs.writeFile(full, buffer);

    return;

  }

  const name = getDefaultContainerName();

  if (!name) {

    throw new Error(
      'Azure notification blob storage is not configured: set AZURE_STORAGE_ACCOUNT_NAME and AZURE_NOTIFICATION_BLOB_CONTAINER'
    );

  }

  return uploadBlobBuffer(name, blobPath, buffer, contentType);

}



/**

 * Best-effort upload; returns false when storage is unavailable or upload fails.

 * @param {Record<string, unknown>} [context] notificationId, fileName, uploadType, uploadedBy, fieldFixId, etc.

 */

export async function uploadNotificationBlobBufferSafe(blobPath, buffer, contentType, context = {}) {

  const meta = buildUploadLogMeta(blobPath, buffer, contentType, context);



  if (!isNotificationBlobConfigured()) {

    log.error('Notification blob upload failed — storage not configured', meta);

    return false;

  }



  try {

    await uploadNotificationBlobBuffer(blobPath, buffer, contentType);

    log.info('Notification blob upload succeeded', meta);

    return true;

  } catch (err) {

    log.error('Notification blob upload failed', azureErrorMeta(err, meta));

    return false;

  }

}



export async function pipeNotificationBlobToResponse(res, blobPath, downloadFileName, context = {}) {

  const meta = {

    blobPath,

    downloadFileName,

    storageMode: getStorageMode(),

    containerName: getStorageMode() === 'azureBlob' ? getDefaultContainerName() : undefined,

    ...context,

  };



  try {

    if (isNotificationBlobDisabledByEnv()) {

      const full = resolveLocalFilePath(blobPath);

      let stat;

      try {

        stat = await fs.stat(full);

      } catch {

        const err = new Error('Not found');

        err.statusCode = 404;

        throw err;

      }

      if (!stat.isFile()) {

        const err = new Error('Not found');

        err.statusCode = 404;

        throw err;

      }

      const name = downloadFileName || 'download';

      res.setHeader('Content-Type', guessContentType(full));

      res.setHeader('Content-Disposition', contentDispositionAttachment(name));

      await pipeline(createReadStream(full), res);

      log.info('Notification blob download succeeded', meta);

      return;

    }



    const name = getDefaultContainerName();

    if (!name) {

      throw new Error(
      'Azure notification blob storage is not configured: set AZURE_STORAGE_ACCOUNT_NAME and AZURE_NOTIFICATION_BLOB_CONTAINER'
    );

    }

    await pipeBlobToResponse(res, name, blobPath, downloadFileName);

    log.info('Notification blob download succeeded', meta);

  } catch (err) {

    if (err?.statusCode === 404) {

      log.warn('Notification blob download failed — file not found', { ...meta, err: { message: err.message } });

    } else {

      log.error('Notification blob download failed', azureErrorMeta(err, meta));

    }

    throw err;

  }

}


