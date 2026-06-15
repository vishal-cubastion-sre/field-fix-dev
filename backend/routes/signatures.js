import express from 'express';
import { SignatureController } from '../controllers/SignatureController.js';

const router = express.Router();

// Profile signature (per signed-in user)
router.get('/me/signature', SignatureController.getMine);
router.get('/me/signature/image', SignatureController.getMineImage);
router.put('/me/signature', express.json({ limit: '4mb' }), SignatureController.saveMine);
router.delete('/me/signature', SignatureController.deactivateMine);

// Per-Field-Fix signature listing (read-only; applied-at-approve via /:id/approve)
router.get('/field-fixes/:id/signatures', SignatureController.listForFieldFix);

export default router;
