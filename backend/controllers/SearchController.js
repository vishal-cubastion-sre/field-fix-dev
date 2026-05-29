import { SearchService } from '../services/SearchService.js';
import {
  sanitizeSearchFilters,
  sanitizeSearchText,
  parseExportColumns,
} from '../utils/searchFilters.js';
import {
  FIELD_FIX_EXPORT_COLUMNS,
  VIN_EXPORT_COLUMNS,
} from '../services/ReportsGalleryExportService.js';

function parseFilters(query) {
  return sanitizeSearchFilters(query);
}

export class SearchController {
  static async quick(req, res, next) {
    try {
      const { q, scope, rc_region_id, gd_country } = req.query || {};
      const result = await SearchService.quick({
        user: req.user || null,
        q: sanitizeSearchText(q),
        scope: scope || 'all',
        rcRegionId: rc_region_id || null,
        gdCountry: gd_country || null,
      });
      res.json({ query: String(q || '').trim(), scope: scope || 'all', ...result });
    } catch (error) {
      next(error);
    }
  }

  static async fullFieldFixes(req, res, next) {
    try {
      const {
        q,
        scope,
        page,
        pageSize,
        rc_region_id,
        gd_country,
      } = req.query || {};
      const filters = parseFilters(req.query || {});
      const result = await SearchService.searchFieldFixes({
        user: req.user || null,
        q: sanitizeSearchText(q),
        scope: scope || 'all',
        page: page ? Number(page) : 1,
        pageSize: pageSize ? Number(pageSize) : 10,
        filters,
        rcRegionId: rc_region_id || null,
        gdCountry: gd_country || null,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  static async exportFieldFixes(req, res, next) {
    try {
      const filters = parseFilters(req.query || {});
      const columns = parseExportColumns(req.query?.columns, FIELD_FIX_EXPORT_COLUMNS);
      await SearchService.exportReportsFieldFixesCsv(res, {
        user: req.user || null,
        q: sanitizeSearchText(req.query?.q),
        scope: req.query?.scope || 'all',
        filters,
        columns,
        rcRegionId: req.query?.rc_region_id || null,
        gdCountry: req.query?.gd_country || null,
      });
    } catch (error) {
      next(error);
    }
  }

  static async exportVins(req, res, next) {
    try {
      const filters = parseFilters(req.query || {});
      const columns = parseExportColumns(req.query?.columns, VIN_EXPORT_COLUMNS);
      await SearchService.exportReportsVinsCsv(res, {
        user: req.user || null,
        q: sanitizeSearchText(req.query?.q),
        filters,
        columns,
        rcRegionId: req.query?.rc_region_id || null,
        gdCountry: req.query?.gd_country || null,
      });
    } catch (error) {
      next(error);
    }
  }

  static async searchVins(req, res, next) {
    try {
      const {
        q,
        page,
        pageSize,
        rc_region_id,
        gd_country,
      } = req.query || {};
      const filters = parseFilters(req.query || {});
      const result = await SearchService.searchVins({
        user: req.user || null,
        q: sanitizeSearchText(q),
        page: page ? Number(page) : 1,
        pageSize: pageSize ? Number(pageSize) : 10,
        filters,
        rcRegionId: rc_region_id || null,
        gdCountry: gd_country || null,
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  static async listRecents(req, res, next) {
    try {
      const rows = await SearchService.listRecents(req.user?.id, req.query?.limit || 10);
      res.json({ results: rows });
    } catch (error) {
      next(error);
    }
  }

  static async addRecent(req, res, next) {
    try {
      const row = await SearchService.addRecent(req.user?.id, req.body || {});
      res.status(201).json(row);
    } catch (error) {
      next(error);
    }
  }

  static async removeRecent(req, res, next) {
    try {
      const count = await SearchService.removeRecent(req.user?.id, req.params.id);
      res.json({ deleted: count });
    } catch (error) {
      next(error);
    }
  }

  static async clearRecents(req, res, next) {
    try {
      const count = await SearchService.clearRecents(req.user?.id);
      res.json({ deleted: count });
    } catch (error) {
      next(error);
    }
  }
}
