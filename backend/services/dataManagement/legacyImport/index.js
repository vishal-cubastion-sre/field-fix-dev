/*
 * LegacyImportService — public surface for the FFP 1.0 importer used
 * by the Data Management Console.
 *
 * The controller never reaches into pipeline.js directly; it goes
 * through these functions so test seams and audit logging stay in
 * one place.
 */

import pool from '../../../config/database.js';
import { runPipeline } from './pipeline.js';
import { RunState } from './runState.js';
import AuditService from '../AuditService.js';

/**
 * Kick off a run. The caller is expected to have written the two
 * uploaded zips to disk before calling.
 *
 * @param {object}   opts
 * @param {Array}    opts.zipPaths           Absolute zip paths in order [FFP_DUMP, dump12]
 * @param {object}   opts.user               Express req.user
 * @param {object}   opts.ffpDumpMeta        { filename, size }
 * @param {object}   opts.dump12Meta         { filename, size }
 * @returns {Promise<number>}                run id
 */
export async function startRun({ zipPaths, user, ffpDumpMeta, dump12Meta }) {
  const state = await RunState.create({
    userId: user?.id ?? null,
    ffpDump: ffpDumpMeta,
    dump12: dump12Meta,
  });

  await AuditService.record({
    userId: user?.id ?? null,
    action: 'LEGACY_IMPORT_START',
    targetTable: 'legacy_migration_runs',
    targetPk: state.runId,
    before: null,
    after: { run_id: state.runId, files: [ffpDumpMeta?.filename, dump12Meta?.filename] },
  }).catch(() => {});

  // Fire-and-forget; pipeline reports state back through the run row
  // (any failure is recorded on the run, not thrown to the client).
  // The caller has already responded HTTP 202 with the run id.
  runPipeline({
    runId: state.runId,
    zipPaths,
    userId: user?.id ?? null,
  }).catch((err) => {
    // Pipeline already catches and persists errors to the run row;
    // this is a last-ditch console log so a truly unexpected
    // exception is not silent.
    // eslint-disable-next-line no-console
    console.error('[legacy import] runPipeline crashed unexpectedly:', err);
  });

  return state.runId;
}

export async function getRun(runId) {
  const id = Number(runId);
  if (!Number.isFinite(id)) return null;
  const runRes = await pool.query(
    `SELECT id, started_by, started_at, finished_at, status, current_phase,
            cancel_requested, ffp_dump_filename, ffp_dump_size,
            dump12_filename, dump12_size, phases, validation_report, error_message,
            created_at, updated_at
       FROM legacy_migration_runs WHERE id = $1`,
    [id]
  );
  if (!runRes.rowCount) return null;
  const run = runRes.rows[0];
  const errs = await pool.query(
    `SELECT id, phase, source_table, source_pk, row_index, error_code, error_data, created_at
       FROM legacy_migration_run_errors WHERE run_id = $1 ORDER BY id LIMIT 500`,
    [id]
  );
  return { ...run, errors: errs.rows };
}

export async function listRuns({ limit = 50 } = {}) {
  const lim = Math.max(1, Math.min(Number(limit) || 50, 200));
  const r = await pool.query(
    `SELECT id, started_by, started_at, finished_at, status, current_phase,
            ffp_dump_filename, dump12_filename
       FROM legacy_migration_runs
      ORDER BY started_at DESC
      LIMIT $1`,
    [lim]
  );
  return r.rows;
}

export async function cancelRun(runId, user) {
  const id = Number(runId);
  if (!Number.isFinite(id)) return null;
  const res = await pool.query(
    `UPDATE legacy_migration_runs
        SET cancel_requested = TRUE, updated_at = NOW()
      WHERE id = $1 AND status IN ('pending', 'running')
      RETURNING id, status`,
    [id]
  );
  if (!res.rowCount) return null;
  await AuditService.record({
    userId: user?.id ?? null,
    action: 'LEGACY_IMPORT_CANCEL',
    targetTable: 'legacy_migration_runs',
    targetPk: id,
    before: null,
    after: { run_id: id, status: res.rows[0].status },
  }).catch(() => {});
  return res.rows[0];
}

export const LegacyImportService = {
  startRun,
  getRun,
  listRuns,
  cancelRun,
};

export default LegacyImportService;
