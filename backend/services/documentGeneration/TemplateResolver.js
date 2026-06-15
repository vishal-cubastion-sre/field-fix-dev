/**
 * TemplateResolver — picks the right template from `template_master` for a
 * given (flow, document_type, region_id, campaign_type) scope, then loads the
 * actual file bytes from Azure Blob (preferred) or local disk.
 *
 * Cache: blobs are cached in-process via a tiny LRU (default 20 entries, 5 min TTL).
 * The cache key is `file_path + ":" + version`, so publishing a new version
 * automatically busts stale buffers without an explicit invalidate call.
 */

import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import {
  isAzureBlobConfigured,
  getDefaultContainerName,
  downloadBlobToBuffer,
  blobExists,
} from '../AzureBlobStorageService.js';
import { TemplateMasterModel } from '../../models/TemplateMasterModel.js';
import { ensureStyledWorkOrderTemplate } from './referenceWorkOrderTemplate.js';
import { ensureTaggedCsCoverLetterTemplate } from './referenceCsCoverLetterTemplate.js';
import { ensureTaggedQmCoverLetterTemplate } from './referenceQmCoverLetterTemplate.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const CACHE_MAX = Number(process.env.FIELD_FIX_TEMPLATE_CACHE_MAX || 20);
const CACHE_TTL_MS = Number(process.env.FIELD_FIX_TEMPLATE_CACHE_TTL_MS || 5 * 60 * 1000);

/** @type {Map<string, { buffer: Buffer, expiresAt: number }>} */
const bufferCache = new Map();

function cacheGet(key) {
  const entry = bufferCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    bufferCache.delete(key);
    return null;
  }
  // LRU: refresh recency
  bufferCache.delete(key);
  bufferCache.set(key, entry);
  return entry.buffer;
}

function cacheSet(key, buffer) {
  bufferCache.set(key, { buffer, expiresAt: Date.now() + CACHE_TTL_MS });
  while (bufferCache.size > CACHE_MAX) {
    const oldest = bufferCache.keys().next().value;
    bufferCache.delete(oldest);
  }
}

/**
 * Load a template file by its template_master row.
 *
 *   1. Azure blob at `tpl.file_path` (when blob storage configured)
 *   2. Local fallback: backend/template_master_files/{file_path}
 *   3. Legacy fallback: backend/create_ff_documents/{file_name}
 *
 * @param {Object} tpl template_master row (file_path required)
 * @returns {Promise<Buffer>}
 */
export async function loadTemplateBuffer(tpl) {
  if (!tpl || !tpl.file_path) {
    const err = new Error('TemplateResolver: template row missing file_path');
    err.code = 'TEMPLATE_INVALID';
    throw err;
  }
  const cacheKey = `${tpl.file_path}:${tpl.version || 1}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  // 1) Azure
  if (isAzureBlobConfigured()) {
    const container = getDefaultContainerName();
    if (await blobExists(container, tpl.file_path)) {
      let buf = await downloadBlobToBuffer(container, tpl.file_path);
      if (tpl.document_type === 'work_order') {
        buf = await ensureStyledWorkOrderTemplate(buf);
      } else if (tpl.flow === 'CS' && tpl.document_type === 'cover_letter') {
        buf = await ensureTaggedCsCoverLetterTemplate(buf);
      } else if (tpl.flow === 'QM' && tpl.document_type === 'cover_letter') {
        buf = await ensureTaggedQmCoverLetterTemplate(buf);
      }
      cacheSet(cacheKey, buf);
      return buf;
    }
  }

  // 2) Local: backend/template_master_files/<file_path>
  const localRoot = path.join(__dirname, '..', '..', 'template_master_files');
  const normalizedPath = tpl.file_path.replace(/^[/\\]+/, '');
  const localCandidates = [
    path.join(localRoot, normalizedPath),
    // When DB stores the Azure blob key but blob is missing, shipped files live under v1/.
    tpl.file_name ? path.join(localRoot, 'v1', tpl.file_name) : null,
    tpl.file_name ? path.join(localRoot, tpl.file_name) : null,
  ].filter(Boolean);

  for (const localPath of localCandidates) {
    if (fs.existsSync(localPath)) {
      let buf = fs.readFileSync(localPath);
      if (tpl.document_type === 'work_order') {
        buf = await ensureStyledWorkOrderTemplate(buf);
      } else if (tpl.flow === 'CS' && tpl.document_type === 'cover_letter') {
        buf = await ensureTaggedCsCoverLetterTemplate(buf);
      } else if (tpl.flow === 'QM' && tpl.document_type === 'cover_letter') {
        buf = await ensureTaggedQmCoverLetterTemplate(buf);
      }
      cacheSet(cacheKey, buf);
      return buf;
    }
  }

  // 3) Legacy fallback by file name in create_ff_documents/
  const legacy = path.join(__dirname, '..', '..', 'create_ff_documents', tpl.file_name);
  if (fs.existsSync(legacy)) {
    let buf = fs.readFileSync(legacy);
    if (tpl.document_type === 'work_order') {
      buf = await ensureStyledWorkOrderTemplate(buf);
    } else if (tpl.flow === 'CS' && tpl.document_type === 'cover_letter') {
      buf = await ensureTaggedCsCoverLetterTemplate(buf);
    } else if (tpl.flow === 'QM' && tpl.document_type === 'cover_letter') {
      buf = await ensureTaggedQmCoverLetterTemplate(buf);
    }
    cacheSet(cacheKey, buf);
    return buf;
  }

  const err = new Error(
    `Template "${tpl.template_key}" (${tpl.file_name}) not found at blob path ` +
    `"${tpl.file_path}" nor local fallbacks. Upload it via the Templates admin UI.`,
  );
  err.code = 'TEMPLATE_NOT_FOUND';
  throw err;
}

/**
 * Resolve and load the template for a generation scope.
 *
 * @param {{
 *   flow: 'QM'|'CS',
 *   documentType: 'cover_letter'|'work_order'|'vin_list',
 *   regionId?: string|null,
 *   campaignType?: string|null
 * }} args
 * @returns {Promise<{ template: object, buffer: Buffer } | null>}
 */
export async function resolveTemplate({ flow, documentType, regionId, campaignType }) {
  const template = await TemplateMasterModel.resolveActive({
    flow,
    documentType,
    regionId,
    campaignType,
  });
  if (!template) return null;
  const buffer = await loadTemplateBuffer(template);
  return { template, buffer };
}

/** Manual cache reset (used by Templates admin UI after upload/replace). */
export function clearTemplateCache() {
  bufferCache.clear();
}

export default {
  resolveTemplate,
  loadTemplateBuffer,
  clearTemplateCache,
};
