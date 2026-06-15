import XLSX from 'xlsx';
import { NotificationMasterModel } from '../models/NotificationMasterModel.js';
import { NotificationVinModel } from '../models/NotificationVinModel.js';
import { NotificationDocumentModel } from '../models/NotificationDocumentModel.js';
import { UserNotificationModel } from '../models/UserNotificationModel.js';
import { NotificationReleaseModel } from '../models/NotificationReleaseModel.js';
import { BroadcastTargetModel } from '../models/BroadcastTargetModel.js';
import { EventHubService } from './EventHubService.js';
import { emitToUsers } from '../realtime/notificationSocket.js';
import pool from '../config/database.js';
import { resolveDisplayContentHtml, resolveDisplayContentLocale } from '../utils/notificationLocale.js';
import {
  isNotificationBlobConfigured,
  sanitizeNotificationBlobFileName,
  uploadNotificationBlobBufferSafe,
} from './NotificationBlobStorageService.js';
import {
  downloadBlobToBuffer,
  getFieldFixContainerName,
  isAzureBlobConfigured,
} from './AzureBlobStorageService.js';
import { FieldFixDocumentModel } from '../models/FieldFixDocumentModel.js';
import { FieldFixModel } from '../models/FieldFixModel.js';
import { sendCampaignReleaseEmails } from './campaignNotificationEmail.js';
import {
  sendCampaignFieldFixNotification,
  FIELD_FIX_CAMPAIGN_EMT_TYPES,
} from './FieldFixEmailService.js';
import { createLogger, azureErrorMeta } from '../utils/logger.js';
import { parseExternalEmailList, findUsersByNormalizedEmails } from '../utils/manualEmailRecipients.js';
import { parseUuid } from '../utils/uuid.js';

const log = createLogger('CampaignNotificationService');

const REQUIRED_VIN_COLUMNS = ['TYPE', 'VIN', 'Engine Type', 'Engine No', 'Production Date'];

/** Cache gd_regioncenter-derived matcher (small table); avoids repeated queries per hot path. */
const REGION_MATCHER_TTL_MS = 5 * 60 * 1000;
let regionSameCenterMemo = { matcher: null, expiresAt: 0 };

function normRegionToken(s) {
  return String(s ?? '').trim().toLowerCase();
}

function buildSameCenterMatcherFromRows(rows) {
  const tokenToId = new Map();
  for (const row of rows) {
    const id = row.regioncenter_id;
    if (row.regioncenter_code != null && String(row.regioncenter_code).trim() !== '') {
      tokenToId.set(normRegionToken(row.regioncenter_code), id);
    }
    if (row.regioncenter_name != null && String(row.regioncenter_name).trim() !== '') {
      tokenToId.set(normRegionToken(row.regioncenter_name), id);
    }
  }
  // When name duplicates code (e.g. both "EU" or both "APAC"), UI may send full region labels.
  const extraAliasesWhenCodeEqualsName = {
    eu: ['europe'],
    apac: ['asia pacific', 'asia-pacific', 'asiapacific'],
  };
  for (const row of rows) {
    const code = row.regioncenter_code != null ? normRegionToken(row.regioncenter_code) : '';
    const name = row.regioncenter_name != null ? normRegionToken(row.regioncenter_name) : '';
    if (!code || code !== name) continue;
    const aliases = extraAliasesWhenCodeEqualsName[code];
    if (!aliases) continue;
    for (const a of aliases) {
      tokenToId.set(a, row.regioncenter_id);
    }
  }
  return (a, b) => {
    const na = normRegionToken(a);
    const nb = normRegionToken(b);
    if (!na || !nb) return na === nb;
    if (na === nb) return true;
    const ia = tokenToId.get(na);
    const ib = tokenToId.get(nb);
    return ia != null && ib != null && ia === ib;
  };
}

async function getCachedRegionSameCenterMatcher() {
  const now = Date.now();
  if (regionSameCenterMemo.matcher && now < regionSameCenterMemo.expiresAt) {
    return regionSameCenterMemo.matcher;
  }
  const { rows } = await pool.query(
    'SELECT regioncenter_id, regioncenter_code, regioncenter_name FROM gd_regioncenter'
  );
  const matcher = buildSameCenterMatcherFromRows(rows);
  regionSameCenterMemo = { matcher, expiresAt: now + REGION_MATCHER_TTL_MS };
  return matcher;
}

export class CampaignNotificationService {

  static async createNotification(data, documentFiles, vinFile, userId) {
    const master = await NotificationMasterModel.create({
      ...data,
      created_by: userId
    });

    const notificationId = master.notification_id;

    if (vinFile && data.notification_type !== 'Broadcast') {
      if (!vinFile.buffer) {
        throw new Error('VIN list upload buffer missing');
      }
      const vins = this.parseVinRowsFromExcelBuffer(vinFile.buffer);

      const safe = sanitizeNotificationBlobFileName(vinFile.originalname);
      const blobPath = `campaign-notifications/${notificationId}/vin/${Date.now()}-${Math.round(Math.random() * 1e9)}-${safe}`;
      const vinUploaded = await uploadNotificationBlobBufferSafe(
        blobPath,
        vinFile.buffer,
        vinFile.mimetype || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        {
          notificationId,
          fileName: vinFile.originalname,
          uploadedBy: userId,
          uploadType: 'vinList',
        }
      );
      if (vinUploaded) {
        await NotificationMasterModel.updateVinListFile(notificationId, blobPath, vinFile.originalname);
      } else {
        log.error('Notification VIN list file not saved — blob upload failed', {
          notificationId,
          fileName: vinFile.originalname,
          uploadedBy: userId,
          blobPath,
        });
      }

      if (vins.length > 0) {
        await NotificationVinModel.bulkInsert(notificationId, vins);
        await NotificationMasterModel.updateVinCount(notificationId, vins.length);
        master.vin_count = vins.length;
      }
    }

    if (documentFiles && documentFiles.length > 0) {
      for (const file of documentFiles) {
        if (!file.buffer) throw new Error('Document upload buffer missing');
        const safe = sanitizeNotificationBlobFileName(file.originalname);
        const filePath = `campaign-notifications/${notificationId}/documents/${Date.now()}-${Math.round(Math.random() * 1e9)}-${safe}`;
        const docUploaded = await uploadNotificationBlobBufferSafe(
          filePath,
          file.buffer,
          file.mimetype || 'application/octet-stream',
          {
            notificationId,
            fileName: file.originalname,
            uploadedBy: userId,
            uploadType: 'notificationDocument',
          }
        );
        if (docUploaded) {
          await NotificationDocumentModel.create({
            notification_id: notificationId,
            file_name: file.originalname,
            file_path: filePath,
            uploaded_by: userId
          });
        } else {
          log.error('Notification document not saved — blob upload failed', {
            notificationId,
            fileName: file.originalname,
            uploadedBy: userId,
            blobPath: filePath,
          });
        }
      }
    }

    return await NotificationMasterModel.findById(notificationId);
  }

  /**
   * Copy Field Fix blob documents onto a campaign notification (after create).
   */
  static async copyFieldFixDocumentsToNotification(notificationId, fieldFixId, userId, _opts = {}) {
    const safeFieldFixId = parseUuid(fieldFixId);
    if (!safeFieldFixId) {
      throw new Error('Invalid field fix id');
    }
    if (!isNotificationBlobConfigured() || !isAzureBlobConfigured()) {
      log.error('Cannot copy field fix documents — notification blob storage not configured', {
        notificationId,
        fieldFixId: safeFieldFixId,
        storageMode: isNotificationBlobConfigured() ? 'azureBlob' : 'unconfigured',
      });
      return;
    }
    const docs = await FieldFixDocumentModel.listByFieldFixId(safeFieldFixId);
    const container = getFieldFixContainerName();
    const master = await NotificationMasterModel.findById(notificationId);
    if (!master || master.notification_type === 'Broadcast') return;

    const sortedDocs = [...docs].sort((a, b) => {
      const rank = (d) => {
        const t = String(d?.document_type || '');
        if (t === 'vin_list') return 0;
        if (/^vin_upload_step_\d+$/.test(t)) return 1;
        return 2;
      };
      return rank(a) - rank(b);
    });

    for (const doc of sortedDocs) {
      if (!doc?.file_path) continue;
      const dtype = String(doc.document_type || '');
      try {
        const buffer = await downloadBlobToBuffer(container, doc.file_path);
        if (!buffer?.length) continue;

        if (dtype === 'vin_list' || /^vin_upload_step_\d+$/.test(dtype)) {
          try {
            const vins = this.parseVinRowsFromExcelBuffer(buffer);
            await this.mergeVinsIntoNotification(notificationId, vins);
          } catch {
            /* unreadable vin workbook */
          }
          continue;
        }

        const copyTypes = new Set([
          'cover_letter',
          'work_order',
          'qm_document',
          'region_document',
          'other',
        ]);
        if (!copyTypes.has(dtype)) continue;

        const safe = sanitizeNotificationBlobFileName(doc.file_name || 'document');
        const filePath = `campaign-notifications/${notificationId}/documents/${Date.now()}-${Math.round(Math.random() * 1e9)}-${safe}`;
        const docCopied = await uploadNotificationBlobBufferSafe(
          filePath,
          buffer,
          doc.mime_type || 'application/octet-stream',
          {
            notificationId,
            fieldFixId,
            fileName: doc.file_name || safe,
            uploadedBy: userId,
            uploadType: 'fieldFixDocumentCopy',
            sourceDocumentType: dtype,
            sourceBlobPath: doc.file_path,
          }
        );
        if (!docCopied) {
          log.error('Field fix document copy to notification failed — blob upload failed', {
            notificationId,
            fieldFixId,
            fileName: doc.file_name,
            sourceBlobPath: doc.file_path,
            documentType: dtype,
          });
          continue;
        }
        await NotificationDocumentModel.create({
          notification_id: notificationId,
          file_name: doc.file_name || safe,
          file_path: filePath,
          uploaded_by: userId,
        });
      } catch (err) {
        log.error('Field fix document copy to notification failed', azureErrorMeta(err, {
          notificationId,
          fieldFixId,
          sourceBlobPath: doc.file_path,
          documentType: dtype,
          fileName: doc.file_name,
        }));
      }
    }
  }

  /**
   * Merge field fix VIN rows onto a notification (deduped by VIN; existing rows win).
   */
  static async copyFieldFixVinsToNotification(notificationId, fieldFixId, _opts = {}) {
    const safeFieldFixId = parseUuid(fieldFixId);
    if (!safeFieldFixId) {
      throw new Error('Invalid field fix id');
    }
    const master = await NotificationMasterModel.findById(notificationId);
    if (!master || master.notification_type === 'Broadcast') return;

    const ffVins = await FieldFixModel.getVins(safeFieldFixId);
    if (!ffVins.length) return;

    const mapped = ffVins
      .map((row) => this.mapFieldFixVinToNotificationVin(row))
      .filter((row) => row.vin);

    await this.mergeVinsIntoNotification(notificationId, mapped);
  }

  /**
   * Add VIN rows that are not already on the notification; refresh vin_count.
   */
  static async mergeVinsIntoNotification(notificationId, incomingVins = []) {
    const rows = Array.isArray(incomingVins) ? incomingVins : [];
    if (rows.length === 0) {
      const count = await NotificationVinModel.countByNotificationId(notificationId);
      if (count > 0) await NotificationMasterModel.updateVinCount(notificationId, count);
      return;
    }

    const existing = await NotificationVinModel.findByNotificationId(notificationId);
    const seen = new Set(existing.map((r) => String(r.vin || '').trim().toUpperCase()).filter(Boolean));

    const toAdd = [];
    for (const raw of rows) {
      const vin = String(raw?.vin || '').trim().toUpperCase();
      if (!vin || seen.has(vin)) continue;
      seen.add(vin);
      toAdd.push({
        vehicle_type: raw?.vehicle_type ?? null,
        vin,
        engine_type: raw?.engine_type ?? null,
        engine_no: raw?.engine_no ?? null,
        production_date: raw?.production_date ?? null,
      });
    }

    if (toAdd.length > 0) {
      await NotificationVinModel.bulkInsert(notificationId, toAdd);
    }

    const total = existing.length + toAdd.length;
    if (total > 0) {
      await NotificationMasterModel.updateVinCount(notificationId, total);
    }
  }

  /** Build and attach a single Excel from all notification VIN rows (combined list). */
  static async regenerateNotificationVinListFile(notificationId, fileName = 'vin-list-combined.xlsx') {
    if (!isNotificationBlobConfigured()) return;

    const vins = await NotificationVinModel.findByNotificationId(notificationId);
    if (!vins.length) return;

    const buffer = this.buildNotificationVinExcelBuffer(vins);
    const safe = sanitizeNotificationBlobFileName(fileName);
    const blobPath = `campaign-notifications/${notificationId}/vin/${Date.now()}-${Math.round(Math.random() * 1e9)}-${safe}`;
    const uploaded = await uploadNotificationBlobBufferSafe(
      blobPath,
      buffer,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      {
        notificationId,
        fileName,
        uploadType: 'vinListRegenerated',
      }
    );
    if (uploaded) {
      await NotificationMasterModel.updateVinListFile(notificationId, blobPath, fileName);
    } else {
      log.error('Regenerated VIN list file not saved — blob upload failed', {
        notificationId,
        fileName,
        blobPath,
      });
    }
  }

  static mapFieldFixVinToNotificationVin(row) {
    const prod = row?.production_date;
    let production_date = null;
    if (prod != null && prod !== '') {
      if (prod instanceof Date && !Number.isNaN(prod.getTime())) {
        production_date = prod.toISOString().split('T')[0];
      } else {
        const s = String(prod).trim();
        production_date = s.includes('T') ? s.split('T')[0] : s.slice(0, 10) || null;
      }
    }
    const vehicleType =
      row?.vehicle_type != null && String(row.vehicle_type).trim() !== ''
        ? String(row.vehicle_type).trim()
        : row?.model_name != null && String(row.model_name).trim() !== ''
          ? String(row.model_name).trim()
          : null;
    return {
      vehicle_type: vehicleType,
      vin: String(row?.vin || '').trim().toUpperCase(),
      engine_type: row?.engine_type != null ? String(row.engine_type) : null,
      engine_no: row?.engine_no != null ? String(row.engine_no) : null,
      production_date,
    };
  }

  static buildNotificationVinExcelBuffer(vins = []) {
    const rows = (Array.isArray(vins) ? vins : []).map((v) => ({
      TYPE: v.vehicle_type || '',
      VIN: v.vin || '',
      'Engine Type': v.engine_type || '',
      'Engine No': v.engine_no || '',
      'Production Date': v.production_date || '',
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{}], {
      header: REQUIRED_VIN_COLUMNS,
    });
    XLSX.utils.book_append_sheet(wb, ws, 'VIN List');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  }

  static parseVinExcel(filePath) {
    const workbook = XLSX.readFile(filePath);
    return this._parseVinWorkbook(workbook);
  }

  static parseVinExcelFromBuffer(buffer) {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    return this._parseVinWorkbook(workbook);
  }

  static parseVinRowsFromExcelBuffer(buffer) {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    try {
      return this._parseVinWorkbook(workbook);
    } catch {
      return this._parseFieldFixVinWorkbook(workbook);
    }
  }

  static _parseFieldFixVinWorkbook(workbook) {
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) throw new Error('Excel file has no sheets');

    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
    if (rows.length === 0) throw new Error('Excel file is empty');

    const normalizeKey = (key) => {
      const lower = String(key || '').trim().toLowerCase();
      if (lower === 'type' || lower === 'vehicle type') return 'vehicle_type';
      if (lower === 'vin') return 'vin';
      if (lower === 'engine type') return 'engine_type';
      if (lower === 'engine no' || lower === 'engine number') return 'engine_no';
      if (lower === 'production date') return 'production_date';
      return null;
    };

    return rows
      .map((row) => {
        const mapped = {};
        for (const [key, value] of Object.entries(row)) {
          const normalized = normalizeKey(key);
          if (normalized) {
            mapped[normalized] = value !== '' && value != null ? String(value) : null;
          }
        }
        return mapped;
      })
      .filter((r) => r.vin);
  }

  static _parseVinWorkbook(workbook) {
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) throw new Error('Excel file has no sheets');

    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });

    if (rows.length === 0) throw new Error('Excel file is empty');

    const headers = Object.keys(rows[0]);
    const missing = REQUIRED_VIN_COLUMNS.filter(col =>
      !headers.some(h => h.trim().toLowerCase() === col.toLowerCase())
    );
    if (missing.length > 0) {
      throw new Error(`Missing required columns: ${missing.join(', ')}. Expected: ${REQUIRED_VIN_COLUMNS.join(', ')}`);
    }

    const normalizeKey = (key) => {
      const lower = key.trim().toLowerCase();
      if (lower === 'type') return 'vehicle_type';
      if (lower === 'vin') return 'vin';
      if (lower === 'engine type') return 'engine_type';
      if (lower === 'engine no') return 'engine_no';
      if (lower === 'production date') return 'production_date';
      return null;
    };

    return rows.map(row => {
      const mapped = {};
      for (const [key, value] of Object.entries(row)) {
        const normalized = normalizeKey(key);
        if (normalized) {
          mapped[normalized] = value !== '' ? String(value) : null;
        }
      }
      return mapped;
    }).filter(r => r.vin);
  }

  // QM releases notification to all CS users (Field Fix–origin drafts use pending_with CS + field_fix_id)
  static async releaseToCS(notificationId, releasedByUserId) {
    const notification = await NotificationMasterModel.findById(notificationId);
    if (!notification) throw new Error('Notification not found');
    if (notification.status !== 'draft') throw new Error('Only draft notifications can be released to CS');

    const isFieldFixOrigin =
      notification.field_fix_id != null ||
      String(notification.notification_origin || '').toLowerCase() === 'field_fix';
    const pending = String(notification.pending_with || '').toUpperCase();
    const okPending = pending === 'QM' || (isFieldFixOrigin && pending === 'CS');
    if (!okPending) {
      throw new Error('Only draft notifications can be released to CS');
    }

    const csUsers = await this.findUsersByRoleCodes(['CS_HQ_USER', 'CS_APPROVER']);
    if (csUsers.length === 0) throw new Error('No CS users found');

    const userIds = csUsers.map(u => u.id);
    await UserNotificationModel.bulkCreate(notificationId, userIds, 'cs');

    const fromRole = isFieldFixOrigin ? 'CS' : 'QM';
    await NotificationReleaseModel.create({
      notification_id: notificationId,
      released_by: releasedByUserId,
      from_role: fromRole,
      to_role: 'CS'
    });

    const updated = await NotificationMasterModel.updateStatus(notificationId, 'released_to_cs', 'CS');

    log.info('Releasing notification to CS', {
      notificationId,
      targetCount: userIds.length,
      releasedBy: releasedByUserId,
    });
    await EventHubService.publishNotificationEvent(notification, 'cs', userIds);

    emitToUsers(userIds, 'campaign_notification:new', {
      notificationId: notificationId,
      level: 'cs',
    });

    void sendCampaignReleaseEmails(updated, userIds, {}).catch((e) =>
      log.error('releaseToCS email failed', { err: e, notificationId: updated.notification_id })
    );

    return { notification: updated, targetCount: userIds.length };
  }

  static async _dispatchReleaseEmails(notification, updated, userIds, opts = {}) {
    const master = updated || notification;
    const fieldFixId = master?.field_fix_id;
    const useEmt =
      fieldFixId != null &&
      FIELD_FIX_CAMPAIGN_EMT_TYPES.has(String(master.notification_type || ''));
    if (useEmt) {
      const ff = await FieldFixModel.findById(fieldFixId);
      if (ff) {
        sendCampaignFieldFixNotification(updated, ff, opts.emtEvent, {
          regionNames: opts.regionNames,
          countryNames: opts.countryNames,
        });
        return;
      }
    }
    void sendCampaignReleaseEmails(updated, userIds, opts.campaignEmailOpts || {}).catch((e) =>
      log.error(`${opts.logLabel || 'release'} email failed`, {
        err: e,
        notificationId: updated.notification_id,
      })
    );
  }

  // CS releases notification to RC users in selected regions.
  // Field Fix–origin drafts (pending_with CS) may call this directly: promote to released_to_cs
  // without fan-out to all CS users, then perform the normal RC release.
  static async releaseToRC(notificationId, releasedByUserId, targetRegions) {
    let notification = await NotificationMasterModel.findById(notificationId);
    if (!notification) throw new Error('Notification not found');
    if (!targetRegions || targetRegions.length === 0) throw new Error('At least one region must be selected');

    const regions = Array.isArray(targetRegions)
      ? targetRegions.map((r) => (typeof r === 'string' ? r.trim() : String(r).trim())).filter(Boolean)
      : [];
    if (regions.length === 0) throw new Error('At least one region must be selected');

    if (notification.field_fix_id) {
      const participating = await FieldFixModel.getParticipatingRegionCenters(notification.field_fix_id);
      const participatingNames = participating.map((r) => r.regioncenter_name);
      const sameCenter = await getCachedRegionSameCenterMatcher();
      for (const region of regions) {
        const ok = participatingNames.some((p) => sameCenter(p, region));
        if (!ok) {
          throw new Error(`Region "${region}" is not part of this field fix`);
        }
      }
    }

    if (notification.status === 'draft') {
      const isFieldFixOrigin =
        notification.field_fix_id != null ||
        String(notification.notification_origin || '').toLowerCase() === 'field_fix';
      const pending = String(notification.pending_with || '').toUpperCase();
      if (!isFieldFixOrigin || pending !== 'CS') {
        throw new Error(
          'Only Field Fix draft notifications pending with CS can be released to RC from draft. Use release to CS first for other drafts.'
        );
      }
      notification = await NotificationMasterModel.updateStatus(notificationId, 'released_to_cs', 'CS');
    } else if (notification.status !== 'released_to_cs') {
      throw new Error('Notification must be at CS level to release to RC');
    }

    const rcUsers = await this.findUsersByRoleAndRegions('RC_USER', regions);
    if (rcUsers.length === 0) {
      throw new Error(
        'No RC users found for selected regions. Assign the RC User role and these regions to users in User Management (Manage Users).'
      );
    }

    const userIds = rcUsers.map(u => u.id);
    await UserNotificationModel.bulkCreate(notificationId, userIds, 'rc');

    await NotificationReleaseModel.create({
      notification_id: notificationId,
      released_by: releasedByUserId,
      from_role: 'CS',
      to_role: 'RC',
      target_regions: regions
    });

    const updated = await NotificationMasterModel.updateStatus(notificationId, 'released_to_rc', 'RC');

    log.info('Releasing notification to RC', {
      notificationId,
      targetCount: userIds.length,
      releasedBy: releasedByUserId,
      targetRegions: regions,
    });
    await EventHubService.publishNotificationEvent(notification, 'rc', userIds);

    emitToUsers(userIds, 'campaign_notification:new', {
      notificationId: notificationId,
      level: 'rc',
    });

    await CampaignNotificationService._dispatchReleaseEmails(notification, updated, userIds, {
      emtEvent: 'campaign_cs_to_rc',
      regionNames: regions,
      logLabel: 'releaseToRC',
    });

    return { notification: updated, targetCount: userIds.length };
  }

  // RC releases notification to GD users in selected countries.
  // Multiple RC users can independently release for their own region's countries.
  static normalizeExternalEmails(raw) {
    if (raw == null) return [];
    const arr = Array.isArray(raw) ? raw : [raw];
    const seen = new Set();
    const out = [];
    for (const item of arr) {
      const s = String(item ?? '').trim().toLowerCase();
      if (!s || !s.includes('@')) continue;
      if (seen.has(s)) continue;
      seen.add(s);
      out.push(String(item).trim());
    }
    return out.slice(0, 50);
  }

  /**
   * Regions to persist on RC→GD release for coverage tracking.
   * When explicitRegionName is set, must be in (CS→RC target_regions ∩ user_regions); returns [canonical match].
   * Otherwise returns all user_regions (legacy behavior for callers that do not send a region).
   */
  static async resolveReleaseToGdTargetRegions(notificationId, userId, explicitRegionName) {
    const userRegionsResult = await pool.query(
      'SELECT region FROM user_regions WHERE user_id = $1',
      [userId]
    );
    const userRegions = userRegionsResult.rows.map((r) => r.region);

    if (explicitRegionName == null || String(explicitRegionName).trim() === '') {
      return userRegions;
    }

    const csToRcReleases = await NotificationReleaseModel.findByNotificationAndRoles(notificationId, 'CS', 'RC');
    const csSelectedRegions =
      csToRcReleases.length > 0 ? csToRcReleases[0].target_regions || [] : [];
    const sameCenter = await getCachedRegionSameCenterMatcher();
    const allowedRegions = CampaignNotificationService.filterCsRegionsAllowedForUser(
      csSelectedRegions,
      userRegions,
      sameCenter
    );
    const match = allowedRegions.find((r) => sameCenter(explicitRegionName, r));
    if (!match) {
      const err = new Error('Selected region is not allowed for this notification');
      err.code = 'INVALID_RELEASE_REGION';
      throw err;
    }
    return [match];
  }

  static async userHasRoleCode(userId, roleCode) {
    const result = await pool.query(
      `SELECT 1 FROM user_roles ur
       JOIN roles r ON ur.role_id = r.id
       WHERE ur.user_id = $1 AND r.code = $2
       LIMIT 1`,
      [userId, roleCode]
    );
    return result.rows.length > 0;
  }

  static async isRcUser(userId) {
    return (
      (await CampaignNotificationService.userHasRoleCode(userId, 'RC_USER')) ||
      (await CampaignNotificationService.userHasRoleCode(userId, 'RC'))
    );
  }

  /**
   * Field-fix notifications created by RC may skip manual CS→RC; promote before RC→GD.
   */
  static async ensureFieldFixNotificationRcLevel(notificationId, userId, releaseRegion, fieldFixId) {
    let notification = await NotificationMasterModel.findById(notificationId);
    if (!notification) throw new Error('Notification not found');

    const allowed = ['released_to_rc', 'partially_released_to_gd', 'released_to_gd'];
    if (allowed.includes(notification.status)) return notification;

    const csToRc = await NotificationReleaseModel.findByNotificationAndRoles(notificationId, 'CS', 'RC');
    if (csToRc.length > 0) {
      let n = await NotificationMasterModel.findById(notificationId);
      if (n.status === 'draft') {
        n = await NotificationMasterModel.updateStatus(notificationId, 'released_to_cs', 'CS');
      }
      if (!['released_to_rc', 'partially_released_to_gd', 'released_to_gd'].includes(n.status)) {
        return NotificationMasterModel.updateStatus(notificationId, 'released_to_rc', 'RC');
      }
      return n;
    }

    const participating = await FieldFixModel.getParticipatingRegionCenters(fieldFixId);
    const participatingNames = participating.map((r) => r.regioncenter_name);
    const sameCenter = await getCachedRegionSameCenterMatcher();

    const userRegionsResult = await pool.query(
      'SELECT region FROM user_regions WHERE user_id = $1',
      [userId]
    );
    const userRegions = userRegionsResult.rows.map((r) => r.region);

    let regionsToUse = [];
    if (releaseRegion != null && String(releaseRegion).trim() !== '') {
      const match = participatingNames.find((p) => sameCenter(p, releaseRegion));
      if (!match) {
        throw new Error('Selected region is not part of this field fix');
      }
      regionsToUse = [match];
    } else {
      regionsToUse = participatingNames.filter((p) => userRegions.some((ur) => sameCenter(p, ur)));
      if (regionsToUse.length === 0) regionsToUse = [...participatingNames];
    }
    if (regionsToUse.length === 0) {
      throw new Error('No regions available for this field fix');
    }

    const { notification: updated } = await CampaignNotificationService.releaseToRC(
      notificationId,
      userId,
      regionsToUse
    );
    return updated;
  }

  static async releaseToGD(
    notificationId,
    releasedByUserId,
    targetCountries,
    externalEmailsRaw = [],
    releaseRegion = null
  ) {
    let notification = await NotificationMasterModel.findById(notificationId);
    if (!notification) throw new Error('Notification not found');

    const fieldFixId = notification.field_fix_id;
    if (
      fieldFixId &&
      !['released_to_rc', 'partially_released_to_gd'].includes(notification.status) &&
      (await CampaignNotificationService.isRcUser(releasedByUserId))
    ) {
      notification = await CampaignNotificationService.ensureFieldFixNotificationRcLevel(
        notificationId,
        releasedByUserId,
        releaseRegion,
        fieldFixId
      );
    }

    const allowedStatuses = ['released_to_rc', 'partially_released_to_gd'];
    if (!allowedStatuses.includes(notification.status)) {
      throw new Error('Notification must be at RC level to release to GD');
    }

    if (fieldFixId) {
      const participatingNames = await FieldFixModel.getParticipatingCountryNames(fieldFixId);
      const allowedKeys = new Set(
        participatingNames.map((n) => CampaignNotificationService._normalizeCountryKey(n))
      );
      const countriesCheck = Array.isArray(targetCountries)
        ? targetCountries.map((c) => String(c ?? '').trim()).filter(Boolean)
        : [];
      for (const c of countriesCheck) {
        if (!allowedKeys.has(CampaignNotificationService._normalizeCountryKey(c))) {
          throw new Error(`Country "${c}" is not part of this field fix`);
        }
      }
    }

    const countries = Array.isArray(targetCountries)
      ? targetCountries.map((c) => String(c ?? '').trim()).filter(Boolean)
      : [];
    const { keys: releasedKeys } = await CampaignNotificationService.getAlreadyReleasedCountryNames(
      notificationId
    );
    const newCountries = countries.filter(
      (c) => !releasedKeys.has(CampaignNotificationService._normalizeCountryKey(c))
    );
    const externalEmails = this.normalizeExternalEmails(externalEmailsRaw);
    const extNorm = parseExternalEmailList(externalEmails, 50);
    const emailMap = extNorm.length > 0 ? await findUsersByNormalizedEmails(extNorm) : new Map();

    if (newCountries.length === 0 && externalEmails.length === 0) {
      throw new Error(
        countries.length > 0
          ? 'Select at least one country that has not already been released to GD.'
          : 'At least one country or external email is required'
      );
    }

    const gdUsers =
      newCountries.length > 0
        ? await this.findUsersByRoleAndCountries('GD_USER', newCountries)
        : [];
    if (gdUsers.length === 0 && externalEmails.length === 0) {
      throw new Error('No GD users found for selected countries');
    }

    const releaserRegions = await this.resolveReleaseToGdTargetRegions(
      notificationId,
      releasedByUserId,
      releaseRegion
    );

    if (
      newCountries.length > 0 &&
      releaseRegion != null &&
      String(releaseRegion).trim() !== ''
    ) {
      const allowedRows = await this.getAvailableCountries(
        notificationId,
        releasedByUserId,
        String(releaseRegion).trim()
      );
      const allowedNames = new Set(allowedRows.map((row) => row.country_name));
      const invalid = newCountries.filter((c) => !allowedNames.has(c));
      if (invalid.length > 0) {
        throw new Error('One or more countries are not valid for the selected region');
      }
    }

    let userIds = gdUsers.map((u) => u.id);
    const seenGd = new Set(userIds.map((x) => String(x)));
    for (const em of extNorm) {
      const hit = emailMap.get(em);
      if (hit && !seenGd.has(String(hit.id))) {
        seenGd.add(String(hit.id));
        userIds.push(hit.id);
      }
    }
    if (userIds.length > 0) {
      await UserNotificationModel.bulkCreate(notificationId, userIds, 'gd');
    }

    if (newCountries.length > 0) {
      await NotificationMasterModel.mergeCountries(notificationId, newCountries);
    }

    await NotificationReleaseModel.create({
      notification_id: notificationId,
      released_by: releasedByUserId,
      from_role: 'RC',
      to_role: 'GD',
      target_regions: releaserRegions,
      target_countries: newCountries.length > 0 ? newCountries : null,
      external_emails: externalEmails.length > 0 ? externalEmails : null,
    });

    // Check if all CS-selected regions have now been covered by RC releases
    const allCovered = await this.checkAllRegionsCovered(notificationId);
    const newStatus = allCovered ? 'released_to_gd' : 'partially_released_to_gd';
    const pendingWith = allCovered ? 'COMPLETED' : 'RC';

    const updated = await NotificationMasterModel.updateStatus(notificationId, newStatus, pendingWith);

    log.info('Releasing notification to GD', {
      notificationId,
      targetCount: userIds.length,
      releasedBy: releasedByUserId,
      targetCountries: newCountries,
      externalEmailCount: externalEmails.length,
    });
    await EventHubService.publishNotificationEvent(notification, 'gd', userIds, {
      externalEmails,
    });

    if (userIds.length > 0) {
      emitToUsers(userIds, 'campaign_notification:new', {
        notificationId: notificationId,
        level: 'gd',
      });
    }

    await CampaignNotificationService._dispatchReleaseEmails(notification, updated, userIds, {
      emtEvent: 'campaign_rc_to_gd',
      countryNames: newCountries.length > 0 ? newCountries : null,
      logLabel: 'releaseToGD',
      campaignEmailOpts: {
        gdReleaseCountryNames: newCountries.length > 0 ? newCountries : null,
        externalEmailsLower: extNorm,
        emailByLower: emailMap,
      },
    });

    return {
      notification: updated,
      targetCount: userIds.length,
      externalEmailCount: externalEmails.length,
    };
  }

  // Check whether all regions from the CS→RC release have been covered by RC→GD releases
  static async checkAllRegionsCovered(notificationId) {
    const csToRcReleases = await NotificationReleaseModel.findByNotificationAndRoles(notificationId, 'CS', 'RC');
    if (csToRcReleases.length === 0) return false;

    const csSelectedRegions = csToRcReleases[0].target_regions || [];
    if (csSelectedRegions.length === 0) return true;

    const rcToGdReleases = await NotificationReleaseModel.findByNotificationAndRoles(notificationId, 'RC', 'GD');
    const coveredRegions = new Set();
    for (const release of rcToGdReleases) {
      if (release.target_regions && Array.isArray(release.target_regions)) {
        release.target_regions.forEach(r => coveredRegions.add(r));
      }
    }

    const sameCenter = await getCachedRegionSameCenterMatcher();
    const coveredList = [...coveredRegions];
    return csSelectedRegions.every((region) =>
      coveredList.some((c) => sameCenter(region, c))
    );
  }

  static async getNotificationDetail(notificationId, viewerUserId = null, viewerGdCountry = null) {
    const master = await NotificationMasterModel.findById(notificationId);
    if (!master) return null;

    const [vins, documents, releases] = await Promise.all([
      NotificationVinModel.findByNotificationId(notificationId),
      NotificationDocumentModel.findByNotificationId(notificationId),
      NotificationReleaseModel.findByNotificationId(notificationId)
    ]);

    let display_content_html = null;
    let resolved_content_locale = null;
    if (viewerUserId) {
      const ures = await pool.query(
        `SELECT u.language,
                COALESCE(
                  (SELECT json_agg(TRIM(uc.country)) FROM user_countries uc WHERE uc.user_id = u.id),
                  '[]'::json
                ) AS countries
         FROM users u WHERE u.id = $1`,
        [viewerUserId]
      );
      if (ures.rows[0]) {
        const { language, countries } = ures.rows[0];
        const hints = Array.isArray(countries) ? countries : [];
        display_content_html = resolveDisplayContentHtml(
          master.content_locales,
          language,
          hints,
          viewerGdCountry
        );
        resolved_content_locale = resolveDisplayContentLocale(
          master.content_locales,
          language,
          hints,
          viewerGdCountry
        );
      }
    }

    return { ...master, vins, documents, releases, display_content_html, resolved_content_locale };
  }

  /**
   * CS→RC target_regions entries that share a gd_regioncenter with any user_regions value.
   */
  static filterCsRegionsAllowedForUser(csSelectedRegions, userRegions, sameCenter) {
    const csList = Array.isArray(csSelectedRegions)
      ? csSelectedRegions.map((x) => String(x ?? '').trim()).filter(Boolean)
      : [];
    const urList = Array.isArray(userRegions)
      ? userRegions.map((x) => String(x ?? '').trim()).filter(Boolean)
      : [];
    if (csList.length === 0 || urList.length === 0) return [];
    return csList.filter((cs) => urList.some((ur) => sameCenter(cs, ur)));
  }

  /**
   * RC header region filter: use CS→RC release target_regions (not notification_master.region, often empty).
   * @param {((a: string, b: string) => boolean) | null} sameCenter — from getCachedRegionSameCenterMatcher; null = strict match
   */
  static matchesRcHeaderRegion(row, rcRegionId, sameCenter = null) {
    const sel = String(rcRegionId ?? '').trim();
    if (!sel) return true;
    const level = row.notification_level != null ? String(row.notification_level).toLowerCase() : '';
    if (level && level !== 'rc') return true;

    const same =
      sameCenter ||
      ((a, b) => normRegionToken(a) === normRegionToken(b));

    let targets = row.cs_rc_target_regions;
    if (!Array.isArray(targets) && targets != null) {
      targets = [targets];
    }
    if (Array.isArray(targets) && targets.length > 0) {
      return targets.some((t) => same(sel, String(t)));
    }

    const nmReg = row.region;
    if (nmReg != null && String(nmReg).trim() !== '') {
      return same(sel, String(nmReg));
    }

    return false;
  }

  static mapUserNotificationRow(row, viewerGdCountry = null) {
    const {
      content_locales: contentLocales,
      viewer_language: viewerLanguage,
      viewer_countries: viewerCountries,
      cs_rc_target_regions: _csRcTargets,
      ...rest
    } = row;
    const hints = Array.isArray(viewerCountries) ? viewerCountries : [];
    const display_content_html = resolveDisplayContentHtml(
      contentLocales,
      viewerLanguage,
      hints,
      viewerGdCountry
    );
    return { ...rest, display_content_html };
  }

  static async getUserNotifications(userId, rcRegionId = null, gdCountry = null) {
    let base = await UserNotificationModel.findByUserId(userId);

    if (rcRegionId) {
      const sameCenter = await getCachedRegionSameCenterMatcher();
      base = base.filter((row) => this.matchesRcHeaderRegion(row, rcRegionId, sameCenter));
    }

    const mapped = base.map((row) => this.mapUserNotificationRow(row, gdCountry));

    // If no filters provided, return all notifications for the user
    if (!rcRegionId && !gdCountry) {
      return mapped;
    }

    // For GD users: filter by notification_master.countries when gdCountry is provided.
    // That array is merged on each RC→GD release (see NotificationMasterModel.mergeCountries).
    let filtered = mapped;
    if (gdCountry) {
      filtered = filtered.filter((n) => {
        if (!Array.isArray(n.countries) || n.countries.length === 0) return true;
        return n.countries.includes(gdCountry);
      });
    }

    return filtered;
  }

  static async markAsRead(notificationId, userId) {
    await UserNotificationModel.markAsReadByNotification(notificationId, userId);
  }

  static async markAllAsRead(userId) {
    await UserNotificationModel.markAllAsRead(userId);
  }

  static async getNotificationsByPendingWith(pendingWith) {
    return NotificationMasterModel.findByPendingWith(pendingWith);
  }

  static async getNotificationsByCreator(userId) {
    return NotificationMasterModel.findByCreator(userId);
  }

  // Fetch available regions (from gd_regioncenter) for CS release step
  static async getAvailableRegions() {
    const result = await pool.query(
      'SELECT regioncenter_id AS id, regioncenter_code, regioncenter_name FROM gd_regioncenter ORDER BY regioncenter_name'
    );
    return result.rows;
  }

  // Fetch all countries from gd_countries (for notification creation form)
  static async getAllCountries() {
    const result = await pool.query(
      'SELECT country_id AS id, country_code, country_name FROM gd_countries ORDER BY country_name'
    );
    return result.rows;
  }

  static _normalizeCountryKey(name) {
    return String(name || '').trim().toLowerCase();
  }

  /** Country display names already released RC→GD for this notification (cumulative across releases). */
  static async getAlreadyReleasedCountryNames(notificationId) {
    const rcToGdReleases = await NotificationReleaseModel.findByNotificationAndRoles(
      notificationId,
      'RC',
      'GD'
    );
    const keys = new Set();
    const names = [];
    for (const release of rcToGdReleases) {
      const batch = release.target_countries;
      if (!Array.isArray(batch)) continue;
      for (const raw of batch) {
        const display = String(raw || '').trim();
        const key = CampaignNotificationService._normalizeCountryKey(display);
        if (!key || keys.has(key)) continue;
        keys.add(key);
        names.push(display);
      }
    }
    return { keys, names };
  }

  /**
   * Countries for RC→GD when notification is tied to a field fix (VIN countries on that FF).
   */
  static async getFieldFixScopedAvailableCountries(
    notificationId,
    fieldFixId,
    userId,
    selectedRegionName = null
  ) {
    const participatingNames = await FieldFixModel.getParticipatingCountryNames(fieldFixId);
    if (participatingNames.length === 0) return [];

    const sameCenter = await getCachedRegionSameCenterMatcher();
    const userRegionsResult = await pool.query(
      'SELECT region FROM user_regions WHERE user_id = $1',
      [userId]
    );
    const userRegions = userRegionsResult.rows.map((r) => r.region);

    let regionsForQuery = [];
    if (selectedRegionName != null && String(selectedRegionName).trim() !== '') {
      const participating = await FieldFixModel.getParticipatingRegionCenters(fieldFixId);
      const participatingNamesReg = participating.map((r) => r.regioncenter_name);
      const match = participatingNamesReg.find((p) => sameCenter(p, selectedRegionName));
      if (!match) {
        const err = new Error('Selected region is not part of this field fix');
        err.code = 'INVALID_RELEASE_REGION';
        throw err;
      }
      regionsForQuery = [match];
    } else if (userRegions.length > 0) {
      const participating = await FieldFixModel.getParticipatingRegionCenters(fieldFixId);
      regionsForQuery = participating
        .map((r) => r.regioncenter_name)
        .filter((p) => userRegions.some((ur) => sameCenter(p, ur)));
    }

    const { keys: releasedKeys } = await CampaignNotificationService.getAlreadyReleasedCountryNames(
      notificationId
    );

    if (regionsForQuery.length > 0) {
      const result = await pool.query(
        `SELECT DISTINCT gc.country_id AS id, gc.country_code, gc.country_name
         FROM gd_countries gc
         JOIN country_rc_mapping crm ON crm.country_id = gc.country_id
         JOIN gd_regioncenter grc ON crm.rc_id = grc.regioncenter_id
         WHERE (grc.regioncenter_name = ANY($1::text[]) OR grc.regioncenter_code = ANY($1::text[]))
           AND gc.country_name = ANY($2::text[])
         ORDER BY gc.country_name`,
        [regionsForQuery, participatingNames]
      );
      return result.rows.map((row) => ({
        ...row,
        already_released: releasedKeys.has(
          CampaignNotificationService._normalizeCountryKey(row.country_name)
        ),
      }));
    }

    const result = await pool.query(
      `SELECT gc.country_id AS id, gc.country_code, gc.country_name
       FROM gd_countries gc
       WHERE gc.country_name = ANY($1::text[])
       ORDER BY gc.country_name`,
      [participatingNames]
    );
    return result.rows.map((row) => ({
      ...row,
      already_released: releasedKeys.has(
        CampaignNotificationService._normalizeCountryKey(row.country_name)
      ),
    }));
  }

  // Fetch available countries for RC release step, filtered by:
  // 1) Regions that CS selected (from CS→RC release record)
  // 2) The logged-in RC user's own assigned regions (from user_regions)
  // Optional selectedRegionName: restrict to header-selected RC region (must be in allowed set).
  static async getAvailableCountries(notificationId, userId, selectedRegionName) {
    const notification = await NotificationMasterModel.findById(notificationId);
    if (notification?.field_fix_id) {
      return CampaignNotificationService.getFieldFixScopedAvailableCountries(
        notificationId,
        notification.field_fix_id,
        userId,
        selectedRegionName
      );
    }

    const csToRcReleases = await NotificationReleaseModel.findByNotificationAndRoles(notificationId, 'CS', 'RC');
    const csSelectedRegions = csToRcReleases.length > 0
      ? csToRcReleases[0].target_regions
      : null;

    const userRegionsResult = await pool.query(
      'SELECT region FROM user_regions WHERE user_id = $1',
      [userId]
    );
    const userRegions = userRegionsResult.rows.map(r => r.region);

    if (!csSelectedRegions || userRegions.length === 0) {
      return [];
    }

    const sameCenter = await getCachedRegionSameCenterMatcher();
    const allowedRegions = this.filterCsRegionsAllowedForUser(csSelectedRegions, userRegions, sameCenter);
    if (allowedRegions.length === 0) {
      return [];
    }

    let regionsForQuery = allowedRegions;

    if (selectedRegionName != null && String(selectedRegionName).trim() !== '') {
      const match = allowedRegions.find((r) => sameCenter(selectedRegionName, r));
      if (!match) {
        const err = new Error('Selected region is not allowed for this notification');
        err.code = 'INVALID_RELEASE_REGION';
        throw err;
      }
      regionsForQuery = [match];
    }

    const result = await pool.query(
      `SELECT DISTINCT gc.country_id AS id, gc.country_code, gc.country_name
       FROM gd_countries gc
       JOIN country_rc_mapping crm ON crm.country_id = gc.country_id
       JOIN gd_regioncenter grc ON crm.rc_id = grc.regioncenter_id
       WHERE grc.regioncenter_name = ANY($1::text[]) OR grc.regioncenter_code = ANY($1::text[])
       ORDER BY gc.country_name`,
      [regionsForQuery]
    );
    const { keys: releasedKeys } = await CampaignNotificationService.getAlreadyReleasedCountryNames(
      notificationId
    );
    return result.rows.map((row) => ({
      ...row,
      already_released: releasedKeys.has(
        CampaignNotificationService._normalizeCountryKey(row.country_name)
      ),
    }));
  }

  // --- Helper: find users by role codes ---
  static async findUsersByRoleCodes(roleCodes) {
    const result = await pool.query(
      `SELECT DISTINCT u.id, u.name, u.email
       FROM users u
       JOIN user_roles ur ON u.id = ur.user_id
       JOIN roles r ON ur.role_id = r.id
       WHERE r.code = ANY($1) AND u.is_active = true`,
      [roleCodes]
    );
    return result.rows;
  }

  // --- Helper: find users by role + regions ---
  // Aligns user_regions (often EU) with CS-selected names (e.g. Europe) via gd_regioncenter.
  static async findUsersByRoleAndRegions(roleCode, regions) {
    const result = await pool.query(
      `SELECT DISTINCT u.id, u.name, u.email
       FROM users u
       JOIN user_roles ur ON u.id = ur.user_id
       JOIN roles r ON ur.role_id = r.id
       WHERE r.code = $1 AND u.is_active = true
       AND EXISTS (
         SELECT 1
         FROM user_regions ure
         CROSS JOIN unnest($2::text[]) AS sel(cs_raw)
         INNER JOIN gd_regioncenter g ON (
           TRIM(LOWER(g.regioncenter_code)) = TRIM(LOWER(TRIM(ure.region)))
           OR TRIM(LOWER(g.regioncenter_name)) = TRIM(LOWER(TRIM(ure.region)))
         )
         AND (
           TRIM(LOWER(g.regioncenter_code)) = TRIM(LOWER(TRIM(cs_raw)))
           OR TRIM(LOWER(g.regioncenter_name)) = TRIM(LOWER(TRIM(cs_raw)))
         )
         WHERE ure.user_id = u.id
       )`,
      [roleCode, regions]
    );
    return result.rows;
  }

  // --- Helper: find users by role + countries ---
  static async findUsersByRoleAndCountries(roleCode, countries) {
    const result = await pool.query(
      `SELECT DISTINCT u.id, u.name, u.email
       FROM users u
       JOIN user_roles ur ON u.id = ur.user_id
       JOIN roles r ON ur.role_id = r.id
       JOIN user_countries uc ON u.id = uc.user_id
       WHERE r.code = $1 AND uc.country = ANY($2) AND u.is_active = true`,
      [roleCode, countries]
    );
    return result.rows;
  }
}
