import express from 'express';
import multer from 'multer';
import path from 'path';
import { FieldFixController } from '../controllers/FieldFixController.js';

const router = express.Router();

const technicalDocsUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const technicalDocsFields = technicalDocsUpload.fields([
  { name: 'qm_document', maxCount: 1 },
  { name: 'region_document', maxCount: 1 },
]);

const additionalDocsUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});
const additionalDocsArray = additionalDocsUpload.array('documents', 10);

const vinListUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

const fieldFixCampaignNotifyUpload = multer({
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
const fieldFixCampaignNotifyFields = fieldFixCampaignNotifyUpload.fields([
  { name: 'documents', maxCount: 10 },
  { name: 'vin_list', maxCount: 1 },
]);

router.get('/exists', FieldFixController.checkNameExists);
router.get('/paged', FieldFixController.getPaged);
router.get('/tab-counts', FieldFixController.getTabCounts);
router.get('/export', FieldFixController.exportListCsv);
router.get('/', FieldFixController.getAll);
router.get('/:id/approval-history', FieldFixController.getApprovalHistory);
router.get('/:id/region-releases', FieldFixController.getRegionReleases);
router.get('/:id/gd-recipients', FieldFixController.getGdRecipients);
/** Keep before `GET /:id` so paths like `/:id/region-releases` are never shadowed. */
router.post('/:id/region-releases', FieldFixController.upsertRegionRelease);
router.post('/:id/submit-cs-approval', FieldFixController.submitCsApproval);
router.post('/:id/cs-approve', FieldFixController.csApprove);
router.post('/:id/cs-return', FieldFixController.csReturn);
router.post('/:id/cshq-return-to-qm-creator', FieldFixController.cshqReturnToQmCreator);
router.post('/:id/documents/upload', (req, res, next) => {
  technicalDocsFields(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File too large (max 10MB)' });
    }
    if (err) return next(err);
    FieldFixController.uploadTechnicalDocuments(req, res, next);
  });
});
router.post('/:id/documents/additional', (req, res, next) => {
  additionalDocsArray(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File too large (max 10MB)' });
    }
    if (err) return next(err);
    FieldFixController.uploadAdditionalDocuments(req, res, next);
  });
});
router.delete('/:id/documents/:docId', FieldFixController.deleteAdditionalDocument);
router.get('/:id/documents/by-id/:docId/download', FieldFixController.downloadAdditionalDocument);
router.get('/:id/documents', FieldFixController.listDocuments);
router.get('/:id/campaign-notifications', FieldFixController.listFieldFixCampaignNotifications);
router.get(
  '/:id/campaign-notifications/available-regions',
  FieldFixController.getFieldFixCampaignNotificationRegions
);
router.get(
  '/:id/campaign-notifications/:notificationId/available-countries',
  FieldFixController.getFieldFixCampaignNotificationCountries
);
router.post('/:id/campaign-notifications/translate-content', FieldFixController.translateFieldFixNotificationContent);
router.post('/:id/campaign-notifications', (req, res, next) => {
  fieldFixCampaignNotifyFields(req, res, (err) => {
    if (err?.message?.includes('VIN list')) {
      return res.status(400).json({ error: err.message });
    }
    if (err) return next(err);
    FieldFixController.createFieldFixCampaignNotification(req, res, next);
  });
});
router.get('/:id/vins/export', FieldFixController.exportVins);
router.get('/:id/vin-uploads/:stepNumber/download', FieldFixController.downloadVinUpload);
router.patch('/:id/vin-validation', FieldFixController.patchVinValidation);
router.post('/:id/rc-release', FieldFixController.rcRelease);
router.post('/:id/re-release', FieldFixController.reRelease);
router.post('/:id/remind', FieldFixController.remind);
router.get('/:id', FieldFixController.getById);
router.post('/falcon/preview', FieldFixController.previewFalcon);
router.post('/falcon/sync', FieldFixController.syncFalcon);
router.post('/', FieldFixController.create);
router.put('/:id', FieldFixController.update);
router.delete('/:id', FieldFixController.delete);
router.post('/:id/approve', FieldFixController.approve);
router.post('/:id/return', FieldFixController.returnToPrevious);
router.post('/:id/vins/upload', (req, res, next) => {
  vinListUpload.single('file')(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File too large (max 15MB)' });
    }
    if (err) return next(err);
    FieldFixController.uploadVins(req, res, next);
  });
});
router.get('/:id/documents/:type/download', FieldFixController.downloadDocument);

export default router;
