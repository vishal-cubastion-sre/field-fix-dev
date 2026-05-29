/*
 * DemoDataService — programmatic access to the dashboard demo
 * CSV pack importer and validator.
 *
 * We deliberately re-use the in-process exports of
 * `import_dashboard_demo_csv_pack.js` and `validate_dashboard_demo_rollups.js`
 * rather than `spawn()`-ing them — same JWT-authenticated session,
 * same pool, same audit context. The CLI scripts remain untouched
 * for direct ops use.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { importPack } from '../../scripts/import_dashboard_demo_csv_pack.js';
import {
  computeRollups,
  loadExpected,
  compareRow,
} from '../../scripts/validate_dashboard_demo_rollups.js';
import pool from '../../config/database.js';
import AuditService from './AuditService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function defaultZipPath() {
  const candidates = [
    path.resolve(process.cwd(), 'ffp_dashboard_demo_csv_pack.zip'),
    path.resolve(__dirname, '../../../ffp_dashboard_demo_csv_pack.zip'),
    path.resolve(process.env.HOME || '', 'Downloads/ffp_dashboard_demo_csv_pack.zip'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function resolveZipPath(maybePath) {
  if (maybePath) {
    return path.resolve(maybePath);
  }
  const found = defaultZipPath();
  if (!found) {
    throw Object.assign(new Error('Demo pack ZIP not found. Pass `zipPath` or upload to project root.'), {
      statusCode: 400,
    });
  }
  return found;
}

async function runImport({ zipPath, dryRun = false, user } = {}) {
  const resolved = resolveZipPath(zipPath);
  const startedAt = new Date();
  try {
    await importPack(resolved, { dryRun });
    const finishedAt = new Date();
    await AuditService.record({
      userId: user?.id,
      action: dryRun ? 'DEMO_IMPORT_DRY_RUN' : 'DEMO_IMPORT',
      targetTable: 'data_management',
      targetPk: null,
      before: null,
      after: null,
      metadata: {
        zipPath: resolved,
        dryRun,
        startedAt: startedAt.toISOString(),
        finishedAt: finishedAt.toISOString(),
      },
    }).catch(() => {});
    return {
      ok: true,
      dryRun,
      zipPath: resolved,
      startedAt,
      finishedAt,
    };
  } catch (err) {
    await AuditService.record({
      userId: user?.id,
      action: dryRun ? 'DEMO_IMPORT_DRY_RUN_FAILED' : 'DEMO_IMPORT_FAILED',
      targetTable: 'data_management',
      targetPk: null,
      before: null,
      after: null,
      metadata: { zipPath: resolved, dryRun, error: err.message },
    }).catch(() => {});
    throw err;
  }
}

async function runValidation({ zipPath, strict = false } = {}) {
  const resolved = resolveZipPath(zipPath);
  const expectedRows = loadExpected(resolved);
  const actualRows = await computeRollups();
  const expectedByCft = new Map(expectedRows.map((r) => [r.cft_number, r]));
  const actualByCft = new Map(actualRows.map((r) => [r.cft_number, r]));

  const results = [];
  let mismatchCount = 0;
  let missing = 0;

  for (const cft of expectedByCft.keys()) {
    const exp = expectedByCft.get(cft);
    const act = actualByCft.get(cft);
    if (!act) {
      missing++;
      results.push({ cft, status: 'missing', diffs: [] });
      continue;
    }
    const diffs = compareRow(exp, act, { strict });
    if (diffs.length === 0) {
      results.push({ cft, status: 'ok', diffs: [] });
    } else {
      mismatchCount++;
      results.push({ cft, status: 'mismatch', diffs });
    }
  }

  const extras = [...actualByCft.keys()]
    .filter((cft) => !expectedByCft.has(cft))
    .map((cft) => ({ cft, status: 'extra', diffs: [] }));

  return {
    zipPath: resolved,
    strict,
    pass: mismatchCount === 0 && missing === 0,
    summary: {
      total: expectedByCft.size,
      ok: results.filter((r) => r.status === 'ok').length,
      mismatch: mismatchCount,
      missing,
      extra: extras.length,
    },
    results: [...results, ...extras],
  };
}

/**
 * Reset just the rows we know were inserted by the demo pack.  This
 * uses the `demo_seed_records` ledger (created in migration 076), so
 * we can safely tear down without touching user-created rows.
 */
async function resetDemo({ user } = {}) {
  const exists = await pool.query(
    `SELECT 1 FROM information_schema.tables
     WHERE table_schema = current_schema() AND table_name = 'demo_seed_records' LIMIT 1`
  );
  if (exists.rowCount === 0) {
    throw Object.assign(new Error('demo_seed_records ledger not present yet (run migration 076)'), {
      statusCode: 412,
    });
  }
  const batches = await pool.query(
    `SELECT batch_id, target_table, target_pk FROM demo_seed_records ORDER BY id DESC`
  );

  const grouped = new Map();
  for (const row of batches.rows) {
    if (!grouped.has(row.target_table)) grouped.set(row.target_table, []);
    grouped.get(row.target_table).push(row.target_pk);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const [table, ids] of grouped.entries()) {
      await client.query(`DELETE FROM "${table}" WHERE id::text = ANY($1::text[])`, [ids]);
    }
    await client.query(`DELETE FROM demo_seed_records`);
    await AuditService.record({
      client,
      userId: user?.id,
      action: 'DEMO_RESET',
      targetTable: 'demo_seed_records',
      targetPk: null,
      before: null,
      after: null,
      metadata: { batches: batches.rows.length },
    });
    await client.query('COMMIT');
    return { ok: true, deletedRows: batches.rows.length };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export const DemoDataService = {
  runImport,
  runValidation,
  resetDemo,
  defaultZipPath,
};

export default DemoDataService;
