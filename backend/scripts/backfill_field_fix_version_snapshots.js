#!/usr/bin/env node
/**
 * Backfill field_fix_version_snapshots for existing field fixes.
 * Safe to re-run: uses INSERT ON CONFLICT DO NOTHING.
 *
 * Usage:
 *   node scripts/backfill_field_fix_version_snapshots.js
 *   node scripts/backfill_field_fix_version_snapshots.js --limit=50
 *   node scripts/backfill_field_fix_version_snapshots.js --field-fix-id=<uuid>
 */

import { query } from '../config/database.js';
import { FieldFixModel } from '../models/FieldFixModel.js';
import { FieldFixVersionSnapshotModel } from '../models/FieldFixVersionSnapshotModel.js';
import { FieldFixVersionSnapshotService } from '../services/FieldFixVersionSnapshotService.js';
import { buildVersionTimelineFromHistory } from '../utils/fieldFixVersionTimeline.js';
import { buildFieldFixSnapshotPayload } from '../utils/fieldFixVersionSnapshotPayload.js';

function parseArgs(argv) {
  const out = { limit: null, fieldFixId: null };
  for (const arg of argv) {
    if (arg.startsWith('--limit=')) out.limit = Number(arg.split('=')[1]);
    if (arg.startsWith('--field-fix-id=')) out.fieldFixId = arg.split('=')[1];
  }
  return out;
}

async function backfillOne(fieldFixId) {
  const ff = await FieldFixModel.findById(fieldFixId);
  if (!ff) return { skipped: true, reason: 'not_found' };

  const history = await FieldFixModel.getApprovalHistory(fieldFixId);
  const timeline = buildVersionTimelineFromHistory(ff, history);
  let created = 0;

  for (const item of timeline) {
    const existing = await FieldFixVersionSnapshotModel.findByFieldFixAndVersion(
      fieldFixId,
      item.version,
    );
    if (existing) continue;

    const payload = await buildFieldFixSnapshotPayload(fieldFixId);
    const row = await FieldFixVersionSnapshotModel.insertIfMissing({
      fieldFixId,
      versionLabel: item.version,
      snapshotJson: payload,
      createdBy: item.revisedBy || ff.created_by || null,
      derived: true,
    });
    if (row) created += 1;
  }

  return { created, versions: timeline.length };
}

async function main() {
  const { limit, fieldFixId } = parseArgs(process.argv.slice(2));

  if (fieldFixId) {
    const result = await backfillOne(fieldFixId);
    console.log(JSON.stringify({ fieldFixId, ...result }, null, 2));
    return;
  }

  let sql = `
    SELECT id FROM field_fixes
    WHERE status IS DISTINCT FROM 'draft'
    ORDER BY created_at ASC`;
  const params = [];
  if (Number.isFinite(limit) && limit > 0) {
    sql += ' LIMIT $1';
    params.push(limit);
  }

  const { rows } = await query(sql, params);
  let totalCreated = 0;
  for (const row of rows) {
    const result = await backfillOne(row.id);
    totalCreated += result.created || 0;
    console.log(`field_fix ${row.id}: created=${result.created ?? 0}`);
  }
  console.log(`Done. Snapshots created: ${totalCreated}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
