import { FieldFixService } from '../services/FieldFixService.js';
import { pipeBlobToResponse, getFieldFixContainerName, isAzureBlobConfigured } from '../services/AzureBlobStorageService.js';
import { FieldFixDocumentModel } from '../models/FieldFixDocumentModel.js';
import { FieldFixCampaignNotificationService } from '../services/FieldFixCampaignNotificationService.js';
import { isAzureTranslatorConfigured, translateHtmlToMany } from '../services/AzureTranslatorService.js';
import { NOTIFICATION_CONTENT_LOCALES } from '../utils/notificationLocale.js';
import { parseUuid } from '../utils/uuid.js';
import {
  contentTypeForFieldFixDocumentType,
  sendAttachmentFile,
  sendFieldFixGeneratedDocumentBuffer,
} from '../utils/sendAttachment.js';
import { fieldFixLocalDocumentsStorageRoot } from '../services/documentGeneration/persistGeneratedFieldFixDocument.js';
import * as DocumentOrchestrator from '../services/documentGeneration/DocumentOrchestrator.js';
import { DocumentHistoryModel } from '../models/DocumentHistoryModel.js';
import { resolveQmScopes, resolveCsScopes } from '../services/documentGeneration/RegionWscRuleEngine.js';
import { SignatureService } from '../services/SignatureService.js';
import { FieldFixDocumentShareService } from '../services/FieldFixDocumentShareService.js';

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

/**
 * Map QM approval role -> signature slot used by the cover-letter template.
 *   fa_staff -> FA_STAFF
 *   pst_l4   -> PST_L4
 *   qm_l4    -> QMM_L4
 *   qm_l3    -> QMM_L3
 */
const ROLE_TO_SIGNATURE_SLOT = {
  fa_staff: 'FA_STAFF',
  pst_l4: 'PST_L4',
  qm_l4: 'QMM_L4',
  qm_l3: 'QMM_L3',
  cs_approver: 'CS_APPROVER',
};

function fieldFixAccessScopeFromQuery(query = {}) {
  const { rc_region_id, gd_country, portal_role } = query;
  return {
    rcRegionId: rc_region_id || null,
    gdCountry: gd_country || null,
    portal_role: portal_role || null,
  };
}

/** @returns {string|null} validated field-fix UUID, or null after sending 400 */
function parseFieldFixIdFromParams(req, res) {
  const id = parseUuid(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid field fix id' });
    return null;
  }
  return id;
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
        wsc_code,
        region_id,
        region_ids,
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
        wsc_code: wsc_code || null,
        region_id: region_id || null,
        region_ids: region_ids || null,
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

  static async getWidgetSummary(req, res, next) {
    try {
      const { rc_region_id, gd_country, portal_role } = req.query;
      const rows = await FieldFixService.getWidgetFieldFixSummary({
        user: req.user || null,
        rc_region_id: rc_region_id || null,
        gd_country: gd_country || null,
        portal_role: portal_role || null,
      });
      res.json(rows);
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
        wsc_code,
        region_id,
        region_ids,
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
        wsc_code: wsc_code || null,
        region_id: region_id || null,
        region_ids: region_ids || null,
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

  static async getFalconConfig(req, res) {
    res.json({
      falcon_api_configured: FieldFixService.isFalconApiConfigured(),
    });
  }

  static async previewFalcon(req, res, next) {
    try {
      const body = req.body || {};
      const preview = await FieldFixService.previewWscSegregation(body);
      res.json({
        ...preview,
        falcon_api_configured: FieldFixService.isFalconApiConfigured(),
      });
    } catch (error) {
      next(error);
    }
  }

  static async validateFalconVins(req, res, next) {
    try {
      const body = req.body || {};
      const chassisNumbers =
        body.chassisNumbers ||
        body.chassis_numbers ||
        body.vins ||
        [];
      const fieldFixCode =
        body.fieldFixCode ||
        body.field_fix_code ||
        body.wscCode ||
        body.wsc_code ||
        null;

      const result = await FieldFixService.validateVinsWithFalcon({
        chassisNumbers,
        fieldFixCode,
        fieldFixId: body.fieldFixId || body.field_fix_id || null,
        actingUser: req.user,
      });

      res.json({
        ...result,
        falcon_api_configured: FieldFixService.isFalconApiConfigured(),
        message: 'Falcon VIN validation completed',
      });
    } catch (error) {
      if (error.statusCode === 400) {
        return res.status(400).json({
          error: error.message,
          ...(Array.isArray(error.falconErrors) && { falcon_errors: error.falconErrors }),
        });
      }
      if (error.statusCode === 503) {
        return res.status(503).json({ error: error.message });
      }
      if (error.statusCode === 404) {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }

  static async syncFalconById(req, res, next) {
    try {
      const { id } = req.params;
      const ff = await FieldFixService.getFieldFixById(id, req.user);
      const previewRows = await FieldFixService.buildPreviewRowsFromFieldFix(id);
      const result =
        previewRows.length > 0
          ? await FieldFixService.syncFieldFixToFalconByPreviewRows(ff, previewRows, {
              actingUser: req.user,
              inline: req.body || {},
            })
          : await FieldFixService.syncFieldFixToFalcon(ff, {
              actingUser: req.user,
              inline: req.body || {},
            });
      const fieldFix = await FieldFixService.getFieldFixById(id, req.user);
      const skipped = Boolean(result?.skipped);
      const failed = result?.falcon?.status === 'failed';
      const partial = result?.falcon?.status === 'partial';
      const isResync = Boolean(result?.isResync);
      const successCount = result?.falcon?.successCount;
      const totalRows = result?.falcon?.totalRows;
      res.json({
        fieldFix,
        falcon_sync: result,
        falcon_api_configured: FieldFixService.isFalconApiConfigured(),
        message: skipped
          ? 'Falcon API sync skipped (not configured)'
          : failed
            ? 'Falcon sync failed'
            : partial && successCount != null && totalRows != null
              ? `${successCount} of ${totalRows} field fixes synced to Falcon; some rows failed`
              : isResync
                ? 'Field fix re-synced to Falcon'
                : result?.multiSubmit && successCount != null
                  ? `${successCount} field fix${successCount === 1 ? '' : 'es'} synced to Falcon`
                  : 'Field fix synced to Falcon',
      });
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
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
      let fieldFixes = result?.fieldFixes || [];
      let falconSync = [];
      let falconError = null;
      let falconErrors = null;
      const previewRows = result?.preview?.preview_rows || [];
      try {
        const primary = fieldFixes[0];
        if (previewRows.length > 0 && primary?.id) {
          falconSync = [
            await FieldFixService.syncFieldFixToFalconByPreviewRows(primary, previewRows, {
              actingUser: req.user,
              inline: body,
            }),
          ];
        } else {
          falconSync = await FieldFixService.syncFieldFixesToFalcon(fieldFixes, {
            actingUser: req.user,
            inline: body,
          });
        }
        fieldFixes = await Promise.all(
          fieldFixes.map((ff) => (ff?.id ? FieldFixService.getFieldFixById(ff.id, req.user) : ff))
        );
        result.fieldFixes = fieldFixes;
      } catch (err) {
        if (err.partialResult) {
          falconSync = [err.partialResult];
        }
        falconError = err.message || 'Falcon API sync failed';
        falconErrors = Array.isArray(err.falconErrors) ? err.falconErrors : null;
        fieldFixes = await Promise.all(
          fieldFixes.map((ff) => (ff?.id ? FieldFixService.getFieldFixById(ff.id, req.user) : ff))
        );
        result.fieldFixes = fieldFixes;
      }

      const anySkipped = falconSync.some((r) => r?.skipped);
      const anyFailed = falconSync.some((r) => r?.falcon?.status === 'failed') || Boolean(falconError);
      const anyPartial = falconSync.some((r) => r?.falcon?.status === 'partial');
      const multi = falconSync[0]?.multiSubmit;
      const successCount = falconSync[0]?.falcon?.successCount;
      const totalRows = falconSync[0]?.falcon?.totalRows ?? previewRows.length;
      const message = falconError
        ? 'Field fix saved locally; Falcon API sync failed (see falcon_sync_error_message on the field fix)'
        : anySkipped
          ? 'Field fix saved locally; Falcon API sync skipped (not configured)'
          : anyPartial && successCount != null
            ? `${successCount} of ${totalRows} field fixes synced to Falcon; some rows failed`
            : multi && successCount != null
              ? `${successCount} field fix${successCount === 1 ? '' : 'es'} synced to Falcon`
              : 'Field fix saved and synced to Falcon';

      const payload = {
        ...result,
        message,
        falcon_sync: falconSync,
        falcon_error: falconError,
        ...(falconErrors && { falcon_errors: falconErrors }),
        falcon_api_configured: FieldFixService.isFalconApiConfigured(),
      };

      if (falconError) {
        return res.status(422).json(payload);
      }
      res.status(201).json(payload);
    } catch (error) {
      next(error);
    }
  }

  static async approve(req, res, next) {
    try {
      const { id } = req.params;
      const { role, remarks, actedBy, signature } = req.body || {};
      if (!role) {
        return res.status(400).json({ error: 'role is required' });
      }

      // Capture signature BEFORE approving so the cover letter regenerates
      // with the new slot filled at the next download. The signature is optional
      // for backwards-compat; clients that don't send it can still approve, but
      // the cover-letter image cell for this role will stay empty.
      const slot = ROLE_TO_SIGNATURE_SLOT[role];
      if (slot && signature) {
        try {
          await SignatureService.applySignature({
            fieldFixId: id,
            slot,
            userId: req.user?.id || null,
            source: signature.source || 'profile',
            payload: signature.payload || signature.drawn_data_url || signature.dataUrl || null,
          });
        } catch (sigErr) {
          // Surface clearly so the UI prompts the user to set up their profile
          // signature first, instead of silently approving without a signature.
          if (sigErr.code === 'NO_PROFILE_SIGNATURE') {
            return res.status(400).json({
              error: sigErr.message,
              code: 'NO_PROFILE_SIGNATURE',
            });
          }
          return res.status(400).json({ error: `Signature capture failed: ${sigErr.message}` });
        }
      }

      const fieldFix = await FieldFixService.approveFieldFix(id, role, remarks || '', actedBy || null);

      // Regenerate any active cover letter so the new signature lands on the file.
      // Best-effort; failures here don't block the approval.
      try {
        await DocumentOrchestrator.generate({
          fieldFixId: id,
          flow: 'QM',
          documentTypes: ['cover_letter'],
          regenerate: true,
          actorUser: req.user || null,
          remarks: `Regenerated after ${role} approval`,
        }).catch(() => null);
      } catch {
        // ignore — covered by audit log on the approval row regardless
      }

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
      const { remarks, signature } = req.body || {};
      const fieldFixId = req.params.id;

      if (!signature) {
        return res.status(400).json({
          error: 'Signature is required for CS approval. Use your profile signature or draw one.',
          code: 'SIGNATURE_REQUIRED',
        });
      }

      try {
        await SignatureService.applySignature({
          fieldFixId,
          slot: 'CS_APPROVER',
          userId: req.user?.id || null,
          source: signature.source || 'profile',
          payload: signature.payload || signature.drawn_data_url || signature.dataUrl || null,
        });
      } catch (sigErr) {
        if (sigErr.code === 'NO_PROFILE_SIGNATURE') {
          return res.status(400).json({
            error: sigErr.message,
            code: 'NO_PROFILE_SIGNATURE',
          });
        }
        return res.status(400).json({ error: `Signature capture failed: ${sigErr.message}` });
      }

      const fieldFix = await FieldFixService.approveCsApproval(fieldFixId, remarks || '', req.user);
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
      // Clear any captured QM signatures so the chain re-signs after rework.
      // Best-effort; failures here don't block the return.
      try {
        await SignatureService.clearForFieldFix(id);
      } catch {
        // ignore
      }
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

  static async getVersions(req, res, next) {
    try {
      const { rc_region_id, gd_country, portal_role } = req.query || {};
      const versions = await FieldFixService.getFieldFixVersions(req.params.id, req.user || null, {
        rcRegionId: rc_region_id || null,
        gdCountry: gd_country || null,
        portal_role: portal_role || null,
      });
      res.json(Array.isArray(versions) ? versions : []);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }

  static async getVersionSnapshot(req, res, next) {
    try {
      const { rc_region_id, gd_country, portal_role } = req.query || {};
      const data = await FieldFixService.getFieldFixVersionSnapshot(
        req.params.id,
        req.params.versionLabel,
        req.user || null,
        {
          rcRegionId: rc_region_id || null,
          gdCountry: gd_country || null,
          portal_role: portal_role || null,
        },
      );
      res.json(data);
    } catch (error) {
      if (error.message === 'Field fix not found' || error.statusCode === 404) {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }

  static async getVersionDiff(req, res, next) {
    try {
      const { rc_region_id, gd_country, portal_role } = req.query || {};
      const data = await FieldFixService.getFieldFixVersionDiff(
        req.params.id,
        req.params.versionLabel,
        req.user || null,
        {
          rcRegionId: rc_region_id || null,
          gdCountry: gd_country || null,
          portal_role: portal_role || null,
        },
      );
      res.json(data);
    } catch (error) {
      if (error.message === 'Field fix not found' || error.statusCode === 404) {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }

  static async getRegionReleases(req, res, next) {
    try {
      const releases = await FieldFixService.getRegionReleasesForUser(req.params.id, req.user || null, {
        rc_region_id: req.query.rc_region_id || req.query.rcRegionId || null,
        portal_role: req.query.portal_role || req.query.portalRole || null,
      });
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
      const { countries, rcRegionId, rc_region_id, document_ids, documentIds } = req.body || {};
      const list = Array.isArray(countries) ? countries : [];
      const docIds = document_ids ?? documentIds;
      const id = req.params.id;
      const rcScope = rcRegionId || rc_region_id || null;

      if (Array.isArray(docIds)) {
        const releasedIds = await FieldFixService.getRoReleasedRegionIds(id, req.user || null, {
          rcRegionId: rcScope,
          portalRole: 'ro',
        });
        await FieldFixDocumentShareService.shareRcToGd(id, docIds, req.user || null, {
          countries: list,
          releasedRegionIds: releasedIds,
        });
      }

      const fieldFix = await FieldFixService.releaseToGd(
        id,
        { countries: list, rcRegionId: rcScope },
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

      const wscBucketId = req.query.wsc_bucket_id || req.query.wscBucketId || null;
      const gdCountry = req.query.gd_country || req.query.gdCountry || null;
      const rcRegionId = req.query.rc_region_id || req.query.rcRegionId || null;

      // RO users may only download CS regional artifacts after explicit RC release.
      // GD users may not access QM/CS cover letter or work order (RO cascades dealer docs separately).
      const portalRoleDl = req.query.portal_role || req.query.portalRole || null;
      if (
        req.user &&
        (type === 'cover_letter' || type === 'work_order' || type === 'vin_list')
      ) {
        try {
          const resolvedRegionId = await FieldFixService.resolveRoRegionalDocumentRegionId(
            id,
            req.user,
            {
              regionId,
              rcRegionId,
              portalRole: portalRoleDl,
            },
          );
          if (resolvedRegionId) {
            regionId = resolvedRegionId;
          }
        } catch (e) {
          if (e?.status === 403) {
            return res.status(403).json({
              error: e.message,
              code: e.code || 'RC_DOCUMENTS_NOT_RELEASED',
            });
          }
          throw e;
        }
      }

      const scopeParam = String(req.query.scope || '').trim().toUpperCase();
      const flow = (regionId || scopeParam === 'CS') ? 'CS' : 'QM';
      const previewDraft =
        String(req.query.preview || '').trim().toLowerCase() === 'draft' ||
        String(req.query.draft || '').trim().toLowerCase() === 'true';
      // CS cover letter document preferences (default off until explicitly opted in).
      const includeVinList =
        String(req.query.include_vin_list ?? req.query.includeVinList ?? '').toLowerCase() === 'true';
      const includeMarketName =
        String(req.query.include_market_name ?? req.query.includeMarketName ?? '').toLowerCase() === 'true';

      if (flow === 'CS' && !regionId) {
        return res.status(400).json({
          error:
            'region_id is required for CS regional documents (cover letter, work order, VIN list). ' +
            'Generate or download per region from the CS documents tab.',
          code: 'CS_REGION_REQUIRED',
        });
      }

      // Operational rollback: when FIELD_FIX_DOC_GEN_LEGACY is set to a truthy value
      // we bypass the TemplateResolver/DocumentOrchestrator entirely and serve via
      // the legacy hardcoded renderers below. This gives ops a single-flag escape
      // hatch if a bad template is published before its replacement.
      const useLegacyDocGen = String(process.env.FIELD_FIX_DOC_GEN_LEGACY || '').trim() !== '' &&
        String(process.env.FIELD_FIX_DOC_GEN_LEGACY).toLowerCase() !== 'false' &&
        String(process.env.FIELD_FIX_DOC_GEN_LEGACY) !== '0';

      // Inline preview: always render from the active template + current FF data (no blob cache).
      if (
        previewDraft &&
        !useLegacyDocGen &&
        (type === 'cover_letter' || type === 'work_order' || type === 'vin_list')
      ) {
        try {
          const draft = await DocumentOrchestrator.renderDraft({
            fieldFixId: id,
            documentType: type,
            flow,
            regionId,
            wscBucketId,
            includeVinList,
            includeMarketName,
          });
          await sendFieldFixGeneratedDocumentBuffer(res, draft.buffer, type, draft.fileName);
          return;
        } catch (e) {
          if (e?.code === 'TEMPLATE_NOT_FOUND') {
            return res.status(503).json({ error: e.message, code: e.code });
          }
          if (e?.status === 422) {
            return res.status(422).json({ error: e.message });
          }
          console.warn('[downloadDocument] draft preview failed, falling back:', e?.message);
        }
      }

      // Documents managed by the new orchestrator (cover_letter / work_order / vin_list):
      // serve the active row from blob storage if present; otherwise generate on-demand.
      if (!useLegacyDocGen && (type === 'cover_letter' || type === 'work_order' || type === 'vin_list')) {
        try {
          const { document } = await DocumentOrchestrator.fetchOrGenerate({
            fieldFixId: id,
            documentType: type,
            flow,
            regionId,
            wscBucketId,
            actorUser: req.user,
          });
          if (document && document.file_path) {
            if (FieldFixService.isGdPortalBranch(req.user || null, portalRoleDl)) {
              await FieldFixService.assertGdDocumentAccess(
                req.user,
                portalRoleDl,
                id,
                document.id,
              );
            } else {
              await FieldFixService.assertRoDocumentAccess(id, req.user || null, document, {
                rcRegionId,
                portalRole: portalRoleDl,
              });
            }
            // file_path may be a blob path OR a local relative path; prefer blob when configured.
            if (isAzureBlobConfigured() && !document.file_path.startsWith('field_fix_documents/')) {
              await pipeBlobToResponse(res, getFieldFixContainerName(), document.file_path, document.file_name);
              return;
            }
            // Local fallback: read from disk under backend/
            const path = await import('node:path');
            const fs = await import('node:fs');
            const backendRoot = path.resolve(process.cwd(), 'backend');
            const tryPaths = [
              path.join(backendRoot, document.file_path),
              path.join(process.cwd(), document.file_path),
            ];
            for (const p of tryPaths) {
              if (fs.existsSync(p)) {
                res.setHeader('Content-Type', document.mime_type || 'application/octet-stream');
                res.setHeader('Content-Disposition', `attachment; filename="${document.file_name}"`);
                return res.sendFile(p);
              }
            }
            // Fall through to legacy generation path on miss.
          }
        } catch (e) {
          if (e?.code === 'TEMPLATE_NOT_FOUND') {
            return res.status(503).json({ error: e.message, code: e.code });
          }
          // Fall back to legacy generator for unexpected orchestrator errors.
          console.warn('[downloadDocument] orchestrator path failed, falling back:', e?.message);
        }
      }

      // Legacy path (qm_document / region_document blob pipes; pre-existing generators).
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

      const contentType = contentTypeForFieldFixDocumentType(type);
      const fileName = document.fileName || 'download';

      if (document.type === 'file') {
        sendAttachmentFile(res, document.filePath, {
          contentType,
          fileName,
          rootDir: fieldFixLocalDocumentsStorageRoot(),
        });
        return;
      }

      await sendFieldFixGeneratedDocumentBuffer(res, document.buffer, type, fileName);
      return;
    } catch (error) {
      if (error.message === 'Field fix not found' || error.message === 'Document not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.message === 'Invalid document type') {
        return res.status(400).json({ error: error.message });
      }
      if (
        error.message === 'Invalid field fix id' ||
        error.message === 'Invalid document path' ||
        error.message === 'Invalid content type' ||
        error.message === 'Invalid attachment body'
      ) {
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
      const fieldFixId = parseUuid(req.params.id);
      if (!fieldFixId) {
        return res.status(400).json({ error: 'Invalid field fix id' });
      }

      let regionId;
      const rawRegionId = req.query?.region_id;
      if (typeof rawRegionId === 'string' && rawRegionId.trim() !== '') {
        regionId = parseUuid(rawRegionId);
        if (!regionId) {
          return res.status(400).json({ error: 'region_id must be a valid UUID' });
        }
      }

      let rows = await FieldFixDocumentModel.listByFieldFix(
        fieldFixId,
        regionId !== undefined ? { regionId } : {}
      );

      const portalRole = req.query.portal_role || req.query.portalRole || null;
      const rcRegionId = req.query.rc_region_id || req.query.rcRegionId || null;
      const releasedIds = await FieldFixService.getRoReleasedRegionIds(
        fieldFixId,
        req.user || null,
        { rcRegionId, portalRole },
      );
      if (releasedIds) {
        rows = await FieldFixService.filterDocumentsForRoUser(rows, releasedIds, fieldFixId);
      } else if (FieldFixService.isGdPortalBranch(req.user || null, portalRole)) {
        rows = await FieldFixService.filterDocumentsForGdUser(rows, fieldFixId);
      }

      res.json(rows.map((r) => ({
        id: r.id,
        document_type: r.document_type,
        region_id: r.region_id || null,
        region_name: r.region_name || null,
        region_code: r.region_code || null,
        wsc_bucket_id: r.wsc_bucket_id || null,
        template_master_id: r.template_master_id || null,
        version: r.version || 1,
        status: r.status || 'active',
        superseded_by: r.superseded_by || null,
        file_name: r.file_name,
        file_size: r.file_size,
        mime_type: r.mime_type,
        is_auto_generated: r.is_auto_generated,
        created_by: r.created_by || null,
        created_at: r.created_at,
      })));
    } catch (error) {
      if (error.message === 'Invalid field fix id' || error.message === 'Invalid region id') {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async getFieldFixCampaignNotificationRegions(req, res, next) {
    try {
      const fieldFixId = parseFieldFixIdFromParams(req, res);
      if (!fieldFixId) return;
      const scope = fieldFixAccessScopeFromQuery(req.query);
      const rows = await FieldFixCampaignNotificationService.getAvailableRegions(fieldFixId, req.user, scope);
      res.json(rows);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.statusCode === 400) {
        return res.status(400).json({ error: error.message });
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
      const fieldFixId = parseFieldFixIdFromParams(req, res);
      if (!fieldFixId) return;
      const region = req.query.region != null ? String(req.query.region) : null;
      const scope = fieldFixAccessScopeFromQuery(req.query);
      const rows = await FieldFixCampaignNotificationService.getAvailableCountries(
        fieldFixId,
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
      if (error.statusCode === 400) {
        return res.status(400).json({ error: error.message });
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
      const fieldFixId = parseFieldFixIdFromParams(req, res);
      if (!fieldFixId) return;
      const scope = fieldFixAccessScopeFromQuery(req.query);
      const rows = await FieldFixCampaignNotificationService.listForFieldFix(fieldFixId, req.user, scope);
      res.json(rows);
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.statusCode === 400) {
        return res.status(400).json({ error: error.message });
      }
      if (error.code === 'FORBIDDEN' || error.statusCode === 403) {
        return res.status(403).json({ error: error.message || 'Forbidden' });
      }
      next(error);
    }
  }

  static async createFieldFixCampaignNotification(req, res, next) {
    try {
      const fieldFixId = parseFieldFixIdFromParams(req, res);
      if (!fieldFixId) return;
      const scope = fieldFixAccessScopeFromQuery(req.query);
      const notification = await FieldFixCampaignNotificationService.create(
        fieldFixId,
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
      const fieldFixId = parseFieldFixIdFromParams(req, res);
      if (!fieldFixId) return;
      const scope = fieldFixAccessScopeFromQuery(req.query);
      await FieldFixService.getFieldFixById(fieldFixId, req.user, scope);
      if (
        !req.user?.roles?.some((r) =>
          ['CS_HQ_USER', 'CS_APPROVER', 'RC_USER', 'RC'].includes(r.code || r.role_code)
        )
      ) {
        return res.status(403).json({ error: 'Field fix notifications can only be created by CS or RC users' });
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

  static async uploadGdDealerDocuments(req, res, next) {
    try {
      const files = Array.isArray(req.files) ? req.files : (req.files?.documents || []);
      const rows = await FieldFixService.uploadGdDealerDocuments(
        req.params.id,
        files,
        req.user || null,
        req.user?.id,
      );
      res.status(201).json({ documents: rows });
    } catch (error) {
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      if (error.statusCode === 503 || error.message === 'Azure blob storage is not configured') {
        return res.status(503).json({ error: 'Azure blob storage is not configured' });
      }
      if (error.statusCode === 403) {
        return res.status(403).json({ error: error.message });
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

      const portalRole = req.query.portal_role || req.query.portalRole || null;
      const rcRegionId = req.query.rc_region_id || req.query.rcRegionId || null;
      if (FieldFixService.isGdPortalBranch(req.user || null, portalRole)) {
        try {
          await FieldFixService.assertGdDocumentAccess(req.user, portalRole, id, docId);
        } catch (e) {
          if (e?.status === 403) {
            return res.status(403).json({ error: e.message, code: e.code || 'GD_DOCUMENTS_NOT_AVAILABLE' });
          }
          throw e;
        }
      } else {
        try {
          await FieldFixService.assertRoDocumentAccess(id, req.user || null, doc, {
            rcRegionId,
            portalRole,
          });
        } catch (e) {
          if (e?.status === 403) {
            return res.status(403).json({ error: e.message, code: e.code || 'RC_DOCUMENTS_NOT_RELEASED' });
          }
          throw e;
        }
      }

      const container = getFieldFixContainerName();
      await pipeBlobToResponse(res, container, doc.file_path, doc.file_name);
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /:id/documents/generate
   * Body: {
   *   types: Array<'cover_letter'|'work_order'|'vin_list'>,
   *   scope: 'QM'|'CS',
   *   region_id?: string,
   *   wsc_bucket_id?: string,
   *   regenerate?: boolean,
   *   remarks?: string,
   * }
   * Returns: { documents: [...], details: [...], isRegeneration: boolean }
   */
  static async generateDocuments(req, res, next) {
    try {
      const { id } = req.params;
      const body = req.body || {};
      const flow = body.scope === 'CS' ? 'CS' : 'QM';
      const types = Array.isArray(body.types) ? body.types.filter(Boolean) : [];
      if (types.length === 0) {
        return res.status(400).json({ error: 'types must be a non-empty array' });
      }
      // Honour the rollback switch — refuse to call the new pipeline when ops has flipped
      // FIELD_FIX_DOC_GEN_LEGACY on. Callers should rely on the legacy download path instead.
      const legacy = String(process.env.FIELD_FIX_DOC_GEN_LEGACY || '').trim();
      if (legacy !== '' && legacy.toLowerCase() !== 'false' && legacy !== '0') {
        return res.status(503).json({
          error: 'Document generation pipeline is in legacy-rollback mode (FIELD_FIX_DOC_GEN_LEGACY). ' +
            'Use the legacy download endpoint instead, or clear the flag to re-enable orchestrated generation.',
          code: 'DOC_GEN_LEGACY_MODE',
        });
      }
      const result = await DocumentOrchestrator.generate({
        fieldFixId: id,
        flow,
        documentTypes: types,
        regionId: body.region_id || body.regionId || null,
        wscBucketId: body.wsc_bucket_id || body.wscBucketId || null,
        regenerate: Boolean(body.regenerate),
        actorUser: req.user || null,
        remarks: body.remarks || null,
        includeVinList: body.include_vin_list === true || body.includeVinList === true,
        includeMarketName: body.include_market_name === true || body.includeMarketName === true,
      });
      res.json(result);
    } catch (error) {
      if (error.status === 404) {
        return res.status(404).json({ error: error.message });
      }
      if (error.status === 422) {
        return res.status(422).json({ error: error.message });
      }
      if (error.code === 'TEMPLATE_NOT_FOUND') {
        return res.status(503).json({ error: error.message, code: error.code });
      }
      next(error);
    }
  }

  /**
   * GET /:id/documents/:docId/preview
   * Streams the generated artifact inline (Content-Disposition: inline) so the
   * frontend can render it in an iframe / object. For .docx/.xlsx the browser
   * will typically prompt to download; the frontend should call this when it
   * wants to embed a PDF preview generated offline (libreoffice service).
   * For now we serve the raw file inline; PDF conversion is a future ops add-on.
   */
  static async previewDocument(req, res, next) {
    try {
      const { id, docId } = req.params;
      const doc = await FieldFixDocumentModel.findByIdForFieldFix(docId, id);
      if (!doc) {
        return res.status(404).json({ error: 'Document not found' });
      }
      if (!doc.file_path) {
        return res.status(404).json({ error: 'Document has no file' });
      }
      const portalRole = req.query.portal_role || req.query.portalRole || null;
      const rcRegionId = req.query.rc_region_id || req.query.rcRegionId || null;
      if (FieldFixService.isGdPortalBranch(req.user || null, portalRole)) {
        await FieldFixService.assertGdDocumentAccess(req.user, portalRole, id, docId);
      } else {
        await FieldFixService.assertRoDocumentAccess(id, req.user || null, doc, {
          rcRegionId,
          portalRole,
        });
      }
      // Log a viewed/downloaded history row (best-effort, non-blocking)
      DocumentHistoryModel.insert({
        document_id: docId,
        field_fix_id: id,
        document_type: doc.document_type,
        action: 'viewed',
        actor_user_id: req.user?.id || null,
        scope_region_id: doc.region_id || null,
        scope_wsc_bucket_id: doc.wsc_bucket_id || null,
        template_master_id: doc.template_master_id || null,
        version: doc.version || 1,
      }).catch(() => { /* ignore */ });

      // Inline-preferred Content-Disposition so PDF/iframe rendering works.
      if (isAzureBlobConfigured() && !doc.file_path.startsWith('field_fix_documents/')) {
        const container = getFieldFixContainerName();
        // pipeBlobToResponse defaults to attachment; for preview we override after pipe.
        res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
        res.setHeader('Content-Disposition', `inline; filename="${doc.file_name}"`);
        await pipeBlobToResponse(res, container, doc.file_path, doc.file_name);
        return;
      }
      const path = await import('node:path');
      const fs = await import('node:fs');
      const backendRoot = path.resolve(process.cwd(), 'backend');
      const candidates = [
        path.join(backendRoot, doc.file_path),
        path.join(process.cwd(), doc.file_path),
      ];
      for (const p of candidates) {
        if (fs.existsSync(p)) {
          res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
          res.setHeader('Content-Disposition', `inline; filename="${doc.file_name}"`);
          return res.sendFile(p);
        }
      }
      return res.status(404).json({ error: 'Document file missing on storage' });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /:id/documents/:docId/history
   * Returns the full document_history rows (oldest first) for a doc.
   */
  static async getDocumentHistory(req, res, next) {
    try {
      const { id, docId } = req.params;
      const doc = await FieldFixDocumentModel.findByIdForFieldFix(docId, id);
      if (!doc) {
        return res.status(404).json({ error: 'Document not found' });
      }
      const rows = await DocumentHistoryModel.listForDocument(docId);
      res.json(rows.map((r) => ({
        id: r.id,
        action: r.action,
        actor_user_id: r.actor_user_id,
        actor_name: r.actor_name,
        actor_email: r.actor_email,
        actor_role: r.actor_role,
        version: r.version,
        scope_region_id: r.scope_region_id,
        scope_wsc_bucket_id: r.scope_wsc_bucket_id,
        template_master_id: r.template_master_id,
        remarks: r.remarks,
        metadata: r.metadata,
        created_at: r.created_at,
      })));
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /:id/documents/scopes
   * Returns the list of resolvable QM (wsc_buckets) and CS (regions) scopes
   * derived from this field fix's current VINs. Used by the Documents tab UI
   * to render per-scope cards and the "generate" buttons.
   */
  static async getCsRcSharePickList(req, res, next) {
    try {
      const { id, regionId } = req.params;
      const pick = await FieldFixDocumentShareService.listPickListForCsToRc(id, regionId);
      res.json(pick);
    } catch (error) {
      if (error.statusCode === 400) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async shareCsToRc(req, res, next) {
    try {
      const { id, regionId } = req.params;
      const { document_ids, documentIds } = req.body || {};
      const docIds = document_ids ?? documentIds;
      const share = await FieldFixDocumentShareService.shareCsToRc(
        id,
        regionId,
        docIds,
        req.user || null,
      );
      const row = await FieldFixService.upsertRegionRelease(
        id,
        regionId,
        { released_to_rc_at: optionalTimestampFlag(true) },
        req.user || null,
      );
      res.json({ ...share, region_release: row });
    } catch (error) {
      if (error.statusCode === 400) {
        return res.status(400).json({ error: error.message });
      }
      if (error.statusCode === 403) {
        return res.status(403).json({ error: error.message });
      }
      if (error.message === 'Field fix not found') {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }

  static async getRcGdSharePickList(req, res, next) {
    try {
      const { id } = req.params;
      const rcRegionId = req.query.rc_region_id || req.query.rcRegionId || null;
      const releasedIds = await FieldFixService.getRoReleasedRegionIds(id, req.user || null, {
        rcRegionId,
        portalRole: 'ro',
      });
      const pick = await FieldFixDocumentShareService.listPickListForRcToGd(id, releasedIds || new Set());
      res.json(pick);
    } catch (error) {
      next(error);
    }
  }

  static async getDocumentScopes(req, res, next) {
    try {
      const { id } = req.params;
      const [qm, cs] = await Promise.all([resolveQmScopes(id), resolveCsScopes(id)]);
      const countrySet = new Set();
      let qmFieldVinCount = 0;
      for (const s of qm) {
        qmFieldVinCount += Number(s.vin_count) || 0;
        for (const name of s.country_names || []) {
          const trimmed = String(name || '').trim();
          if (trimmed) countrySet.add(trimmed);
        }
      }
      res.json({
        /** @deprecated Per-bucket QM scopes — UI uses `qm_field` for work order / VIN list. */
        qm: qm.map((s) => ({
          wsc_bucket_id: s.wsc_bucket_id,
          bucket_code: s.bucket_code,
          bucket_name: s.bucket_name,
          country_names: s.country_names,
          vin_count: s.vin_count,
        })),
        qm_field: {
          country_names: [...countrySet].sort((a, b) => a.localeCompare(b)),
          vin_count: qmFieldVinCount,
        },
        cs: cs.map((s) => ({
          region_id: s.region_id,
          region_code: s.region_code,
          region_name: s.region_name,
          country_names: s.country_names,
          vin_count: s.vin_count,
        })),
      });
    } catch (error) {
      next(error);
    }
  }
}

