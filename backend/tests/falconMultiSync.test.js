import test from 'node:test';
import assert from 'node:assert/strict';
import { FALCON_SYNC_STATUS } from '../services/falcon/falconApiContracts.js';

test('FALCON_SYNC_STATUS includes partial for multi-row sync', () => {
  assert.equal(FALCON_SYNC_STATUS.partial, 'partial');
  assert.equal(FALCON_SYNC_STATUS.success, 'success');
  assert.equal(FALCON_SYNC_STATUS.failed, 'failed');
});

test('aggregate multi-row sync status logic', () => {
  function aggregate(successCount, failCount) {
    if (successCount === 0) return FALCON_SYNC_STATUS.failed;
    if (failCount === 0) return FALCON_SYNC_STATUS.success;
    return FALCON_SYNC_STATUS.partial;
  }
  assert.equal(aggregate(2, 0), 'success');
  assert.equal(aggregate(1, 1), 'partial');
  assert.equal(aggregate(0, 2), 'failed');
});
