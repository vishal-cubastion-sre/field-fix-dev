import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomBytes } from 'crypto';
import { resolvePathInsideRoot } from './safePath.js';

const CT_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const CT_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const CT_OCTET = 'application/octet-stream';
const CT_CSV = 'text/csv; charset=utf-8';

/** Fixed MIME types for generated field-fix downloads (not derived from request input). */
const FIELD_FIX_DOCUMENT_CONTENT_TYPES = {
  cover_letter: CT_DOCX,
  work_order: CT_XLSX,
  vin_list: CT_XLSX,
};

/** Document types that may be streamed via {@link sendFieldFixGeneratedDocumentBuffer}. */
export const FIELD_FIX_GENERATED_DOWNLOAD_TYPES = new Set(Object.keys(FIELD_FIX_DOCUMENT_CONTENT_TYPES));

/** Allowlisted attachment Content-Types (blocks text/html and other browser-rendered types). */
const SAFE_ATTACHMENT_CONTENT_TYPES = new Set([
  CT_DOCX,
  CT_XLSX,
  CT_OCTET,
  CT_CSV,
  'application/pdf',
  'application/zip',
  'image/png',
  'image/jpeg',
]);

const UNSAFE_CONTENT_TYPE_PREFIX = /^(text\/html|application\/xhtml|image\/svg|text\/xml|application\/xml)/i;

/**
 * @param {string} documentType — validated field-fix document type key
 * @returns {string}
 */
export function contentTypeForFieldFixDocumentType(documentType) {
  return FIELD_FIX_DOCUMENT_CONTENT_TYPES[documentType] || CT_OCTET;
}

/**
 * @param {string} contentType
 * @returns {string}
 */
export function assertSafeAttachmentContentType(contentType) {
  const raw = String(contentType || '').trim();
  if (!raw) {
    throw new Error('Invalid content type');
  }
  const base = raw.split(';')[0].trim().toLowerCase();
  if (UNSAFE_CONTENT_TYPE_PREFIX.test(base)) {
    throw new Error('Invalid content type');
  }
  if (!SAFE_ATTACHMENT_CONTENT_TYPES.has(raw) && !SAFE_ATTACHMENT_CONTENT_TYPES.has(base)) {
    throw new Error('Invalid content type');
  }
  return raw;
}

export function sanitizeAttachmentFileName(fileName) {
  const base = String(fileName || 'download').replace(/[\r\n"]/g, '_').trim();
  return base || 'download';
}

function contentDispositionAttachment(fileName) {
  const safe = sanitizeAttachmentFileName(fileName);
  const ascii = safe.replace(/[^\x20-\x7E]/g, '_');
  const encoded = encodeURIComponent(safe);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

function setAttachmentHeaders(res, { contentType, fileName }) {
  const safeType = assertSafeAttachmentContentType(contentType);
  res.setHeader('Content-Type', safeType);
  res.setHeader('Content-Disposition', contentDispositionAttachment(fileName));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
}

/**
 * Stream a generated field-fix document. `documentType` must be allowlisted; Content-Type is
 * fixed from that key (request `type` must be validated before calling).
 * @param {import('express').Response} res
 * @param {Buffer|Uint8Array} buffer
 * @param {string} documentType — cover_letter | work_order | vin_list
 * @param {string} fileName
 */
/**
 * @param {import('express').Response} res
 * @param {Buffer|Uint8Array} buffer
 * @param {string} documentType
 * @param {string} fileName
 * @returns {Promise<void>}
 */
export async function sendFieldFixGeneratedDocumentBuffer(res, buffer, documentType, fileName) {
  const key = String(documentType || '').trim();
  if (!FIELD_FIX_GENERATED_DOWNLOAD_TYPES.has(key)) {
    throw new Error('Invalid document type');
  }
  await sendAttachmentBuffer(res, buffer, {
    contentType: contentTypeForFieldFixDocumentType(key),
    fileName,
  });
}

/**
 * Write bytes to a private temp file and stream via sendFile (not res.end/res.send).
 * @param {import('express').Response} res
 * @param {Buffer|Uint8Array} buffer
 * @param {{ contentType: string, fileName: string }} opts
 * @returns {Promise<void>}
 */
export async function sendAttachmentBuffer(res, buffer, { contentType, fileName }) {
  if (!Buffer.isBuffer(buffer) && !(buffer instanceof Uint8Array)) {
    throw new Error('Invalid attachment body');
  }
  const body = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-attach-'));
  const tmpFile = path.join(tmpDir, 'download.bin');
  try {
    fs.writeFileSync(tmpFile, body);
    setAttachmentHeaders(res, { contentType, fileName });
    await new Promise((resolve, reject) => {
      res.sendFile('download.bin', { root: tmpDir, dotfiles: 'deny' }, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  } finally {
    try {
      fs.unlinkSync(tmpFile);
    } catch {
      /* ignore */
    }
    try {
      fs.rmdirSync(tmpDir);
    } catch {
      /* ignore */
    }
  }
}

/**
 * Stream a file from disk. `filePath` must resolve inside `rootDir` (blocks path traversal).
 * @param {import('express').Response} res
 * @param {string} filePath — absolute or relative path under rootDir
 * @param {{ contentType: string, fileName: string, rootDir: string }} opts
 */
export function sendAttachmentFile(res, filePath, { contentType, fileName, rootDir }) {
  if (!rootDir || typeof filePath !== 'string' || !String(filePath).trim()) {
    throw new Error('Invalid document path');
  }
  const root = path.resolve(rootDir);
  const safeAbsolute = resolvePathInsideRoot(filePath, root);
  const relative = path.relative(root, safeAbsolute);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('Invalid document path');
  }
  setAttachmentHeaders(res, { contentType, fileName });
  res.sendFile(relative, { root, dotfiles: 'deny' });
}
