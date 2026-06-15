/**
 * SignatureService — orchestrates QM signature capture for cover letters.
 *
 * Storage layout (Azure Blob preferred, local fallback):
 *   user-signatures/{userId}/active.png        (profile signature)
 *   field-fixes/{ffId}/signatures/{slot}.png   (per-FF copy used at render time)
 *
 * Source modes accepted on approve:
 *   - 'profile'  : reuse the signed-in user's profile signature (no payload required)
 *   - 'drawn'    : payload contains a base64 data URL from a canvas
 *   - 'uploaded' : payload contains a base64 data URL of an uploaded image
 *
 * Slots: QMM_L3 | QMM_L4 | PST_L4 | FA_STAFF (QM) | CS_APPROVER (CS regional cover letter)
 *
 * Returns base64 PNG strings to docx renderers via getSignaturesForContext().
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  isAzureBlobConfigured,
  getFieldFixContainerName,
  uploadBlobBuffer,
  downloadBlobToBuffer,
  blobExists,
} from './AzureBlobStorageService.js';
import { UserSignatureModel } from '../models/UserSignatureModel.js';
import { FieldFixSignatureModel } from '../models/FieldFixSignatureModel.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_ROOT_SEGMENT = 'signature_storage';

const VALID_SLOTS = ['QMM_L3', 'QMM_L4', 'PST_L4', 'FA_STAFF', 'CS_APPROVER'];

function backendRootDir() {
  return path.join(__dirname, '..', '..', 'backend');
}

function localPathForUserSig(userId, ext = '.png') {
  return path.join(LOCAL_ROOT_SEGMENT, 'users', String(userId), `active${ext}`);
}

function localPathForFieldFixSig(fieldFixId, slot, ext = '.png') {
  return path.join(LOCAL_ROOT_SEGMENT, 'field-fixes', String(fieldFixId), `${slot}${ext}`);
}

function blobPathForUserSig(userId, ext = '.png') {
  return `user-signatures/${userId}/active${ext}`;
}

function blobPathForFieldFixSig(fieldFixId, slot, ext = '.png') {
  return `field-fixes/${fieldFixId}/signatures/${slot}${ext}`;
}

/**
 * Accept a data URL or raw base64 string and return a { buffer, mimeType, ext }.
 */
function decodeImagePayload(dataUrlOrBase64) {
  if (!dataUrlOrBase64 || typeof dataUrlOrBase64 !== 'string') {
    throw new Error('Signature payload must be a base64 data URL or raw base64 string');
  }
  const match = dataUrlOrBase64.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i);
  let mimeType;
  let base64;
  if (match) {
    mimeType = match[1].toLowerCase();
    base64 = match[2];
  } else {
    mimeType = 'image/png';
    base64 = dataUrlOrBase64;
  }
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length === 0) throw new Error('Empty signature buffer');
  const ext =
    mimeType === 'image/jpeg' || mimeType === 'image/jpg'
      ? '.jpg'
      : mimeType === 'image/webp'
        ? '.webp'
        : '.png';
  return { buffer, mimeType, ext, base64 };
}

async function storeBuffer(blobPath, localRelative, buffer, mimeType) {
  let storedBlobPath = null;
  let storedLocal = null;
  if (isAzureBlobConfigured()) {
    const container = getFieldFixContainerName();
    await uploadBlobBuffer(container, blobPath, buffer, mimeType);
    storedBlobPath = blobPath;
  } else {
    const absPath = path.join(backendRootDir(), localRelative);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, buffer);
    storedLocal = localRelative;
  }
  return { storedBlobPath, storedLocal };
}

async function loadBuffer(storedPath) {
  if (!storedPath) return null;
  // Heuristic: blob paths start with "user-signatures/" or "field-fixes/"; local with "signature_storage/"
  if (
    isAzureBlobConfigured() &&
    !storedPath.startsWith('signature_storage')
  ) {
    const container = getFieldFixContainerName();
    if (await blobExists(container, storedPath)) {
      return downloadBlobToBuffer(container, storedPath);
    }
    return null;
  }
  // Local
  const abs = path.join(
    backendRootDir(),
    storedPath.startsWith('signature_storage') ? storedPath : localPathForFieldFixSig('_', '_'),
  );
  if (fs.existsSync(abs)) return fs.readFileSync(abs);
  return null;
}

/* ──────────────────────────────────────────────────────────────────────────── *
 * Profile-level
 * ──────────────────────────────────────────────────────────────────────────── */

export const SignatureService = {
  VALID_SLOTS,

  /**
   * Save or replace a user's profile signature.
   *
   * @param {number} userId
   * @param {{ source: 'drawn'|'uploaded', payload: string }} args
   *   `payload` is either a data URL ("data:image/png;base64,...") or raw base64.
   */
  async saveProfileSignature(userId, { source, payload }) {
    if (!userId) throw new Error('saveProfileSignature: userId required');
    if (source !== 'drawn' && source !== 'uploaded') {
      throw new Error("saveProfileSignature: source must be 'drawn' or 'uploaded'");
    }
    const { buffer, mimeType, ext, base64 } = decodeImagePayload(payload);

    const blobPath = blobPathForUserSig(userId, ext);
    const localRel = localPathForUserSig(userId, ext);
    const { storedBlobPath, storedLocal } = await storeBuffer(blobPath, localRel, buffer, mimeType);

    const file_path = storedBlobPath || storedLocal;
    const file_name = `active${ext}`;
    const drawn_data_url = source === 'drawn' ? `data:${mimeType};base64,${base64}` : null;

    const row = await UserSignatureModel.replaceActive(userId, {
      file_path,
      file_name,
      mime_type: mimeType,
      source,
      drawn_data_url,
    });
    return row;
  },

  async getProfileSignature(userId) {
    if (!userId) return null;
    return UserSignatureModel.getActiveForUser(userId);
  },

  async getProfileSignatureBase64(userId) {
    const row = await UserSignatureModel.getActiveForUser(userId);
    if (!row) return null;
    // Drawn signatures have the base64 inline
    if (row.drawn_data_url) {
      const m = row.drawn_data_url.match(/^data:(image\/[^;]+);base64,(.+)$/);
      if (m) return { mimeType: m[1], base64: m[2] };
    }
    const buf = await loadBuffer(row.file_path);
    if (!buf) return null;
    return { mimeType: row.mime_type || 'image/png', base64: buf.toString('base64') };
  },

  /* ──────────────────────────────────────────────────────────────────────── *
   * Per-Field-Fix
   * ──────────────────────────────────────────────────────────────────────── */

  /**
   * Apply a signature to a slot on a field fix. Sources:
   *   - profile  : copy the user's profile signature into the FF blob path
   *   - drawn    : decode payload and store
   *   - uploaded : decode payload and store
   *
   * @param {{
   *   fieldFixId: string,
   *   slot: 'QMM_L3'|'QMM_L4'|'PST_L4'|'FA_STAFF',
   *   userId: number,
   *   source: 'profile'|'drawn'|'uploaded',
   *   payload?: string,        // required when source !== 'profile'
   * }} args
   */
  async applySignature({ fieldFixId, slot, userId, source, payload }) {
    if (!fieldFixId) throw new Error('applySignature: fieldFixId required');
    if (!VALID_SLOTS.includes(slot)) {
      throw new Error(`applySignature: invalid slot "${slot}". Allowed: ${VALID_SLOTS.join(', ')}`);
    }
    if (!userId) throw new Error('applySignature: userId required');

    let buffer;
    let mimeType;
    let ext;

    if (source === 'profile') {
      const profile = await UserSignatureModel.getActiveForUser(userId);
      if (!profile) {
        const e = new Error(
          'No profile signature found. Upload or draw a signature in your profile first.',
        );
        e.code = 'NO_PROFILE_SIGNATURE';
        throw e;
      }
      // Fetch the profile buffer (or decode drawn data URL)
      if (profile.drawn_data_url) {
        const decoded = decodeImagePayload(profile.drawn_data_url);
        buffer = decoded.buffer;
        mimeType = decoded.mimeType;
        ext = decoded.ext;
      } else {
        buffer = await loadBuffer(profile.file_path);
        if (!buffer) {
          throw new Error('Profile signature image could not be loaded from storage');
        }
        mimeType = profile.mime_type || 'image/png';
        ext = mimeType === 'image/jpeg' ? '.jpg' : mimeType === 'image/webp' ? '.webp' : '.png';
      }
    } else if (source === 'drawn' || source === 'uploaded') {
      const decoded = decodeImagePayload(payload);
      buffer = decoded.buffer;
      mimeType = decoded.mimeType;
      ext = decoded.ext;
    } else {
      throw new Error("applySignature: source must be 'profile' | 'drawn' | 'uploaded'");
    }

    const blobPath = blobPathForFieldFixSig(fieldFixId, slot, ext);
    const localRel = localPathForFieldFixSig(fieldFixId, slot, ext);
    const { storedBlobPath, storedLocal } = await storeBuffer(blobPath, localRel, buffer, mimeType);

    const file_path = storedBlobPath || storedLocal;
    const file_name = `${slot}${ext}`;
    const signature_hash = crypto.createHash('sha256').update(buffer).digest('hex');

    const row = await FieldFixSignatureModel.upsert({
      field_fix_id: fieldFixId,
      slot,
      signed_by_user_id: userId,
      source,
      file_path,
      file_name,
      mime_type: mimeType,
      signature_hash,
    });
    return row;
  },

  /**
   * Returns a map keyed by slot containing { image_b64, signed_by, signed_at }
   * for embedding in cover-letter DOCX templates via the image module.
   * Empty object when no signatures exist.
   */
  async getSignaturesForContext(fieldFixId) {
    if (!fieldFixId) return {};
    const rows = await FieldFixSignatureModel.listByFieldFix(fieldFixId);
    /** @type {Record<string, { image_b64: string, signed_by: string, signed_at: string, source: string }>} */
    const out = {};
    for (const r of rows) {
      if (!VALID_SLOTS.includes(r.slot)) continue;
      let base64 = '';
      const buf = await loadBuffer(r.file_path);
      if (buf) base64 = buf.toString('base64');
      out[r.slot] = {
        image_b64: base64,
        signed_by: r.signed_by_name || r.signed_by_email || '',
        signed_at: r.signed_at ? new Date(r.signed_at).toISOString() : '',
        source: r.source,
      };
    }
    return out;
  },

  /**
   * Clear all slot signatures for a field fix — called when the QM chain is
   * reset (e.g. CS approver returns the FF to creator).
   */
  async clearForFieldFix(fieldFixId, client = null) {
    return FieldFixSignatureModel.clearAllForFieldFix(fieldFixId, client);
  },

  async listForFieldFix(fieldFixId) {
    return FieldFixSignatureModel.listByFieldFix(fieldFixId);
  },
};

export default SignatureService;
