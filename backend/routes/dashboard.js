import express from 'express';
import { DashboardController } from '../controllers/DashboardController.js';

const router = express.Router();

router.get('/stats', DashboardController.getStats);
router.get('/recent-activity', DashboardController.getRecentActivity);
router.get('/recent-remarks', DashboardController.getRecentRemarks);
router.get('/vin-trend', DashboardController.getVinTrend);
router.get('/campaign-progress', DashboardController.getCampaignProgress);
router.get('/budget-overview', DashboardController.getBudgetOverview);
router.get('/parts-overview/totals', DashboardController.getPartsOverviewTotals);
router.get('/parts-overview', DashboardController.getPartsOverview);
router.get('/d2s-kpi/status', DashboardController.getD2sKpiIngestStatus);
router.post('/d2s-kpi/ingest', DashboardController.ingestD2sKpiBlob);
router.get('/preparation-status', DashboardController.getPreparationStatus);

export default router;
