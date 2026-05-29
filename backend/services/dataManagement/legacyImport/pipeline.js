/*
 * pipeline.js — orchestrator that runs every FFP 1.0 → 2.0 phase in
 * order, updating the `legacy_migration_runs` row as it goes.
 *
 * Phases are deliberately small modules under `./phases/`. Each phase
 * exports a default async function `(ctx) => void` that:
 *   - reads the CSVs it needs from `ctx.csvFiles[KEY]`
 *   - writes to FFP 2.0 tables using the shared `pool` connection
 *   - reports progress through `ctx.state.bumpPhaseProgress(...)`
 *   - never throws on per-row errors — those are appended to
 *     `legacy_migration_run_errors` via `ctx.state.recordError(...)`
 *   - throws only for phase-level catastrophes (missing CSV, schema
 *     drift, …). The orchestrator catches those and marks the run as
 *     `failed` so the operator can fix the issue and retry.
 *
 * Idempotency: every INSERT uses `ON CONFLICT … DO UPDATE` keyed on
 * either the natural business key (e.g. SM_REF_NO) or the
 * `legacy_migration_xref` row, so re-uploading the same dumps is an
 * upsert, never a duplicate.
 */

import pool from '../../../config/database.js';
import { extractDumps, cleanupWorkdir } from './archiveExtractor.js';
import { ReferenceMaps } from './referenceMaps.js';
import { RunState } from './runState.js';

import phase01_extract from './phases/01_extract.js';
import phase02_load_staging from './phases/02_load_staging.js';
import phase03_reference_maps from './phases/03_reference_maps.js';
import phase04_master_data from './phases/04_master_data.js';
import phase05_demo_admin from './phases/05_demo_admin.js';
import phase06_country_aliases from './phases/06_country_aliases.js';
import phase07_field_fixes from './phases/07_field_fixes.js';
import phase08_master_cft from './phases/08_master_cft.js';
import phase09_field_fix_parts from './phases/09_field_fix_parts.js';
import phase10_vins from './phases/10_vins.js';
import phase11_region_releases from './phases/11_region_releases.js';
import phase12_approval_history from './phases/12_approval_history.js';
import phase13_documents from './phases/13_documents.js';
import phase14_falcon from './phases/14_falcon.js';
import phase15_validate from './phases/15_validate.js';

// Order matters — every later phase depends on the earlier ones.
const PHASES = [
  { key: 'extract', label: 'Extract & classify CSVs', fn: phase01_extract },
  { key: 'staging', label: 'Validate CSV staging files', fn: phase02_load_staging },
  { key: 'reference_maps', label: 'Build legacy reference maps', fn: phase03_reference_maps },
  { key: 'master_data', label: 'Master-data sync', fn: phase04_master_data },
  { key: 'demo_admin', label: 'Ensure demo_admin owner user', fn: phase05_demo_admin },
  { key: 'country_aliases', label: 'Resolve country aliases', fn: phase06_country_aliases },
  { key: 'field_fixes', label: 'Field-fix headers', fn: phase07_field_fixes },
  { key: 'master_cft', label: 'Master CFT compatibility rows', fn: phase08_master_cft },
  { key: 'field_fix_parts', label: 'Field-fix parts', fn: phase09_field_fix_parts },
  { key: 'field_fix_vins', label: 'Field-fix VINs (streaming)', fn: phase10_vins },
  { key: 'region_releases', label: 'Region releases', fn: phase11_region_releases },
  { key: 'approval_history', label: 'Approval history', fn: phase12_approval_history },
  { key: 'documents', label: 'Documents (metadata)', fn: phase13_documents },
  { key: 'falcon_claims', label: 'Falcon claim sync (streaming)', fn: phase14_falcon },
  { key: 'validate', label: 'Validation report', fn: phase15_validate },
];

// One advisory lock keyspace value — picked arbitrarily but stable so
// concurrent runs across processes are blocked.
const ADVISORY_LOCK_KEY = 9114281;

async function withAdvisoryLock(fn) {
  const client = await pool.connect();
  try {
    // Try to acquire; if it can't, abort immediately. We do NOT block
    // because the UI surface is one-at-a-time anyway, and queuing
    // would let the user double-submit.
    const got = await client.query(`SELECT pg_try_advisory_lock($1) AS got`, [ADVISORY_LOCK_KEY]);
    if (!got.rows[0].got) {
      const err = new Error('Another FFP 1.0 import is already in progress');
      err.code = 'IMPORT_IN_PROGRESS';
      throw err;
    }
    try {
      return await fn(client);
    } finally {
      await client.query(`SELECT pg_advisory_unlock($1)`, [ADVISORY_LOCK_KEY]).catch(() => {});
    }
  } finally {
    client.release();
  }
}

/**
 * Run the full pipeline. This is invoked from the upload route AFTER
 * the response has already been sent (HTTP 202 + runId), so callers
 * should NOT await it; instead handle errors via the run row itself.
 */
export async function runPipeline({ runId, zipPaths, userId, baseWorkdir = null }) {
  const state = await RunState.load(runId);
  if (!state) throw new Error(`Run ${runId} not found`);

  await state.setStatus('running');

  let workdir = null;
  try {
    await withAdvisoryLock(async () => {
      // Phase 1 — extract zips to disk.
      await state.beginPhase('extract', 'Extract & classify CSVs');
      const extracted = await extractDumps(zipPaths, baseWorkdir);
      workdir = extracted.workdir;
      await state.setStatus('running', { workdir });
      const csvFiles = extracted.csvFiles;
      await state.setPhaseTotal(Object.keys(csvFiles).length);
      for (const _key of Object.keys(csvFiles)) {
        await state.bumpPhaseProgress(1);
      }
      await state.finishPhase({
        summary: {
          extracted_csvs: Object.keys(csvFiles).sort(),
          workdir,
        },
      });

      // Build a shared context handed to every later phase.
      const ctx = {
        state,
        runId,
        userId: userId ?? null,
        csvFiles,
        pool,
        refs: new ReferenceMaps(),
        // Placeholders populated by later phases:
        demoAdminUserId: null,
        regionByCode: new Map(),
        countryById: new Map(),
        fieldFixByLegacyId: new Map(), // legacy SERVICE_ID -> { id, cft, campaign_type, status }
        fieldFixVinByLegacy: new Map(), // legacy VIN_ID -> field_fix_vin UUID
        smRefByLegacyId: new Map(), // legacy SERVICE_ID -> SM_REF_NO
        roleReviewFlags: [],
        validationFlags: {
          ambiguous_pending_status: 0,
          missing_pending_status: 0,
          unmapped_pending_status: 0,
          unresolved_country_names: new Set(),
          rows_missing_resolved_wsc: 0,
        },
      };

      for (const phase of PHASES.slice(1)) {
        if (await state.refreshCancelFlag()) {
          await state.setStatus('cancelled');
          return;
        }
        await state.beginPhase(phase.key, phase.label);
        try {
          await phase.fn(ctx);
          await state.finishPhase();
        } catch (err) {
          await state.failPhase(err);
          throw err;
        }
      }
    });

    await state.setStatus('success', { finished: true });
  } catch (err) {
    const status = err && err.code === 'IMPORT_IN_PROGRESS' ? 'failed' : 'failed';
    await state.setStatus(status, {
      finished: true,
      error: err?.message || String(err),
    });
  } finally {
    // Always remove the temp workdir, success or failure.
    if (workdir) {
      await cleanupWorkdir(workdir).catch(() => {});
    }
  }
}

export { PHASES };
export default { runPipeline, PHASES };
