import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveD2sSyncStatusOnSave } from '../services/MasterCftService.js';

describe('MasterCftService D2S sync status on save', () => {
  it('leaves status pending when D2S is enabled and columns exist', () => {
    const result = resolveD2sSyncStatusOnSave({
      hasNewColumns: true,
      d2sEnabled: true,
      savedStatus: 'pending',
    });

    assert.equal(result.d2s_sync_status, 'pending');
    assert.equal(result.persistSkipped, false);
    assert.equal(result.d2s_error_message, null);
  });

  it('does not mark success on save even if a prior synced status exists in memory', () => {
    const result = resolveD2sSyncStatusOnSave({
      hasNewColumns: true,
      d2sEnabled: true,
      savedStatus: 'pending',
    });

    assert.notEqual(result.d2s_sync_status, 'success');
  });

  it('marks skipped when D2S API is disabled', () => {
    const result = resolveD2sSyncStatusOnSave({
      hasNewColumns: true,
      d2sEnabled: false,
      savedStatus: 'pending',
    });

    assert.equal(result.d2s_sync_status, 'skipped');
    assert.equal(result.d2s_error_message, 'D2S API disabled');
    assert.equal(result.persistSkipped, true);
  });

  it('marks skipped when D2S columns are unavailable', () => {
    const result = resolveD2sSyncStatusOnSave({
      hasNewColumns: false,
      d2sEnabled: true,
      savedStatus: null,
    });

    assert.equal(result.d2s_sync_status, 'skipped');
    assert.equal(result.d2s_error_message, 'D2S columns not available');
    assert.equal(result.persistSkipped, false);
  });
});
