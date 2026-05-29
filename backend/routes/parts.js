import express from 'express';
import { PartController } from '../controllers/PartController.js';

const router = express.Router();

router.get('/field-fix/:fieldFixId', PartController.getByFieldFixId);
router.post('/', PartController.create);
router.post('/bulk', PartController.createBulk);
router.put('/:id', PartController.update);
router.delete('/:id', PartController.delete);

export default router;
