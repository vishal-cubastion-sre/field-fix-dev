/*
 * DataManagementController — thin HTTP layer over the
 * `services/dataManagement` modules. Validation and parameter
 * coercion live here; all SQL lives in the services.
 */

import SchemaIntrospectionService from '../services/dataManagement/SchemaIntrospectionService.js';
import TableReadService from '../services/dataManagement/TableReadService.js';
import TableWriteService from '../services/dataManagement/TableWriteService.js';
import TablePolicyService from '../services/dataManagement/TablePolicyService.js';
import CsvImportService from '../services/dataManagement/CsvImportService.js';
import DemoDataService from '../services/dataManagement/DemoDataService.js';
import MigrationMappingService from '../services/dataManagement/MigrationMappingService.js';
import MigrationRunService from '../services/dataManagement/MigrationRunService.js';
import LegacySourceService from '../services/dataManagement/LegacySourceService.js';
import LegacyImportService from '../services/dataManagement/legacyImport/index.js';
import AuditService from '../services/dataManagement/AuditService.js';
import { parseDataManagementRowQuery } from '../utils/queryParams.js';
import {
  getD2sKpiIngestStatus,
  ingestLatestKpiBlob,
} from '../services/d2s/D2sKpiBlobIngestService.js';

function parseFilters(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }
  return [];
}

function csvEscape(value) {
  if (value === null || value === undefined) return '';
  let s = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (s.includes('"') || s.includes(',') || s.includes('\n') || s.includes('\r')) {
    s = '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

export class DataManagementController {
  // ---------- Schema ----------
  static async getDomains(req, res, next) {
    try {
      res.json(await SchemaIntrospectionService.listDomains());
    } catch (err) {
      next(err);
    }
  }

  static async getTable(req, res, next) {
    try {
      const summary = await SchemaIntrospectionService.getTableSummary(req.params.tableName);
      if (!summary) return res.status(404).json({ error: 'Table not found or not allowed' });
      res.json(summary);
    } catch (err) {
      next(err);
    }
  }

  static async getRowCounts(req, res, next) {
    try {
      res.json(await SchemaIntrospectionService.getRowCounts());
    } catch (err) {
      next(err);
    }
  }

  static async getRecentActivity(req, res, next) {
    try {
      res.json(await SchemaIntrospectionService.getRecentlyUpdated());
    } catch (err) {
      next(err);
    }
  }

  static async getSchemaGraph(req, res, next) {
    try {
      res.json(await SchemaIntrospectionService.getSchemaGraph());
    } catch (err) {
      next(err);
    }
  }

  // ---------- Table read ----------
  static async listRows(req, res, next) {
    try {
      const data = await TableReadService.readRows(req.params.tableName, {
        ...parseDataManagementRowQuery(req.query),
        filters: parseFilters(req.query.filters),
      });
      res.json(data);
    } catch (err) {
      next(err);
    }
  }

  static async exportRowsCsv(req, res, next) {
    try {
      const tableName = req.params.tableName;
      if (!TablePolicyService.isAllowedTable(tableName)) {
        return res.status(403).json({ error: 'Table not allowed' });
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${tableName}.csv"`);
      let header = null;
      await TableReadService.streamRowsForExport(
        tableName,
        {
          ...parseDataManagementRowQuery(req.query),
          filters: parseFilters(req.query.filters),
        },
        async (chunk) => {
          if (chunk.header) {
            header = chunk.header;
            res.write(header.map(csvEscape).join(',') + '\n');
          } else if (chunk.rows && header) {
            for (const row of chunk.rows) {
              res.write(header.map((c) => csvEscape(row[c])).join(',') + '\n');
            }
          }
        }
      );
      res.end();
      await AuditService.record({
        userId: req.user?.id,
        action: 'EXPORT_CSV',
        targetTable: tableName,
        targetPk: null,
        before: null,
        after: null,
        metadata: { query: req.query },
      }).catch(() => {});
    } catch (err) {
      next(err);
    }
  }

  // ---------- Table write ----------
  static async createRow(req, res, next) {
    try {
      const created = await TableWriteService.insertRow(req.params.tableName, req.body, req.user);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  static async updateRow(req, res, next) {
    try {
      const updated = await TableWriteService.updateRow(
        req.params.tableName,
        req.params.id,
        req.body,
        req.user
      );
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }

  static async deleteRow(req, res, next) {
    try {
      const out = await TableWriteService.deleteRow(req.params.tableName, req.params.id, req.user);
      res.json(out);
    } catch (err) {
      next(err);
    }
  }

  static async listAudit(req, res, next) {
    try {
      const rows = await AuditService.listForTable(req.params.tableName, {
        limit: parseInt(req.query.limit, 10) || 100,
      });
      res.json(rows);
    } catch (err) {
      next(err);
    }
  }

  // ---------- CSV import ----------
  static async previewCsvImport(req, res, next) {
    try {
      const csvText = typeof req.body?.csvText === 'string' ? req.body.csvText : '';
      res.json(await CsvImportService.preview(req.params.tableName, csvText));
    } catch (err) {
      next(err);
    }
  }

  static async commitCsvImport(req, res, next) {
    try {
      const csvText = typeof req.body?.csvText === 'string' ? req.body.csvText : '';
      const conflict = Array.isArray(req.body?.conflict) ? req.body.conflict : undefined;
      const out = await CsvImportService.commit(req.params.tableName, csvText, {
        user: req.user,
        conflict,
      });
      res.json(out);
    } catch (err) {
      next(err);
    }
  }

  // ---------- Demo loader ----------
  static async runDemoImport(req, res, next) {
    try {
      const result = await DemoDataService.runImport({
        zipPath: req.body?.zipPath,
        dryRun: !!req.body?.dryRun,
        user: req.user,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  static async runDemoValidation(req, res, next) {
    try {
      const result = await DemoDataService.runValidation({
        zipPath: req.query?.zipPath,
        strict: req.query?.strict === '1' || req.query?.strict === 'true',
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  static async resetDemo(req, res, next) {
    try {
      const result = await DemoDataService.resetDemo({ user: req.user });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  // ---------- Migration mappings ----------
  static async listMappings(req, res, next) {
    try {
      res.json(await MigrationMappingService.listMappings());
    } catch (err) {
      next(err);
    }
  }

  static async getMapping(req, res, next) {
    try {
      const m = await MigrationMappingService.getMapping(req.params.id);
      if (!m) return res.status(404).json({ error: 'Mapping not found' });
      res.json(m);
    } catch (err) {
      next(err);
    }
  }

  static async createMapping(req, res, next) {
    try {
      const created = await MigrationMappingService.createMapping({ ...req.body, user: req.user });
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }

  static async updateMapping(req, res, next) {
    try {
      const updated = await MigrationMappingService.updateMapping(req.params.id, req.body, req.user);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }

  static async deleteMapping(req, res, next) {
    try {
      await MigrationMappingService.deleteMapping(req.params.id, req.user);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  }

  // ---------- Migration runs ----------
  static async listRuns(req, res, next) {
    try {
      res.json(await MigrationRunService.listRuns({ mappingId: req.query.mappingId }));
    } catch (err) {
      next(err);
    }
  }

  static async getRun(req, res, next) {
    try {
      const run = await MigrationRunService.getRun(req.params.id);
      if (!run) return res.status(404).json({ error: 'Run not found' });
      res.json(run);
    } catch (err) {
      next(err);
    }
  }

  static async executeRun(req, res, next) {
    try {
      const out = await MigrationRunService.runMigration({
        mappingId: req.body?.mappingId,
        sourceCsv: req.body?.csvText || '',
        dryRun: !!req.body?.dryRun,
        user: req.user,
      });
      res.json(out);
    } catch (err) {
      next(err);
    }
  }

  // ---------- Legacy DB (optional) ----------
  static async legacyStatus(req, res, next) {
    try {
      res.json({ enabled: LegacySourceService.isEnabled() });
    } catch (err) {
      next(err);
    }
  }

  static async legacyListTables(req, res, next) {
    try {
      res.json(await LegacySourceService.listTables());
    } catch (err) {
      next(err);
    }
  }

  static async legacyTableRows(req, res, next) {
    try {
      const data = await LegacySourceService.readRows(req.params.tableName, {
        page: req.query.page,
        pageSize: req.query.pageSize,
      });
      res.json(data);
    } catch (err) {
      next(err);
    }
  }

  // ---------- FFP 1.0 Importer ----------
  static async legacyImportUpload(req, res, next) {
    try {
      const ffpFile = req.files?.ffp_dump?.[0];
      const dump12File = req.files?.dump12?.[0];
      if (!ffpFile && !dump12File) {
        return res.status(400).json({
          error: 'At least one of ffp_dump or dump12 zip files is required',
        });
      }
      const zipPaths = [ffpFile?.path, dump12File?.path].filter(Boolean);
      const runId = await LegacyImportService.startRun({
        zipPaths,
        user: req.user,
        ffpDumpMeta: ffpFile
          ? { filename: ffpFile.originalname, size: ffpFile.size }
          : null,
        dump12Meta: dump12File
          ? { filename: dump12File.originalname, size: dump12File.size }
          : null,
      });
      res.status(202).json({ runId, status: 'pending' });
    } catch (err) {
      next(err);
    }
  }

  static async legacyImportListRuns(req, res, next) {
    try {
      const rows = await LegacyImportService.listRuns({ limit: req.query.limit });
      res.json(rows);
    } catch (err) {
      next(err);
    }
  }

  static async legacyImportGetRun(req, res, next) {
    try {
      const run = await LegacyImportService.getRun(req.params.id);
      if (!run) return res.status(404).json({ error: 'Run not found' });
      res.json(run);
    } catch (err) {
      next(err);
    }
  }

  static async legacyImportCancel(req, res, next) {
    try {
      const out = await LegacyImportService.cancelRun(req.params.id, req.user);
      if (!out) return res.status(404).json({ error: 'Run not found or not cancellable' });
      res.json({ runId: Number(req.params.id), cancel_requested: true });
    } catch (err) {
      next(err);
    }
  }

  // ---------- D2S KPI blob ingest (dashboard file sharing) ----------
  static async getD2sKpiIngestStatus(req, res, next) {
    try {
      res.json(await getD2sKpiIngestStatus());
    } catch (err) {
      next(err);
    }
  }

  static async ingestD2sKpiBlob(req, res, next) {
    try {
      const force = Boolean(req.body?.force);
      const result = await ingestLatestKpiBlob({ force });
      res.json(result);
    } catch (err) {
      if (err.statusCode === 503 || err.statusCode === 404) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      next(err);
    }
  }
}

export default DataManagementController;
