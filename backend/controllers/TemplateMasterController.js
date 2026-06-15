/**
 * TemplateMasterController — admin CRUD for `template_master`.
 *
 * Routes wired in backend/routes/templates.js.
 *
 * Storage: uploaded files land under
 *   templates/field-fix/active/{templateKey}_v{n}.{ext}
 * in Azure Blob when configured; otherwise on local disk under
 *   backend/template_master_files/v{n}/.
 */

import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { TemplateMasterModel } from '../models/TemplateMasterModel.js';
import {
  isAzureBlobConfigured,
  getDefaultContainerName,
  uploadBlobBuffer,
  pipeBlobToResponse,
  sanitizeBlobFileName,
} from '../services/AzureBlobStorageService.js';
import { clearTemplateCache } from '../services/documentGeneration/TemplateResolver.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ALLOWED_DOCUMENT_TYPES = new Set(['cover_letter', 'work_order', 'vin_list']);
const ALLOWED_FLOWS = new Set(['QM', 'CS']);

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const ACCEPTED_MIMES = new Set([DOCX_MIME, XLSX_MIME]);

function localStorageRoot(version) {
  return path.join(__dirname, '..', 'template_master_files', `v${version}`);
}

function deriveEngine(fileName, mime) {
  const ext = path.extname(fileName || '').toLowerCase();
  if (ext === '.xlsx' || mime === XLSX_MIME) return 'xlsx';
  return 'docx';
}

export class TemplateMasterController {
  static async list(req, res, next) {
    try {
      const { flow, document_type, region_id, campaign_type, active } = req.query;
      const rows = await TemplateMasterModel.list({
        flow: flow || undefined,
        documentType: document_type || undefined,
        regionId: region_id === '' ? null : region_id || undefined,
        campaignType: campaign_type === '' ? null : campaign_type || undefined,
        active: typeof active === 'string' ? active === 'true' : undefined,
      });
      res.json(rows.map(serialize));
    } catch (error) {
      next(error);
    }
  }

  static async getById(req, res, next) {
    try {
      const row = await TemplateMasterModel.findById(req.params.id);
      if (!row) return res.status(404).json({ error: 'Template not found' });
      res.json(serialize(row));
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/templates  (multipart/form-data)
   *
   * fields:
   *   file (required)
   *   template_key (required; uppercased + slugified server-side)
   *   flow (QM|CS)
   *   document_type (cover_letter|work_order|vin_list)
   *   region_id (optional; CS-only)
   *   campaign_type (optional)
   *   description (optional)
   *   placeholders (JSON array string; optional)
   */
  static async create(req, res, next) {
    try {
      const f = req.file;
      if (!f) return res.status(400).json({ error: 'file is required' });
      if (f.size > 10 * 1024 * 1024) {
        return res.status(400).json({ error: 'File too large (max 10MB)' });
      }
      const body = req.body || {};
      const errors = validateMetaInput(body);
      if (errors.length) return res.status(400).json({ error: errors.join('; ') });

      if (!ACCEPTED_MIMES.has(f.mimetype) && !['.docx', '.xlsx'].includes(path.extname(f.originalname).toLowerCase())) {
        return res.status(400).json({ error: 'Only .docx or .xlsx templates are accepted' });
      }

      const templateKey = sanitizeBlobFileName(String(body.template_key).trim());
      const flow = body.flow;
      const documentType = body.document_type;
      const regionId = body.region_id ? String(body.region_id) : null;
      const campaignType = body.campaign_type ? String(body.campaign_type) : null;
      const engine = deriveEngine(f.originalname, f.mimetype);
      const latestVersion = await TemplateMasterModel.getLatestVersionForKey(templateKey);
      const newVersion = latestVersion + 1;
      const safeName = `${templateKey}_v${newVersion}${path.extname(f.originalname).toLowerCase()}`;

      // Storage: blob first; fallback to local
      let filePath;
      if (isAzureBlobConfigured()) {
        const container = getDefaultContainerName();
        filePath = `templates/field-fix/active/${safeName}`;
        await uploadBlobBuffer(container, filePath, f.buffer, f.mimetype);
      } else {
        const dir = localStorageRoot(newVersion);
        fs.mkdirSync(dir, { recursive: true });
        const abs = path.join(dir, safeName);
        fs.writeFileSync(abs, f.buffer);
        filePath = `v${newVersion}/${safeName}`;
      }

      // Deactivate any prior active row sharing this key (versioning)
      const previous = await TemplateMasterModel.findByKey(templateKey);
      if (previous && previous.active) {
        await TemplateMasterModel.update(previous.id, { active: false, updated_by: req.user?.id || null });
      }

      const placeholders = parsePlaceholders(body.placeholders);
      const inserted = await TemplateMasterModel.insert({
        template_key: templateKey,
        flow,
        document_type: documentType,
        region_id: regionId,
        wsc_bucket_id: null,
        campaign_type: campaignType,
        file_path: filePath,
        file_name: safeName,
        mime_type: f.mimetype || (engine === 'xlsx' ? XLSX_MIME : DOCX_MIME),
        engine,
        version: newVersion,
        active: true,
        placeholders,
        description: body.description || null,
        created_by: req.user?.id || null,
      });

      // Set this row active via setActive (which deactivates conflicting scopes)
      const activated = await TemplateMasterModel.setActive(inserted.id, true, req.user?.id || null);
      clearTemplateCache();
      res.status(201).json(serialize(activated || inserted));
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /api/templates/:id — toggle active flag or update metadata
   * (description, campaign_type, placeholders).
   */
  static async update(req, res, next) {
    try {
      const row = await TemplateMasterModel.findById(req.params.id);
      if (!row) return res.status(404).json({ error: 'Template not found' });

      const body = req.body || {};
      const patch = {};
      if (typeof body.description === 'string') patch.description = body.description;
      if (typeof body.campaign_type === 'string' || body.campaign_type === null) {
        patch.campaign_type = body.campaign_type;
      }
      if (Array.isArray(body.placeholders) || typeof body.placeholders === 'string') {
        patch.placeholders = parsePlaceholders(body.placeholders);
      }
      patch.updated_by = req.user?.id || null;

      let updated = await TemplateMasterModel.update(req.params.id, patch);

      if (typeof body.active === 'boolean') {
        updated = await TemplateMasterModel.setActive(req.params.id, body.active, req.user?.id || null);
      }

      clearTemplateCache();
      res.json(serialize(updated));
    } catch (error) {
      next(error);
    }
  }

  static async softDelete(req, res, next) {
    try {
      const row = await TemplateMasterModel.softDelete(req.params.id, req.user?.id || null);
      if (!row) return res.status(404).json({ error: 'Template not found' });
      clearTemplateCache();
      res.json(serialize(row));
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/templates/:id/download — admin download the raw template file
   * (useful for editing offline + re-upload as a new version).
   */
  static async download(req, res, next) {
    try {
      const row = await TemplateMasterModel.findById(req.params.id);
      if (!row) return res.status(404).json({ error: 'Template not found' });
      if (isAzureBlobConfigured()) {
        const container = getDefaultContainerName();
        await pipeBlobToResponse(res, container, row.file_path, row.file_name);
        return;
      }
      const abs = path.join(__dirname, '..', 'template_master_files', row.file_path);
      if (!fs.existsSync(abs)) {
        return res.status(404).json({ error: 'Template file missing on disk' });
      }
      res.setHeader('Content-Type', row.mime_type || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${row.file_name}"`);
      return res.sendFile(abs);
    } catch (error) {
      next(error);
    }
  }
}

/* ───────── helpers ───────── */

function validateMetaInput(body) {
  const errors = [];
  if (!body.template_key || !String(body.template_key).trim()) errors.push('template_key is required');
  if (!body.flow || !ALLOWED_FLOWS.has(body.flow)) errors.push("flow must be 'QM' or 'CS'");
  if (!body.document_type || !ALLOWED_DOCUMENT_TYPES.has(body.document_type)) {
    errors.push("document_type must be 'cover_letter', 'work_order', or 'vin_list'");
  }
  if (body.flow === 'QM' && body.region_id) {
    errors.push('region_id must be empty for QM flow templates');
  }
  return errors;
}

function parsePlaceholders(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // fall through
    }
  }
  return [];
}

function serialize(row) {
  if (!row) return null;
  return {
    id: row.id,
    template_key: row.template_key,
    flow: row.flow,
    document_type: row.document_type,
    region_id: row.region_id || null,
    region_code: row.region_code || null,
    region_name: row.region_name || null,
    wsc_bucket_id: row.wsc_bucket_id || null,
    wsc_bucket_code: row.wsc_bucket_code || null,
    wsc_bucket_name: row.wsc_bucket_name || null,
    campaign_type: row.campaign_type || null,
    file_path: row.file_path,
    file_name: row.file_name,
    mime_type: row.mime_type,
    engine: row.engine,
    version: row.version,
    active: row.active,
    placeholders: row.placeholders || [],
    description: row.description || null,
    created_by: row.created_by || null,
    updated_by: row.updated_by || null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
