import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFalconSyncResult } from '../src/lib/falconSyncHttp.js';

test('buildFalconSyncResult returns 422 body without throw flag', () => {
  const body = {
    fieldFixes: [{ id: 'ff-1' }],
    falcon_error: 'Falcon API sync failed',
    message: 'Field fix saved locally; Falcon API sync failed',
  };
  const result = buildFalconSyncResult(422, body);
  assert.equal(result.ok, false);
  assert.equal(result.status, 422);
  assert.equal(result.data, body);
  assert.equal(result.throwError, undefined);
});

test('buildFalconSyncResult returns success for 201', () => {
  const body = { fieldFixes: [{ id: 'ff-1' }], message: 'Field fix saved and synced to Falcon' };
  const result = buildFalconSyncResult(201, body);
  assert.equal(result.ok, true);
  assert.equal(result.status, 201);
  assert.equal(result.data, body);
});

test('buildFalconSyncResult marks 500 as throwError', () => {
  const result = buildFalconSyncResult(500, { error: 'Internal error' });
  assert.equal(result.ok, false);
  assert.equal(result.throwError, true);
});
