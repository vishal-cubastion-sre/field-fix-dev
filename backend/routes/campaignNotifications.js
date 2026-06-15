import express from 'express';
import multer from 'multer';
import path from 'path';
import { CampaignNotificationController } from '../controllers/CampaignNotificationController.js';
import { documentDownloadLimiter } from '../middleware/rateLimiters.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.fieldname === 'vin_list') {
      const allowed = ['.xlsx', '.xls'];
      const ext = path.extname(file.originalname).toLowerCase();
      if (!allowed.includes(ext)) {
        return cb(new Error('VIN list must be an Excel file (.xlsx or .xls)'));
      }
    }
    cb(null, true);
  },
});

const uploadFields = upload.fields([
  { name: 'documents', maxCount: 10 },
  { name: 'vin_list', maxCount: 1 }
]);

const router = express.Router();

// Notification CRUD
router.post('/', uploadFields, CampaignNotificationController.create);
router.get('/', CampaignNotificationController.getAll);
router.get('/user', CampaignNotificationController.getUserNotifications);
router.put('/user/mark-all-read', CampaignNotificationController.markAllAsRead);
router.get('/pending/:level', CampaignNotificationController.getByPendingWith);
router.get('/available-regions', CampaignNotificationController.getAvailableRegions);
router.get('/available-countries', CampaignNotificationController.getAllCountries);
router.post('/translate-content', CampaignNotificationController.translateContent);
router.get('/:id/vin-list/download', documentDownloadLimiter, CampaignNotificationController.downloadVinList);
router.get('/:id', CampaignNotificationController.getById);
router.get('/:id/available-countries', CampaignNotificationController.getAvailableCountries);
router.get('/:id/documents/:docId/download', documentDownloadLimiter, CampaignNotificationController.downloadDocument);

// Cascading release endpoints
router.post('/:id/release-to-cs', CampaignNotificationController.releaseToCS);
router.post('/:id/release-to-rc', CampaignNotificationController.releaseToRC);
router.post('/:id/release-to-gd', CampaignNotificationController.releaseToGD);

// Read status
router.put('/user/:id/read', CampaignNotificationController.markAsRead);

export default router;
