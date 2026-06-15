import express from 'express';
import multer from 'multer';
import { TemplateMasterController } from '../controllers/TemplateMasterController.js';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

router.get('/', TemplateMasterController.list);
router.get('/:id', TemplateMasterController.getById);
router.get('/:id/download', TemplateMasterController.download);
router.post('/', upload.single('file'), (req, res, next) => {
  TemplateMasterController.create(req, res, next);
});
router.put('/:id', express.json({ limit: '64kb' }), TemplateMasterController.update);
router.delete('/:id', TemplateMasterController.softDelete);

export default router;
