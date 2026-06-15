import { FieldFixModel } from '../models/FieldFixModel.js';
import { FieldFixVersionSnapshotModel } from '../models/FieldFixVersionSnapshotModel.js';
import { buildFieldFixSnapshotPayload } from '../utils/fieldFixVersionSnapshotPayload.js';
import { diffVersionSnapshots } from '../utils/fieldFixVersionDiff.js';
import {
  buildVersionTimelineFromHistory,
  versionLabelForApprovalBoundary,
} from '../utils/fieldFixVersionTimeline.js';

export class FieldFixVersionSnapshotService {
  static async captureSnapshot(fieldFixId, versionLabel, { createdBy = null, derived = false } = {}) {
    const payload = await buildFieldFixSnapshotPayload(fieldFixId);
    return FieldFixVersionSnapshotModel.insertIfMissing({
      fieldFixId,
      versionLabel,
      snapshotJson: payload,
      createdBy,
      derived,
    });
  }

  /**
   * After version 1.0 create — idempotent.
   */
  static async captureOriginalVersion(fieldFixId, actingUser = null) {
    const ff = await FieldFixModel.findById(fieldFixId);
    if (!ff) return null;
    const createdBy = actingUser?.name ?? actingUser?.email ?? ff.created_by ?? null;
    return FieldFixVersionSnapshotService.captureSnapshot(fieldFixId, '1.0', { createdBy });
  }

  /**
   * When the latest approval completes a return→resubmit boundary, capture that major version.
   */
  static async maybeCaptureAfterLatestApproval(fieldFixId, actingUser = null) {
    const history = await FieldFixModel.getApprovalHistory(fieldFixId);
    const approvals = history
      .filter((h) => h.action === 'approved')
      .sort((a, b) => new Date(b.acted_at).getTime() - new Date(a.acted_at).getTime());
    const latest = approvals[0];
    if (!latest) return null;

    const versionLabel = versionLabelForApprovalBoundary(history, latest.id);
    if (!versionLabel || versionLabel === '1.0') {
      return null;
    }
    const createdBy = actingUser?.name ?? actingUser?.email ?? null;
    return FieldFixVersionSnapshotService.captureSnapshot(fieldFixId, versionLabel, { createdBy });
  }

  static async listVersions(fieldFixId, user = null, scope = {}) {
    const { FieldFixService } = await import('./FieldFixService.js');
    const ff = await FieldFixService.getFieldFixById(fieldFixId, user, scope);
    const history = await FieldFixModel.getApprovalHistory(fieldFixId);
    const timeline = buildVersionTimelineFromHistory(ff, history);
    const snapshots = await FieldFixVersionSnapshotModel.listByFieldFixId(fieldFixId, {
      includePayload: true,
    });
    const snapshotByVersion = new Map(snapshots.map((s) => [s.version_label, s]));

    const chronological = [...timeline];
    const versions = [];

    for (let i = 0; i < chronological.length; i++) {
      const item = chronological[i];
      const prev = i > 0 ? snapshotByVersion.get(chronological[i - 1].version)?.snapshot_json : null;
      const currentSnap = snapshotByVersion.get(item.version);
      const currentPayload = currentSnap?.snapshot_json ?? null;
      const diff =
        i > 0 && currentPayload != null
          ? diffVersionSnapshots(prev ?? null, currentPayload)
          : { changedFields: [], documentChanges: [] };

      versions.push({
        version: item.version,
        revisedBy: item.revisedBy,
        revisedDate: item.revisedDate,
        revisionRemarks: item.revisionRemarks,
        status: item.status,
        isOriginal: Boolean(item.isOriginal),
        id: item.id,
        hasSnapshot: Boolean(currentSnap),
        derived: Boolean(currentSnap?.derived),
        changedFields: diff.changedFields,
        documentChanges: diff.documentChanges,
      });
    }

    return versions.reverse();
  }

  static async getVersionSnapshot(fieldFixId, versionLabel, user = null, scope = {}) {
    const { FieldFixService } = await import('./FieldFixService.js');
    await FieldFixService.getFieldFixById(fieldFixId, user, scope);

    const label = decodeURIComponent(String(versionLabel || '').trim());
    const row = await FieldFixVersionSnapshotModel.findByFieldFixAndVersion(fieldFixId, label);
    if (!row) {
      const err = new Error(`Version ${label} snapshot not found`);
      err.statusCode = 404;
      throw err;
    }
    return {
      version: row.version_label,
      derived: row.derived,
      createdAt: row.created_at,
      createdBy: row.created_by,
      snapshot: row.snapshot_json,
    };
  }

  static async getVersionDiff(fieldFixId, versionLabel, user = null, scope = {}) {
    const { FieldFixService } = await import('./FieldFixService.js');
    await FieldFixService.getFieldFixById(fieldFixId, user, scope);

    const label = decodeURIComponent(String(versionLabel || '').trim());
    const row = await FieldFixVersionSnapshotModel.findByFieldFixAndVersion(fieldFixId, label);
    if (!row) {
      const err = new Error(`Version ${label} snapshot not found`);
      err.statusCode = 404;
      throw err;
    }

    const history = await FieldFixModel.getApprovalHistory(fieldFixId);
    const ff = await FieldFixModel.findById(fieldFixId);
    const timeline = buildVersionTimelineFromHistory(ff, history);
    const idx = timeline.findIndex((t) => t.version === label);
    let beforePayload = null;
    if (idx > 0) {
      const prevLabel = timeline[idx - 1].version;
      const prevRow = await FieldFixVersionSnapshotModel.findByFieldFixAndVersion(fieldFixId, prevLabel);
      beforePayload = prevRow?.snapshot_json ?? null;
    }

    return {
      version: label,
      previousVersion: idx > 0 ? timeline[idx - 1].version : null,
      derived: row.derived,
      ...diffVersionSnapshots(beforePayload, row.snapshot_json),
    };
  }
}
