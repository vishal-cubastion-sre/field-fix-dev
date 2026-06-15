import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  sanitizeBlobFileName,
  uploadBlobBuffer,
  isAzureBlobConfigured,
  getFieldFixContainerName,
} from '../AzureBlobStorageService.js';
import { parseUuid } from '../../utils/uuid.js';
import { resolvePathInsideRoot } from '../../utils/safePath.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Generated outputs live next to other backend assets (same level as `create_ff_documents`). */
export const LOCAL_ROOT_SEGMENT = 'field_fix_documents';

function backendRootDir() {
  return path.join(__dirname, '..', '..');
}

/** Absolute path to the on-disk root for generated field-fix documents (path-traversal guard target). */
export function fieldFixLocalDocumentsStorageRoot() {
  return path.join(backendRootDir(), LOCAL_ROOT_SEGMENT);
}

/**
 * Folder + blob path segment derived from JWT user roles (API registry–authenticated requests).
 * @param {{ roles?: Array<{ code?: string; name?: string }> } | null | undefined} user
 */
export function deriveActorRoleSegment(user) {
  if (!user?.roles?.length) return 'user_no_roles';
  const codes = [...new Set(user.roles.map((r) => String(r.code || r.name || 'role')))].sort();
  const joined = codes.join('+');
  return sanitizeBlobFileName(joined).slice(0, 120) || 'user';
}

/**
 * Persists a generated field-fix artifact for audit / ops: local disk + Azure blob when configured.
 *
 * Naming: `{iso_ts}_{roles}_{docType}[_r{region8}]_{ff8}_{slug}{ext}`
 * Paths:
 * - Local: `backend/field_fix_documents/{fieldFixId}/{roleSegment}/{fileName}`
 * - Blob:  `field-fixes/{fieldFixId}/generated/{roleSegment}/{docType}/{fileName}`
 *
 * @param {object} params
 * @param {string} params.fieldFixId
 * @param {'cover_letter'|'work_order'|'vin_list'} params.docType
 * @param {Buffer} params.buffer
 * @param {string} params.contentType
 * @param {string} params.downloadBaseName — human slug (e.g. Cover_Letter_QM1); extension added from docType if missing
 * @param {{ roles?: Array<{ code?: string; name?: string }> } | null} [params.user]
 * @param {string | null} [params.regionId]
 * @returns {Promise<{ localAbsolutePath: string, localRelativeFromBackend: string, blobPath: string | null, persistedFileName: string }>}
 */
export async function persistGeneratedFieldFixDocument({
  fieldFixId,
  docType,
  buffer,
  contentType,
  downloadBaseName,
  user = null,
  regionId = null,
}) {
  const ffId = parseUuid(fieldFixId);
  if (!ffId) {
    throw new Error('Invalid field fix id');
  }

  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const ff8 = ffId.replace(/-/g, '').slice(0, 8);
  const roleSeg = deriveActorRoleSegment(user);
  const safeRegionId = regionId ? parseUuid(regionId) : null;
  const regionPart = safeRegionId ? `_r${safeRegionId.replace(/-/g, '').slice(0, 8)}` : '';

  const extFromType =
    docType === 'cover_letter'
      ? '.docx'
      : docType === 'work_order' || docType === 'vin_list'
        ? '.xlsx'
        : path.extname(downloadBaseName || '') || '.bin';

  let base = String(downloadBaseName || docType).replace(/\.[a-z0-9]+$/i, '');
  base = sanitizeBlobFileName(base).slice(0, 80) || docType;

  const persistedFileName = `${ts}_${roleSeg}_${docType}${regionPart}_${ff8}_${base}${extFromType}`;

  const storageRoot = fieldFixLocalDocumentsStorageRoot();
  const relDir = path.join(LOCAL_ROOT_SEGMENT, ffId, roleSeg);
  const absDir = resolvePathInsideRoot(path.join(storageRoot, ffId, roleSeg), storageRoot);
  fs.mkdirSync(absDir, { recursive: true });
  const absPath = resolvePathInsideRoot(path.join(absDir, persistedFileName), storageRoot);
  fs.writeFileSync(absPath, buffer);

  let blobPath = null;
  if (isAzureBlobConfigured()) {
    const container = getFieldFixContainerName();
    blobPath = `field-fixes/${ffId}/generated/${roleSeg}/${docType}/${persistedFileName}`;
    await uploadBlobBuffer(container, blobPath, buffer, contentType);
  }

  return {
    localAbsolutePath: absPath,
    localRelativeFromBackend: path.join(relDir, persistedFileName),
    blobPath,
    persistedFileName,
  };
}
