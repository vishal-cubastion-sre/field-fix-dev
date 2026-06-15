import express from 'express';
import { DocumentController } from '../controllers/DocumentController.js';
import { documentDownloadLimiter } from '../middleware/rateLimiters.js';

const router = express.Router();

router.get('/templates/:templateName', documentDownloadLimiter, DocumentController.downloadTemplate);

export default router;
