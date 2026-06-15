import { DashboardService } from '../services/DashboardService.js';
import { DashboardBudgetService } from '../services/DashboardBudgetService.js';
import { DashboardPartsService } from '../services/DashboardPartsService.js';
import {
  getD2sKpiIngestStatus,
  ingestLatestKpiBlob,
} from '../services/d2s/D2sKpiBlobIngestService.js';

function parsePartsOverviewFilters(query = {}) {
  const filters = {};
  if (query.q) filters.q = String(query.q);
  if (query.status) filters.status = String(query.status);
  if (query.cft_number) filters.cft_number = String(query.cft_number);
  if (query.campaign_type) filters.campaign_type = String(query.campaign_type);
  if (query.region_id) filters.region_id = String(query.region_id);
  if (query.country_names) filters.country_names = String(query.country_names);
  if (query.year) filters.year = String(query.year);
  if (query.release_date_from) filters.release_date_from = String(query.release_date_from);
  if (query.release_date_to) filters.release_date_to = String(query.release_date_to);
  if (query.completion_min !== undefined && query.completion_min !== '') {
    filters.completion_min = Number(query.completion_min);
  }
  if (query.completion_max !== undefined && query.completion_max !== '') {
    filters.completion_max = Number(query.completion_max);
  }
  return filters;
}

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
      const { rc_region_id: rcRegionId, page, page_size: pageSizeParam, limit, include_totals: includeTotalsParam } =
        req.query;
      const safePage = Math.max(1, parseInt(page, 10) || 1);
      const pageSize = Math.min(Math.max(1, parseInt(pageSizeParam, 10) || 10), 50);
      const legacyLimit =
        limit != null
          ? Math.min(Math.max(1, parseInt(limit, 10) || 1), 500)
          : null;
      const includeTotals = includeTotalsParam !== 'false' && includeTotalsParam !== '0';
      const filters = parsePartsOverviewFilters(req.query);
      const data = await DashboardPartsService.getPartsOverview({
        rcRegionId: rcRegionId || null,
        user: req.user || null,
        page: safePage,
        pageSize,
        limit: Number.isFinite(legacyLimit) ? legacyLimit : null,
        filters,
        includeTotals,
      });
      res.json(data);
    } catch (error) {
      next(error);
    }
  }

  /** GET /api/dashboard/parts-overview/totals — grand totals for summary cards */
  static async getPartsOverviewTotals(req, res, next) {
    try {
      const { rc_region_id: rcRegionId } = req.query;
      const filters = parsePartsOverviewFilters(req.query);
      const totals = await DashboardPartsService.getPartsTotals({
        rcRegionId: rcRegionId || null,
        user: req.user || null,
        filters,
      });
      res.json(totals);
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

  /** GET /api/dashboard/d2s-kpi/status — latest Azure blob + last ingest run */
  static async getD2sKpiIngestStatus(req, res, next) {
    try {
      res.json(await getD2sKpiIngestStatus());
    } catch (error) {
      next(error);
    }
  }

  /** POST /api/dashboard/d2s-kpi/ingest — manual sync from Azure blob */
  static async ingestD2sKpiBlob(req, res, next) {
    try {
      const force = Boolean(req.body?.force);
      const result = await ingestLatestKpiBlob({ force });
      res.json(result);
    } catch (error) {
      if (error.statusCode === 503 || error.statusCode === 404) {
        return res.status(error.statusCode).json({ error: error.message });
      }
      next(error);
    }
  }
}
