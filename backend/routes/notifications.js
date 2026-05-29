import express from 'express';
import { NotificationController } from '../controllers/NotificationController.js';

const router = express.Router();

router.get('/', NotificationController.getAll);
router.put('/:id/read', NotificationController.markAsRead);
router.put('/mark-all-read', NotificationController.markAllAsRead);
router.post('/', NotificationController.create);
router.delete('/cleanup', NotificationController.cleanup);

export default router;
