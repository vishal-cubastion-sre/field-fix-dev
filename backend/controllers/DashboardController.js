import { DashboardService } from '../services/DashboardService.js';
import { DashboardBudgetService } from '../services/DashboardBudgetService.js';
import { DashboardPartsService } from '../services/DashboardPartsService.js';

export class DashboardController {
  /**
   * GET /api/dashboard/stats
   * Query: rc_region_id (optional) - for RC user filter
   */
  static async getStats(req, res, next) {
    try {
      const rcRegionId = req.query.rc_region_id || null;
      const stats = await DashboardService.getStats(rcRegionId, req.user || null);
      res.json(stats);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/dashboard/recent-activity
   * Query: limit (default 20)
   */
  static async getRecentActivity(req, res, next) {
    try {
      const limit = Math.min(parseInt(req.query.limit, 10) || 20, 50);
      const activity = await DashboardService.getRecentActivity(limit);
      res.json(activity);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/dashboard/recent-remarks
   * Query: limit (default 10)
   */
  static async getRecentRemarks(req, res, next) {
    try {
      const limit = Math.min(parseInt(req.query.limit, 10) || 10, 30);
      const remarks = await DashboardService.getRecentRemarks(limit);
      res.json(remarks);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/dashboard/vin-trend
   * Query: months (default 6)
   */
  static async getVinTrend(req, res, next) {
    try {
      const months = Math.min(Math.max(1, parseInt(req.query.months, 10) || 6), 24);
      const trend = await DashboardService.getVinTrend(months);
      res.json(trend);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/dashboard/campaign-progress
   */
  static async getCampaignProgress(req, res, next) {
    try {
      const data = await DashboardService.getCampaignProgress();
      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/dashboard/budget-overview
   * Query: rc_region_id (optional) - filter to a single RC region
   * Returns one row per CFT with allocated / expense / balance buckets
   * (Part / Labor / Non-OE / Services / Total) plus VIN completion stats,
   * with per-country children. Mirrors the "Budget and completion %" sheet.
   */
  static async getBudgetOverview(req, res, next) {
    try {
      const rcRegionId = req.query.rc_region_id || null;
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const pageSize = Math.min(Math.max(1, parseInt(req.query.page_size, 10) || 10), 50);
      const legacyLimit =
        req.query.limit != null
          ? Math.min(Math.max(1, parseInt(req.query.limit, 10) || 1), 500)
          : null;
      const data = await DashboardBudgetService.getBudgetOverview({
        rcRegionId,
        user: req.user || null,
        page,
        pageSize,
        limit: Number.isFinite(legacyLimit) ? legacyLimit : null,
      });
      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/dashboard/parts-overview
   * Query: rc_region_id (optional)
   * Returns one row per CFT with PART ALLOCATION (Possible / Orders /
   * Allocated / Total Shipment), PART_CONSUMED, BALANCE and VIN columns.
   * Children expand to Kit Parts, with grand-children for Countries.
   */
  static async getPartsOverview(req, res, next) {
    try {
      const rcRegionId = req.query.rc_region_id || null;
      const limit = Math.min(Math.max(1, parseInt(req.query.limit, 10) || 50), 200);
      const data = await DashboardPartsService.getPartsOverview({
        rcRegionId,
        user: req.user || null,
        limit,
      });
      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/dashboard/preparation-status
   * Query: months (default 12, clamped 1..24), rc_region_id (optional)
   * Returns rolling monthly buckets with completed/pending/new-topic counts
   * and lead-time KPI for the Field Fix Preparation Status charts.
   */
  static async getPreparationStatus(req, res, next) {
    try {
      const months = Math.min(Math.max(1, parseInt(req.query.months, 10) || 12), 24);
      const rcRegionId = req.query.rc_region_id || null;
      const data = await DashboardService.getPreparationStatus({
        months,
        rcRegionId,
        user: req.user || null,
      });
      res.json(data);
    } catch (error) {
      next(error);
    }
  }
}
