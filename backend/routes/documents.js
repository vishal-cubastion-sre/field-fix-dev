import express from 'express';
import { DocumentController } from '../controllers/DocumentController.js';

const router = express.Router();

router.get('/templates/:templateName', DocumentController.downloadTemplate);

export default router;
