import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLogger } from '../utils/logger.js';

test('createLogger returns leveled log methods', () => {
  const logger = createLogger('test');
  assert.equal(typeof logger.error, 'function');
  assert.equal(typeof logger.warn, 'function');
  assert.equal(typeof logger.info, 'function');
  assert.equal(typeof logger.debug, 'function');
});
