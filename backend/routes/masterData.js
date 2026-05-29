import express from 'express';
import { MasterDataController } from '../controllers/MasterDataController.js';

const router = express.Router();

router.get('/regions', MasterDataController.getRegions);
router.get('/wsc-market-buckets', MasterDataController.getWscMarketBuckets);
router.get('/countries', MasterDataController.getCountries);
router.get('/vehicle-models', MasterDataController.getVehicleModels);
router.get('/aggregates', MasterDataController.getAggregates);
router.get('/sub-aggregates', MasterDataController.getSubAggregates);
router.get('/user-roles', MasterDataController.getUserRoles);
router.post('/generate-wsc-code', MasterDataController.generateWscCode);
router.post('/generate-kit-part-number', MasterDataController.generateKitPartNumber);

export default router;
