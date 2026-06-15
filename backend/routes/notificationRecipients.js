import express from 'express';
import { NotificationRecipientController } from '../controllers/NotificationRecipientController.js';

const router = express.Router();

router.get('/', NotificationRecipientController.list);
router.post('/', express.json(), NotificationRecipientController.create);
router.put('/:id', express.json(), NotificationRecipientController.update);
router.delete('/:id', NotificationRecipientController.remove);

export default router;
