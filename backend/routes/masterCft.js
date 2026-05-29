import express from 'express';
import { MasterCftController } from '../controllers/MasterCftController.js';

const router = express.Router();

router.get('/list', MasterCftController.getList);
router.get('/all', MasterCftController.getAll);
router.get('/material-descriptions', MasterCftController.getAllMaterialDescriptions);
router.get('/material-descriptions/:id', MasterCftController.getMaterialDescriptionById);
router.get('/:cftNumber', MasterCftController.getByCftNumber);
router.post('/get-regions-from-countries', MasterCftController.getRegionsFromCountries);
router.post('/get-segment-code', MasterCftController.getSegmentCode);
router.post('/get-seihin-code', MasterCftController.getSeihinCode);
router.post('/get-hanbai-code', MasterCftController.getHanbaiCode);
router.post('/calculate-country-of-origin', MasterCftController.calculateCountryOfOrigin);
router.post('/generate-wsc-codes', MasterCftController.generateWscCodes);
router.post('/generate-kit-part-number', MasterCftController.generateKitPartNumber);
router.post('/generate-accounting-order', MasterCftController.generateAccountingOrder);
router.post('/', MasterCftController.create);
router.post('/:cftNumber/d2s-preview', MasterCftController.getD2sPreview);
router.post('/:cftNumber/sync-to-d2s', MasterCftController.syncToD2s);
router.post('/:cftNumber/retry-d2s', MasterCftController.retryD2sSync);

export default router;
