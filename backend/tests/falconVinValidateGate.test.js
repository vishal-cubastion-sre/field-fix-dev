import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isFalconSyncedForVinValidate } from '../utils/falconVinValidateGate.js';

describe('falconVinValidateGate', () => {
  it('requires field fix code and success status', () => {
    assert.equal(
      isFalconSyncedForVinValidate({
        falcon_field_fix_code: 'SC11002-1',
        falcon_sync_status: 'success',
      }),
      true
    );
  });

  it('allows partial sync', () => {
    assert.equal(
      isFalconSyncedForVinValidate({
        falcon_field_fix_code: 'SC11002-1, SC14003-1',
        falcon_sync_status: 'partial',
      }),
      true
    );
  });

  it('allows falcon_synced boolean', () => {
    assert.equal(
      isFalconSyncedForVinValidate({
        falcon_field_fix_code: 'SC11002-1',
        falcon_synced: true,
      }),
      true
    );
  });

  it('rejects code without sync status', () => {
    assert.equal(
      isFalconSyncedForVinValidate({
        falcon_field_fix_code: 'SC11002-1',
        falcon_sync_status: 'failed',
      }),
      false
    );
  });

  it('rejects missing code', () => {
    assert.equal(
      isFalconSyncedForVinValidate({
        falcon_sync_status: 'success',
      }),
      false
    );
  });
});
