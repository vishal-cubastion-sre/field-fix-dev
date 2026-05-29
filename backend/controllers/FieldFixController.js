import { FieldFixService } from '../services/FieldFixService.js';
import { pipeBlobToResponse, getFieldFixContainerName } from '../services/AzureBlobStorageService.js';
import { FieldFixDocumentModel } from '../models/FieldFixDocumentModel.js';
import { FieldFixCampaignNotificationService } from '../services/FieldFixCampaignNotificationService.js';
import { isAzureTranslatorConfigured, translateHtmlToMany } from '../services/AzureTranslatorService.js';
import { NOTIFICATION_CONTENT_LOCALES } from '../utils/notificationLocale.js';
import { parseUuid } from '../utils/uuid.js';

const FIELD_FIX_DOCUMENT_TYPES = new Set([
  'cover_letter',
  'work_order',
  'vin_list',
  'qm_document',
  'region_document',
]);

/** undefined = omit field; falsy = clear; truthy = set timestamp now */
function optionalTimestampFlag(value) {
  if (value == null) return undefined;
  return value ? new Date().toISOString() : null;
}

function fieldFixAccessScopeFromQuery(query = {}) {
  const { rc_region_id, gd_country, portal_role } = query;
  return {
    rcRegionId: rc_region_id || null,
    gdCountry: gd_country || null,
    portal_role: portal_role || null,
  };
}

export class FieldFixController {
  static async checkNameExists(req, res, next) {
    try {
      const { name } = req.query;
      if (!name) {
        return res.json({ exists: false });
      }

      const exists = await FieldFixService.checkNameExists(name);
      res.json({ exists });
    } catch (error) {
      next(error);
    }
  }

  static async getAll(req, res, next) {
    try {
      const { rc_region_id, gd_country, portal_role } = req.query;
      const fieldFixes = await FieldFixService.getAllFieldFixes(
        rc_region_id || null,
        req.user || null,
        gd_country || null,
        portal_role || null
      );
      res.json(fieldFixes);
    } catch (error) {
      next(error);
    }
  }

  static async getPaged(req, res, next) {
    try {
      const {
        rc_region_id,
        gd_country,
        page,
        pageSize,
        q,
        view,
        portal_role,
        campaign_type,
        completion_min,
        completion_max,
        progress_bucket,
        status,
        cft_number,
        region_id,
        vehicle_model_id,
        country_names,
        year,
        release_date_from,
        release_date_to,
        include_progress_summary,
      } = req.query;
      const result = await FieldFixService.getFieldFixesPaged({
        user: req.user || null,
        rc_region_id: rc_region_id || null,
        gd_country: gd_country || null,
        page: page ? Number(page) : 1,
        pageSize: pageSize !== undefined ? Number(pageSize) : 10,
        q: q || '',
        view: view || 'all',
        portal_role: portal_role || null,
        campaign_type: campaign_type || null,
        completion_min: completion_min !== undefined ? Number(completion_min) : null,
        completion_max: completion_max !== undefined ? Number(completion_max) : null,
        progress_bucket: progress_bucket || null,
        status: status || null,
        cft_number: cft_number || null,
        region_id: region_id || null,
        vehicle_model_id: vehicle_model_id || null,
        country_names: country_names || null,
        year: year || null,
        release_date_from: release_date_from || null,
        release_date_to: release_date_to || null,
        include_progress_summary: include_progress_summary === 'true' || include_progress_summary === '1',
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  static async getTabCounts(req, res, next) {
    try {
      const { rc_region_id, gd_country, portal_role } = req.query;
      const counts = await FieldFixService.getFieldFixTabCounts({
        user: req.user || null,
        rc_region_id: rc_region_id || null,
        gd_country: gd_country || null,
        portal_role: portal_role || null,
      });
      res.json(counts);
    } catch (error) {
      next(error);
    }
  }

  static async exportListCsv(req, res, next) {
    try {
      const {
        rc_region_id,
        gd_country,
        q,
        view,
        portal_role,
        campaign_type,
        completion_min,
        completion_max,
        progress_bucket,
        status,
        cft_number,
        region_id,
        vehicle_model_id,
        country_names,
        year,
        release_date_from,
        release_date_to,
      } = req.query;
      const rows = await FieldFixService.exportFieldFixListCsv({
        user: req.user || null,
        rc_region_id: rc_region_id || null,
        gd_country: gd_country || null,
        q: q || '',
        view: view || 'all',
        portal_role: portal_role || null,
        campaign_type: campaign_type || null,
        completion_min: completion_min !== undefined ? Number(completion_min) : null,
        completion_max: completion_max !== undefined ? Number(completion_max) : null,
        progress_bucket: progress_bucket || null,
        status: status || null,
        cft_number: cft_number || null,
        region_id: region_id || null,
        vehicle_model_id: vehicle_model_id || null,
        country_names: country_names || null,
        year: year || null,
        release_date_from: release_date_from || null,
        release_date_to: release_date_to || null,
      });

      const header = [
        'FieldFixName',
        'WSCCode',
        'CFTNumber',
        'QMCode',
        'Status',
        'ReleaseDateQM',
        'TargetDate',
        'VINAffected',
        'Version',
      ];
      const escape = (val) => {
        const s = String(val ?? '');
        if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
        return s;
      };
      const lines = [header.join(',')];
      for (const ff of rows) {
        lines.push(
          [
            ff.name,
            ff.wsc_code ?? '',
            ff.cft_number ?? '',
            ff.ff_qm_code_number ?? '',
            ff.status ?? '',
            ff.qm_release_date ?? '',
            ff.target_end_date ?? '',
            ff.total_vins ?? 0,
            ff.version ?? '',
          ]
            .map(escape)
            .join(',')
        );
      }
      const csv = `\uFEFF${lines.join('\n')}`;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="field-fix-list.csv"');
      res.send(csv);
    } catch (error) {
      next(error);
    }
  }

  static async getById(req, res, next) {
    try {
      const { rc_region_id, gd_country, portal_role } = req.query || {};
      const fieldFix = await FieldFixService.getFieldFixById(req.params.id, req.user || null, {
        rcRegionId: rc_region_id || null,
        gdCountry: gd_country || null,
        portal_role: portal_role || null,
      });
      res.json(fieldFix);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }

  /** RC: GD users for VIN countries in the selected WSC scope (header `rc_region_id`). */
  static async getGdRecipients(req, res, next) {
    try {
      const { rc_region_id: rcRegionId } = req.query || {};
      const data = await FieldFixService.getGdRecipientsForFieldFix(
        req.params.id,
        req.user || null,
        rcRegionId || null,
      );
      res.json(data);
    } catch (error) {
      if (error.code === 'FORBIDDEN') {
        return res.status(403).json({ error: 'Forbidden' });
      }
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }

  static async create(req, res, next) {
    try {
      const body = req.body || {};
      if (Array.isArray(body.wscCodes) && body.wscCodes.length > 0) {
        const result = await FieldFixService.createBulkFieldFixes(body, req.user);
        return res.status(201).json(result);
      }

      const fieldFix = await FieldFixService.createFieldFix(body, req.user);
      return res.status(201).json(fieldFix);
    } catch (error) {
      next(error);
    }
  }

  static async previewFalcon(req, res, next) {
    try {
      const body = req.body || {};
      const preview = await FieldFixService.previewWscSegregation(body);
      res.json(preview);
    } catch (error) {
      next(error);
    }
  }

  static async syncFalcon(req, res, next) {
    try {
      const body = req.body || {};
      const result = await FieldFixService.createBulkFieldFixes(
        { ...body, status: body.status || 'pending_fa_staff' },
        req.user
      );
      res.status(201).json({
        ...result,
        message: 'Falcon sync completed (local stub)',
        falcon_mock: {
          // Convenience links for contract-mimic endpoints (Basic Auth required).
          vin_list_endpoint: '/falcon/ffp/vin-list',
          vin_file_endpoint: '/falcon/ffp/vin-file',
          field_fix_portal_batch_csv: '/falcon/grp10/FFP/field-fix-portal-file?date=YYYYMMDD&n=1',
          vin_file_csv: '/falcon/grp10/FFP/VinList/:wsccode.csv',
        },
      });
    } catch (error) {
      next(error);
    }
  }

  static async approve(req, res, next) {
    try {
      const { id } = req.params;
      const { role, remarks, actedBy } = req.body || {};
      if (!role) {
        return res.status(400).json({ error: 'role is required' });
      }
      const fieldFix = await FieldFixService.approveFieldFix(id, role, remarks || '', actedBy || null);
      res.json(fieldFix);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.message?.startsWith('Field fix is not pending') || error.message === 'Invalid approval role') {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async submitCsApproval(req, res, next) {
    try {
      const fieldFix = await FieldFixService.submitToCsApproval(req.params.id, req.user);
      res.json(fieldFix);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (
        error.message?.includes('Only CS-HQ') ||
        error.message?.includes('must be pending') ||
        error.message?.includes('already signed')
      ) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async csApprove(req, res, next) {
    try {
      const { remarks } = req.body || {};
      const fieldFix = await FieldFixService.approveCsApproval(req.params.id, remarks || '', req.user);
      res.json(fieldFix);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (
        error.message?.includes('Only CS Approver') ||
        error.message?.includes('not pending CS approval')
      ) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async csReturn(req, res, next) {
    try {
      const { remarks } = req.body || {};
      const fieldFix = await FieldFixService.returnCsApproval(req.params.id, remarks || '', req.user);
      res.json(fieldFix);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (
        error.message?.includes('Only CS Approver') ||
        error.message?.includes('not pending CS approval') ||
        error.message?.includes('Remarks are required')
      ) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async cshqReturnToQmCreator(req, res, next) {
    try {
      const { remarks } = req.body || {};
      const fieldFix = await FieldFixService.cshqReturnToQmCreator(req.params.id, remarks || '', req.user);
      res.json(fieldFix);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (
        error.message?.includes('Only CS-HQ') ||
        error.message?.includes('must be pending') ||
        error.message?.includes('Remarks are required')
      ) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async returnToPrevious(req, res, next) {
    try {
      const { id } = req.params;
      const { role, remarks, actedBy } = req.body || {};
      if (!role) {
        return res.status(400).json({ error: 'role is required' });
      }
      const fieldFix = await FieldFixService.returnFieldFix(id, role, remarks || '', actedBy || null);
      res.json(fieldFix);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.message?.startsWith('Field fix is not pending') || error.message === 'Invalid approval role') {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async getApprovalHistory(req, res, next) {
    try {
      const history = await FieldFixService.getApprovalHistory(req.params.id);
      const list = Array.isArray(history) ? history : [];
      res.json(list);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }

  static async getRegionReleases(req, res, next) {
    try {
      const releases = await FieldFixService.getRegionReleases(req.params.id);
      res.json(Array.isArray(releases) ? releases : []);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }

  static async upsertRegionRelease(req, res, next) {
    try {
      const { id } = req.params;
      const {
        region_id,
        documents_generated_at,
        released_to_cs_approver_at,
        released_to_rc_at,
        cs_approver_approved_at,
      } = req.body || {};
      if (!region_id) {
        return res.status(400).json({ error: 'region_id is required' });
      }
      const row = await FieldFixService.upsertRegionRelease(
        id,
        region_id,
        {
          documents_generated_at: optionalTimestampFlag(documents_generated_at),
          released_to_cs_approver_at: optionalTimestampFlag(released_to_cs_approver_at),
          released_to_rc_at: optionalTimestampFlag(released_to_rc_at),
          cs_approver_approved_at: optionalTimestampFlag(cs_approver_approved_at),
        },
        req.user || null
      );
      res.json(row);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.statusCode === 400) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async update(req, res, next) {
    try {
      const fieldFix = await FieldFixService.updateFieldFix(req.params.id, req.body, req.user);
      res.json(fieldFix);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.statusCode === 403) {
        return res.status(403).json({ error: error.message });
      }
      if (error.statusCode === 400) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async rcRelease(req, res, next) {
    try {
      const { countries, rcRegionId, rc_region_id } = req.body || {};
      const list = Array.isArray(countries) ? countries : [];
      const fieldFix = await FieldFixService.releaseToGd(
        req.params.id,
        { countries: list, rcRegionId: rcRegionId || rc_region_id || null },
        req.user || null
      );
      res.json(fieldFix);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.statusCode === 403) {
        return res.status(403).json({ error: error.message });
      }
      if (error.statusCode === 400) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async reRelease(req, res, next) {
    try {
      const raw = req.body?.mode ?? req.body?.reReleaseMode;
      const mode = typeof raw === 'string' ? raw.trim().toLowerCase() : raw;
      const targetStep = req.body?.targetStep ?? req.body?.target_step;
      const fieldFix = await FieldFixService.reReleaseFieldFix(req.params.id, mode, req.user || null, {
        targetStep,
      });
      res.json(fieldFix);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.statusCode === 403) {
        return res.status(403).json({ error: error.message });
      }
      if (error.statusCode === 400) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async delete(req, res, next) {
    try {
      await FieldFixService.deleteFieldFix(req.params.id);
      res.json({ message: 'Field fix deleted successfully' });
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }

  static async patchVinValidation(req, res, next) {
    try {
      const updated = await FieldFixService.patchVinValidationState(req.params.id, req.body || {}, req.user || null);
      res.json(updated);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }

  static async uploadVins(req, res, next) {
    try {
      const stepRaw = req.body?.step_number ?? req.body?.stepNumber;
      const stepNumber = stepRaw != null && String(stepRaw).trim() !== '' ? Number(stepRaw) : NaN;
      const file = req.file;
      if (!file?.buffer) {
        return res.status(400).json({ error: 'file is required (multipart field "file")' });
      }
      if (!Number.isFinite(stepNumber)) {
        return res.status(400).json({ error: 'step_number is required' });
      }
      const row = await FieldFixService.uploadVinFileForStep(req.params.id, stepNumber, file, req.user || null);
      res.status(201).json({
        document: {
          id: row.id,
          document_type: row.document_type,
          file_name: row.file_name,
          file_size: row.file_size,
          mime_type: row.mime_type,
        },
      });
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.statusCode === 503 || error.message === 'Azure blob storage is not configured') {
        return res.status(503).json({ error: 'Azure blob storage is not configured' });
      }
      if (
        error.statusCode === 400 ||
        error.message?.includes('Invalid') ||
        error.message?.includes('Unsupported') ||
        error.message?.includes('too large')
      ) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async downloadVinUpload(req, res, next) {
    try {
      const meta = await FieldFixService.getVinUploadDownload(req.params.id, req.params.stepNumber, req.user || null);
      await pipeBlobToResponse(res, meta.containerName, meta.blobPath, meta.fileName);
    } catch (error) {
      if (error.message === 'Field fix not found' || error.message === 'Document not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.statusCode === 503 || error.message === 'Azure blob storage is not configured') {
        return res.status(503).json({ error: 'Azure blob storage is not configured' });
      }
      if (error.statusCode === 400) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async remind(req, res, next) {
    try {
      const result = await FieldFixService.remindPendingApprovers(req.params.id, req.user || null);
      res.json(result);
    } catch (error) {
      if (error.statusCode === 403) {
        return res.status(403).json({ error: error.message || 'Forbidden' });
      }
      if (error.statusCode === 400) {
        return res.status(400).json({ error: error.message || 'Bad request' });
      }
      if (error.statusCode === 404 || error.message === 'Field fix not found') {
        return res.status(404).json({ error: 'Field fix not found' });
      }
      next(error);
    }
  }

  static async exportVins(req, res, next) {
    try {
      const { rc_region_id, gd_country } = req.query || {};
      const { csv, fileName } = await FieldFixService.getFieldFixVinsExportCsvContent(req.params.id, req.user || null, {
        rcRegionId: rc_region_id || null,
        gdCountry: gd_country || null,
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${String(fileName).replace(/"/g, '')}"`);
      res.send(`\ufeff${csv}`);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }

  static async downloadDocument(req, res, next) {
    try {
      const id = parseUuid(req.params.id);
      if (!id) {
        return res.status(400).json({ error: 'Invalid field fix id' });
      }

      const type = String(req.params.type || '').trim();
      if (!FIELD_FIX_DOCUMENT_TYPES.has(type)) {
        return res.status(400).json({ error: 'Invalid document type' });
      }

      const rawRegionId = req.query.region_id || req.query.regionId || null;
      let regionId = null;
      if (rawRegionId != null && String(rawRegionId).trim() !== '') {
        regionId = parseUuid(rawRegionId);
        if (!regionId) {
          return res.status(400).json({ error: 'region_id must be a valid UUID' });
        }
      }

      const gdCountry = req.query.gd_country || req.query.gdCountry || null;
      const rcRegionId = req.query.rc_region_id || req.query.rcRegionId || null;
      const document = await FieldFixService.generateDocument(id, type, {
        regionId,
        gdCountry,
        rcRegionId,
        user: req.user,
      });

      if (document.type === 'blob_pipe') {
        await pipeBlobToResponse(res, document.containerName, document.blobPath, document.fileName);
        return;
      }

      res.setHeader('Content-Type', document.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${document.fileName}"`);

      if (document.type === 'file') {
        return res.sendFile(document.filePath);
      }
      return res.send(document.buffer);
    } catch (error) {
      if (error.message === 'Field fix not found' || error.message === 'Document not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.message === 'Invalid document type') {
        return res.status(400).json({ error: error.message });
      }
      if (error.message === 'Invalid field fix id' || error.message === 'Invalid document path') {
        return res.status(400).json({ error: error.message });
      }
      if (error.message === 'Blob storage is not configured') {
        return res.status(503).json({ error: error.message });
      }
      next(error);
    }
  }

  static async listDocuments(req, res, next) {
    try {
      const regionFilter = typeof req.query?.region_id === 'string' && req.query.region_id.trim() !== ''
        ? req.query.region_id.trim()
        : undefined;
      const rows = await FieldFixDocumentModel.listByFieldFix(req.params.id, regionFilter ? { regionId: regionFilter } : {});
      res.json(rows.map((r) => ({
        id: r.id,
        document_type: r.document_type,
        region_id: r.region_id || null,
        region_name: r.region_name || null,
        region_code: r.region_code || null,
        file_name: r.file_name,
        file_size: r.file_size,
        mime_type: r.mime_type,
        is_auto_generated: r.is_auto_generated,
        created_by: r.created_by || null,
        created_at: r.created_at,
      })));
    } catch (error) {
      next(error);
    }
  }

  static async getFieldFixCampaignNotificationRegions(req, res, next) {
    try {
      const scope = fieldFixAccessScopeFromQuery(req.query);
      const rows = await FieldFixCampaignNotificationService.getAvailableRegions(req.params.id, req.user, scope);
      res.json(rows);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.code === 'FORBIDDEN') {
        return res.status(403).json({ error: 'Forbidden' });
      }
      next(error);
    }
  }

  static async getFieldFixCampaignNotificationCountries(req, res, next) {
    try {
      const notificationId = parseInt(req.params.notificationId, 10);
      if (!Number.isFinite(notificationId)) {
        return res.status(400).json({ error: 'Invalid notification id' });
      }
      const region = req.query.region != null ? String(req.query.region) : null;
      const scope = fieldFixAccessScopeFromQuery(req.query);
      const rows = await FieldFixCampaignNotificationService.getAvailableCountries(
        req.params.id,
        notificationId,
        req.user,
        region,
        scope
      );
      res.json(rows);
    } catch (error) {
      if (error.message === 'Field fix not found' || error.message === 'Notification not found for this field fix') {
        return res.status(404).json({ error: error.message });
      }
      if (error.code === 'FORBIDDEN') {
        return res.status(403).json({ error: 'Forbidden' });
      }
      if (error.code === 'INVALID_RELEASE_REGION') {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async listFieldFixCampaignNotifications(req, res, next) {
    try {
      const scope = fieldFixAccessScopeFromQuery(req.query);
      const rows = await FieldFixCampaignNotificationService.listForFieldFix(req.params.id, req.user, scope);
      res.json(rows);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.code === 'FORBIDDEN' || error.statusCode === 403) {
        return res.status(403).json({ error: error.message || 'Forbidden' });
      }
      next(error);
    }
  }

  static async createFieldFixCampaignNotification(req, res, next) {
    try {
      const scope = fieldFixAccessScopeFromQuery(req.query);
      const notification = await FieldFixCampaignNotificationService.create(
        req.params.id,
        req.user,
        req.body,
        {
          documents: req.files?.documents,
          vin_list: req.files?.vin_list,
        },
        scope
      );
      res.status(201).json(notification);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.code === 'FORBIDDEN' || error.statusCode === 403) {
        return res.status(403).json({ error: error.message || 'Forbidden' });
      }
      if (error.statusCode === 400) {
        return res.status(400).json({ error: error.message });
      }
      if (error.message?.includes('Missing required columns') || error.message?.includes('Excel')) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async translateFieldFixNotificationContent(req, res, next) {
    try {
      const scope = fieldFixAccessScopeFromQuery(req.query);
      await FieldFixService.getFieldFixById(req.params.id, req.user, scope);
      if (!req.user?.roles?.some((r) => ['CS_HQ_USER', 'CS_APPROVER'].includes(r.code || r.role_code))) {
        return res.status(403).json({ error: 'Field fix notifications can only be created by CS users' });
      }
      if (!isAzureTranslatorConfigured()) {
        return res.status(503).json({ error: 'Azure Translator is not configured' });
      }
      const { html, from = 'en', targets = [] } = req.body || {};
      if (typeof html !== 'string' || !html.trim()) {
        return res.status(400).json({ error: 'html is required' });
      }
      if (!Array.isArray(targets) || targets.length === 0) {
        return res.status(400).json({ error: 'targets must be a non-empty array of locale codes' });
      }
      const allowed = new Set(NOTIFICATION_CONTENT_LOCALES.filter((c) => c !== 'en'));
      const filtered = targets.filter((t) => typeof t === 'string' && allowed.has(t));
      if (filtered.length === 0) {
        return res.status(400).json({ error: 'No valid target locales' });
      }
      const translations = await translateHtmlToMany(html, from, filtered);
      res.json({ translations });
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.code === 'FORBIDDEN') {
        return res.status(403).json({ error: 'Forbidden' });
      }
      if (error.name === 'AbortError') {
        return res.status(504).json({ error: 'Translation request timed out' });
      }
      next(error);
    }
  }

  static async uploadTechnicalDocuments(req, res, next) {
    try {
      const rows = await FieldFixService.uploadTechnicalDocuments(req.params.id, req.files, req.user.id);
      res.status(201).json({ documents: rows });
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.statusCode === 503 || error.message === 'Azure blob storage is not configured') {
        return res.status(503).json({ error: 'Azure blob storage is not configured' });
      }
      if (
        error.message?.includes('Unsupported file type') ||
        error.message?.includes('too large') ||
        error.message?.includes('File too large')
      ) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async uploadAdditionalDocuments(req, res, next) {
    try {
      const fieldFixId = req.params.id;
      const kindRaw = typeof req.body?.kind === 'string' ? req.body.kind.trim() : '';
      const regionIdRaw = typeof req.body?.region_id === 'string' && req.body.region_id.trim() !== ''
        ? req.body.region_id.trim()
        : null;
      if (kindRaw !== 'qm_additional' && kindRaw !== 'region_additional') {
        return res.status(400).json({ error: 'kind must be qm_additional or region_additional' });
      }
      if (kindRaw === 'region_additional' && !regionIdRaw) {
        return res.status(400).json({ error: 'region_id is required for region_additional uploads' });
      }
      const files = Array.isArray(req.files) ? req.files : (req.files?.documents || []);
      const rows = await FieldFixService.uploadAdditionalDocuments(
        fieldFixId,
        files,
        { kind: kindRaw, regionId: regionIdRaw },
        req.user?.id
      );
      res.status(201).json({ documents: rows });
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.statusCode === 503 || error.message === 'Azure blob storage is not configured') {
        return res.status(503).json({ error: 'Azure blob storage is not configured' });
      }
      if (error.statusCode === 400 || error.statusCode === 404) {
        return res.status(error.statusCode).json({ error: error.message });
      }
      if (
        error.message?.includes('Unsupported file type') ||
        error.message?.includes('too large') ||
        error.message?.includes('File too large') ||
        error.message?.includes('Invalid document kind') ||
        error.message?.includes('Region is not part') ||
        error.message?.includes('region_id is required')
      ) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async deleteAdditionalDocument(req, res, next) {
    try {
      const result = await FieldFixService.deleteAdditionalDocument(req.params.id, req.params.docId);
      res.json(result);
    } catch (error) {
      if (error.statusCode === 404 || error.message === 'Document not found') {
        return res.status(404).json({ error: 'Document not found' });
      }
      if (error.statusCode === 400 || error.message?.includes('not user-deletable')) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  /**
   * Download an "additional" document by row ID. Pipes the Azure blob.
   * Used for the QM additional + per-region additional uploads (which aren't
   * served by the type-based downloadDocument route, since those rely on
   * generators rather than blob lookups).
   */
  static async downloadAdditionalDocument(req, res, next) {
    try {
      const { id, docId } = req.params;
      const doc = await FieldFixDocumentModel.findByIdForFieldFix(docId, id);
      if (!doc) {
        return res.status(404).json({ error: 'Document not found' });
      }
      if (!doc.file_path) {
        return res.status(404).json({ error: 'Document has no file' });
      }
      const container = getFieldFixContainerName();
      await pipeBlobToResponse(res, container, doc.file_path, doc.file_name);
    } catch (error) {
      next(error);
    }
  }
}

