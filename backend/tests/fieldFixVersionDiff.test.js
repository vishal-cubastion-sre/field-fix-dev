import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { diffVersionSnapshots } from '../utils/fieldFixVersionDiff.js';
import {
  buildVersionTimelineFromHistory,
  versionLabelForApprovalBoundary,
} from '../utils/fieldFixVersionTimeline.js';

describe('fieldFixVersionDiff', () => {
  it('detects scalar field changes', () => {
    const before = {
      fieldFix: { name: 'A', work_summary: 'Old' },
      procedures: [],
      parts: [],
      vins: [],
      documents: [],
    };
    const after = {
      fieldFix: { name: 'B', work_summary: 'Old' },
      procedures: [],
      parts: [],
      vins: [],
      documents: [],
    };
    const { changedFields, documentChanges } = diffVersionSnapshots(before, after);
    assert.equal(changedFields.length, 1);
    assert.equal(changedFields[0].field, 'name');
    assert.equal(documentChanges.length, 0);
  });

  it('tags document added, modified, removed', () => {
    const before = {
      fieldFix: {},
      procedures: [],
      parts: [],
      vins: [],
      documents: [
        { id: '1', document_type: 'qm_document', file_name: 'a.docx', fingerprint: 'a1' },
        { id: '2', document_type: 'region_document', file_name: 'b.docx', fingerprint: 'b1' },
      ],
    };
    const after = {
      fieldFix: {},
      procedures: [],
      parts: [],
      vins: [],
      documents: [
        { id: '1', document_type: 'qm_document', file_name: 'a.docx', fingerprint: 'a2' },
        { id: '3', document_type: 'additional', file_name: 'c.pdf', fingerprint: 'c1' },
      ],
    };
    const { documentChanges } = diffVersionSnapshots(before, after);
    const actions = Object.fromEntries(documentChanges.map((d) => [d.documentId, d.action]));
    assert.equal(actions['1'], 'Modified');
    assert.equal(actions['2'], 'Removed');
    assert.equal(actions['3'], 'Added');
  });
});

describe('fieldFixVersionTimeline', () => {
  it('builds 1.0 and 2.0 from return then approval', () => {
    const ff = { created_at: '2025-05-28T10:00:00Z', created_by: 'Creator' };
    const history = [
      { id: 'r1', action: 'returned', acted_at: '2025-05-29T08:00:00Z', remarks: 'Fix docs' },
      { id: 'a1', action: 'approved', acted_at: '2025-05-29T08:21:00Z', acted_by: 'QM Creator', remarks: 'Re-released' },
    ];
    const timeline = buildVersionTimelineFromHistory(ff, history);
    assert.equal(timeline.length, 2);
    assert.equal(timeline[0].version, '1.0');
    assert.equal(timeline[1].version, '2.0');
    assert.equal(versionLabelForApprovalBoundary(history, 'a1'), '2.0');
  });
});
