import { CampaignNotificationService } from '../services/CampaignNotificationService.js';
import { NotificationMasterModel } from '../models/NotificationMasterModel.js';
import { parseContentLocalesInput, NOTIFICATION_CONTENT_LOCALES } from '../utils/notificationLocale.js';
import { isAzureTranslatorConfigured, translateHtmlToMany } from '../services/AzureTranslatorService.js';
import {
  isNotificationBlobConfigured,
  pipeNotificationBlobToResponse,
} from '../services/NotificationBlobStorageService.js';

export class CampaignNotificationController {

  static async create(req, res, next) {
    try {
      const userId = req.user.id;
      const content_locales = parseContentLocalesInput(req.body.content_locales);
      const data = {
        notification_type: req.body.notification_type,
        cft_number: req.body.cft_number,
        cft_team: req.body.cft_team,
        title: req.body.title,
        failure_description: req.body.failure_description,
        priority: req.body.priority,
        release_date: req.body.release_date || null,
        expiry_date: req.body.expiry_date || null,
        content_locales,
      };

      if (!data.title || !data.notification_type) {
        return res.status(400).json({ error: 'Title and notification_type are required' });
      }

      const documentFiles = req.files?.documents || [];
      const vinFile = req.files?.vin_list?.[0] || null;

      const notification = await CampaignNotificationService.createNotification(
        data, documentFiles, vinFile, userId
      );
      res.status(201).json(notification);
    } catch (error) {
      if (error.message.includes('Missing required columns') || error.message.includes('Excel')) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async releaseToCS(req, res, next) {
    try {
      const { id } = req.params;
      const result = await CampaignNotificationService.releaseToCS(
        parseInt(id), req.user.id
      );
      res.json(result);
    } catch (error) {
      if (error.message.includes('not found') || error.message.includes('Only draft')) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async releaseToRC(req, res, next) {
    try {
      const { id } = req.params;
      const { regions } = req.body;
      if (!regions || !Array.isArray(regions) || regions.length === 0) {
        return res.status(400).json({ error: 'At least one region must be selected' });
      }
      const result = await CampaignNotificationService.releaseToRC(
        parseInt(id), req.user.id, regions
      );
      res.json(result);
    } catch (error) {
      if (
        error.message.includes('not found') ||
        error.message.includes('must be at CS') ||
        error.message.includes('Only Field Fix draft') ||
        error.message.includes('No RC users found')
      ) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async releaseToGD(req, res, next) {
    try {
      const { id } = req.params;
      const { countries, external_emails: externalEmails, region: releaseRegion } = req.body || {};
      const countryList = Array.isArray(countries) ? countries : [];
      const extList = externalEmails != null ? externalEmails : req.body?.externalEmails;
      if (countryList.length === 0 && (!extList || (Array.isArray(extList) && extList.length === 0))) {
        return res.status(400).json({ error: 'At least one country or external email is required' });
      }
      const regionRaw =
        releaseRegion != null && String(releaseRegion).trim() !== '' ? String(releaseRegion).trim() : null;
      const result = await CampaignNotificationService.releaseToGD(
        parseInt(id, 10),
        req.user.id,
        countryList,
        extList,
        regionRaw
      );
      res.json(result);
    } catch (error) {
      if (error.code === 'INVALID_RELEASE_REGION') {
        return res.status(400).json({ error: error.message });
      }
      if (
        error.message.includes('not found') ||
        error.message.includes('must be at RC') ||
        error.message.includes('not valid for the selected region')
      ) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async getAll(req, res, next) {
    try {
      const notifications = await CampaignNotificationService.getNotificationsByCreator(req.user.id);
      res.json(notifications);
    } catch (error) {
      next(error);
    }
  }

  static async getByPendingWith(req, res, next) {
    try {
      const { level } = req.params;
      const notifications = await CampaignNotificationService.getNotificationsByPendingWith(level.toUpperCase());
      res.json(notifications);
    } catch (error) {
      next(error);
    }
  }

  static async translateContent(req, res, next) {
    try {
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
      if (error.name === 'AbortError') {
        return res.status(504).json({ error: 'Translation request timed out' });
      }
      next(error);
    }
  }

  static async getById(req, res, next) {
    try {
      const { id } = req.params;
      const gdCountry = req.query.gd_country || null;
      const detail = await CampaignNotificationService.getNotificationDetail(
        parseInt(id),
        req.user?.id || null,
        gdCountry
      );
      if (!detail) return res.status(404).json({ error: 'Notification not found' });

      if (req.user?.id) {
        await CampaignNotificationService.markAsRead(parseInt(id), req.user.id);
      }

      res.json(detail);
    } catch (error) {
      next(error);
    }
  }

  static async getUserNotifications(req, res, next) {
    try {
      const rcRegionId = req.query.rc_region_id || null;
      const gdCountry = req.query.gd_country || null;
      const notifications = await CampaignNotificationService.getUserNotifications(
        req.user.id,
        rcRegionId,
        gdCountry
      );
      res.json(notifications);
    } catch (error) {
      next(error);
    }
  }

  static async markAsRead(req, res, next) {
    try {
      const { id } = req.params;
      await CampaignNotificationService.markAsRead(parseInt(id), req.user.id);
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  }

  static async markAllAsRead(req, res, next) {
    try {
      await CampaignNotificationService.markAllAsRead(req.user.id);
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  }

  static async getAvailableRegions(req, res, next) {
    try {
      const regions = await CampaignNotificationService.getAvailableRegions();
      res.json(regions);
    } catch (error) {
      next(error);
    }
  }

  static async getAllCountries(req, res, next) {
    try {
      const countries = await CampaignNotificationService.getAllCountries();
      res.json(countries);
    } catch (error) {
      next(error);
    }
  }

  static async getAvailableCountries(req, res, next) {
    try {
      const { id } = req.params;
      const regionRaw = req.query.region;
      const region =
        regionRaw != null && String(regionRaw).trim() !== ''
          ? String(regionRaw).trim()
          : undefined;
      const countries = await CampaignNotificationService.getAvailableCountries(
        parseInt(id, 10),
        req.user.id,
        region
      );
      res.json(countries);
    } catch (error) {
      if (error.code === 'INVALID_RELEASE_REGION') {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async downloadVinList(req, res, next) {
    try {
      const notificationId = parseInt(req.params.id, 10);
      const master = await NotificationMasterModel.findById(notificationId);
      if (!master) return res.status(404).json({ error: 'Notification not found' });

      const blobPath = master.vin_list_file_path;
      const fileName = master.vin_list_file_name || 'vin-list.xlsx';

      if (!isNotificationBlobConfigured()) {
        return res.status(503).json({ error: 'Notification file storage is not configured' });
      }
      if (!blobPath || blobPath.startsWith('/') || blobPath.includes(':\\')) {
        return res.status(404).json({ error: 'VIN list file not found' });
      }
      try {
        await pipeNotificationBlobToResponse(res, blobPath, fileName, {
          notificationId,
          downloadType: 'vinList',
        });
      } catch (err) {
        if (err.statusCode === 404) {
          return res.status(404).json({ error: 'VIN list file not found' });
        }
        throw err;
      }
    } catch (error) {
      next(error);
    }
  }

  static async downloadDocument(req, res, next) {
    try {
      const notificationId = parseInt(req.params.id, 10);
      const docId = parseInt(req.params.docId, 10);
      const { NotificationDocumentModel } = await import('../models/NotificationDocumentModel.js');
      const doc = await NotificationDocumentModel.findById(docId);
      if (!doc) return res.status(404).json({ error: 'Document not found' });
      if (doc.notification_id !== notificationId) {
        return res.status(404).json({ error: 'Document not found' });
      }

      if (!isNotificationBlobConfigured()) {
        return res.status(503).json({ error: 'Notification file storage is not configured' });
      }
      if (!doc.file_path || doc.file_path.startsWith('/') || doc.file_path.includes(':\\')) {
        return res.status(404).json({ error: 'File not found on server' });
      }
      try {
        await pipeNotificationBlobToResponse(res, doc.file_path, doc.file_name, {
          notificationId,
          documentId: docId,
          downloadType: 'notificationDocument',
          fileName: doc.file_name,
        });
      } catch (err) {
        if (err.statusCode === 404) {
          return res.status(404).json({ error: 'File not found on server' });
        }
        throw err;
      }
    } catch (error) {
      next(error);
    }
  }
}
