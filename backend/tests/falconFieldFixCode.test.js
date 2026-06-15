import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFalconFieldFixCode } from '../utils/falconFieldFixCode.js';

test('buildFalconFieldFixCode combines WSC and order number', () => {
  assert.equal(buildFalconFieldFixCode('RC11017', 1), 'RC11017-1');
  assert.equal(buildFalconFieldFixCode('RC13019', 2), 'RC13019-2');
});

test('buildFalconFieldFixCode returns WSC when order invalid', () => {
  assert.equal(buildFalconFieldFixCode('RC11017', 0), 'RC11017');
  assert.equal(buildFalconFieldFixCode('RC11017', null), 'RC11017');
  assert.equal(buildFalconFieldFixCode('', 1), '');
});
