import express from 'express';
import { UserController } from '../controllers/UserController.js';

const router = express.Router();

router.get('/active', UserController.getActive);
router.patch('/active', UserController.updateActive);

export default router;
