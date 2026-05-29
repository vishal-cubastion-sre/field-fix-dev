import express from 'express';
import { VinController } from '../controllers/VinController.js';

const router = express.Router();

router.get('/:vin', VinController.search);
router.post('/validate', VinController.validate);

export default router;
