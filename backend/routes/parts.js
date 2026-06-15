import express from 'express';
import { PartController } from '../controllers/PartController.js';

const router = express.Router();

router.get('/field-fix/:fieldFixId', PartController.getByFieldFixId);
router.put('/field-fix/:fieldFixId', PartController.replaceForFieldFix);
router.post('/', PartController.create);
router.post('/bulk', PartController.createBulk);
router.put('/:id', PartController.update);
router.delete('/:id', PartController.delete);

export default router;
