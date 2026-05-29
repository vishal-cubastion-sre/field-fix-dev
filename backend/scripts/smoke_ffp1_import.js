#!/usr/bin/env node
/*
 * End-to-end smoke test for the FFP 1.0 importer.
 *
 * Runs the full pipeline against the user's actual zip files without
 * going through the HTTP layer, then prints the resulting run row +
 * validation report.
 *
 * Usage:
 *   node scripts/smoke_ffp1_import.js \
 *       "/Users/.../Downloads/FFP_DUMP (1).zip" \
 *       "/Users/.../Downloads/dump12 (1) (1).zip"
 */

import '../load-env.js';
import path from 'path';
import { startRun, getRun } from '../services/dataManagement/legacyImport/index.js';
import pool from '../config/database.js';

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fmtPhase(p) {
  const pct = p.total ? Math.round(((p.processed || 0) / p.total) * 100) : 0;
  return `  ${p.status.padEnd(8)} ${p.key.padEnd(20)} ${(p.processed || 0)}/${p.total ?? '?'}  ${pct}%  ${
    p.errors ? `${p.errors} err` : ''
  }`;
}

async function main() {
  const [ffp, dump12] = process.argv.slice(2);
  if (!ffp && !dump12) {
    console.error('Usage: smoke_ffp1_import.js <ffp_dump.zip> [dump12.zip]');
    process.exit(2);
  }
  const zipPaths = [ffp, dump12].filter(Boolean).map((p) => path.resolve(p));
  console.log('[smoke] starting pipeline with zips:', zipPaths);

  const runId = await startRun({
    zipPaths,
    user: { id: null },
    ffpDumpMeta: ffp ? { filename: path.basename(ffp), size: null } : null,
    dump12Meta: dump12 ? { filename: path.basename(dump12), size: null } : null,
  });
  console.log(`[smoke] run id = ${runId}`);

  let lastPhase = '';
  while (true) {
    const run = await getRun(runId);
    if (!run) break;
    if (run.current_phase !== lastPhase) {
      lastPhase = run.current_phase;
      console.log(`[smoke] now in phase: ${lastPhase}`);
    }
    if (['success', 'failed', 'partial_failure', 'cancelled'].includes(run.status)) {
      console.log(`\n[smoke] FINAL status = ${run.status}`);
      console.log('[smoke] phases:');
      for (const p of run.phases) console.log(fmtPhase(p));
      if (run.error_message) console.log('[smoke] error_message:', run.error_message);
      if (run.validation_report) {
        console.log('\n[smoke] validation_report:');
        console.log(JSON.stringify(run.validation_report, null, 2));
      }
      if (run.errors && run.errors.length) {
        console.log(`\n[smoke] per-row errors (first 5 of ${run.errors.length}):`);
        for (const e of run.errors.slice(0, 5)) {
          console.log(`  [${e.phase}] ${e.source_table} ${e.source_pk} → ${e.error_code} ${JSON.stringify(e.error_data)}`);
        }
      }
      break;
    }
    await sleep(2000);
  }

  await pool.end();
}

main().catch((err) => {
  console.error('[smoke] fatal:', err);
  process.exit(1);
});
