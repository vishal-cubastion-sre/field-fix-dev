import express from 'express';
import { SearchController } from '../controllers/SearchController.js';

const router = express.Router();

router.get('/quick', SearchController.quick);
router.get('/field-fixes', SearchController.fullFieldFixes);
router.get('/field-fixes/export', SearchController.exportFieldFixes);
router.get('/vins', SearchController.searchVins);
router.get('/vins/export', SearchController.exportVins);

router.get('/recents', SearchController.listRecents);
router.post('/recents', SearchController.addRecent);
router.delete('/recents/:id', SearchController.removeRecent);
router.delete('/recents', SearchController.clearRecents);

export default router;
