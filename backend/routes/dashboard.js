import express from 'express';
import { DashboardController } from '../controllers/DashboardController.js';

const router = express.Router();

router.get('/stats', DashboardController.getStats);
router.get('/recent-activity', DashboardController.getRecentActivity);
router.get('/recent-remarks', DashboardController.getRecentRemarks);
router.get('/vin-trend', DashboardController.getVinTrend);
router.get('/campaign-progress', DashboardController.getCampaignProgress);
router.get('/budget-overview', DashboardController.getBudgetOverview);
router.get('/parts-overview', DashboardController.getPartsOverview);
router.get('/preparation-status', DashboardController.getPreparationStatus);

export default router;
