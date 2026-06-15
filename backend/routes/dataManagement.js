/*
 * Data Management Console routes.
 *
 * Every route here is matched against `api_registry` by the global
 * `rbac` middleware mounted in `server.js`, so the path patterns
 * below MUST stay in lockstep with the seeder in
 * `backend/seeders/user-management/apiRegistry.js`.
 *
 * READ vs FULL:
 *  - GET → READ
 *  - POST preview / dry-run → READ
 *  - POST commit / mutate / execute / DELETE → FULL
 */

import express from 'express';
import multer from 'multer';
import os from 'os';
import path from 'path';
import fs from 'fs';
import { DataManagementController as C } from '../controllers/DataManagementController.js';

const router = express.Router();

// Multer storage for the FFP 1.0 importer. Files are streamed straight
// to disk inside the OS temp dir so the 494 MB Falcon CSV never lands
// in memory. Per-file limit is 2 GB which comfortably exceeds the
// largest combined dump we have observed (~1 GB).
const legacyUploadDir = path.join(os.tmpdir(), 'ffp1-uploads');
try {
  fs.mkdirSync(legacyUploadDir, { recursive: true });
} catch {
  /* ignore */
}
const legacyUpload = multer({
  storage: multer.diskStorage({
    destination: legacyUploadDir,
    filename: (_req, file, cb) => {
      const safe = file.originalname.replace(/[^A-Za-z0-9._-]/g, '_');
      cb(null, `${Date.now()}-${safe}`);
    },
  }),
  limits: {
    fileSize: 2 * 1024 * 1024 * 1024, // 2 GB per file
    files: 2,
  },
  fileFilter: (_req, file, cb) => {
    if (/\.zip$/i.test(file.originalname)) {
      cb(null, true);
    } else {
      cb(new Error('Only .zip files are accepted for legacy imports'));
    }
  },
});

// ---------- Schema explorer ----------
router.get('/schema/domains', C.getDomains);
router.get('/schema/row-counts', C.getRowCounts);
router.get('/schema/recent-activity', C.getRecentActivity);
router.get('/schema/graph', C.getSchemaGraph);
router.get('/schema/tables/:tableName', C.getTable);

// ---------- Table browser / export ----------
router.get('/tables/:tableName/rows', C.listRows);
router.get('/tables/:tableName/export', C.exportRowsCsv);
router.get('/tables/:tableName/audit', C.listAudit);

// ---------- Table mutations (allowlist enforced in service) ----------
router.post('/tables/:tableName/rows', C.createRow);
router.patch('/tables/:tableName/rows/:id', C.updateRow);
router.delete('/tables/:tableName/rows/:id', C.deleteRow);

// ---------- CSV import preview / commit ----------
router.post('/import/:tableName/preview', C.previewCsvImport);
router.post('/import/:tableName/commit', C.commitCsvImport);

// ---------- Demo loader ----------
router.get('/demo/validate', C.runDemoValidation);
router.post('/demo/import', C.runDemoImport);
router.post('/demo/reset', C.resetDemo);

// ---------- Migration mapper ----------
router.get('/migrations/mappings', C.listMappings);
router.get('/migrations/mappings/:id', C.getMapping);
router.post('/migrations/mappings', C.createMapping);
router.put('/migrations/mappings/:id', C.updateMapping);
router.delete('/migrations/mappings/:id', C.deleteMapping);

router.get('/migrations/runs', C.listRuns);
router.get('/migrations/runs/:id', C.getRun);
router.post('/migrations/runs', C.executeRun);

// ---------- Legacy DB (optional, read-only) ----------
router.get('/legacy/status', C.legacyStatus);
router.get('/legacy/tables', C.legacyListTables);
router.get('/legacy/tables/:tableName/rows', C.legacyTableRows);

// ---------- FFP 1.0 Importer ----------
router.post(
  '/legacy-import/upload',
  legacyUpload.fields([
    { name: 'ffp_dump', maxCount: 1 },
    { name: 'dump12', maxCount: 1 },
  ]),
  C.legacyImportUpload
);
router.get('/legacy-import/runs', C.legacyImportListRuns);
router.get('/legacy-import/runs/:id', C.legacyImportGetRun);
router.post('/legacy-import/runs/:id/cancel', C.legacyImportCancel);

// ---------- D2S KPI blob ingest (dashboard) ----------
router.get('/d2s-kpi/status', C.getD2sKpiIngestStatus);
router.post('/d2s-kpi/ingest', C.ingestD2sKpiBlob);

export default router;
