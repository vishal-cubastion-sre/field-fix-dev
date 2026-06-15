/**
 * Tests TemplateResolver.loadTemplateBuffer using a fake template_master row
 * pointed at a local file under backend/template_master_files. Also covers
 * the in-process buffer cache (second read should not re-hit disk).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Disable Azure before importing the resolver so isAzureBlobConfigured() returns false.
// Setting to empty string (rather than `delete`) prevents dotenv (loaded transitively
// through ../config/database.js) from re-injecting the real connection string.
process.env.AZURE_NOTIFICATION_BLOB_CONNECTION_STRING = '';
process.env.AZURE_NOTIFICATION_BLOB_CONTAINER = '';

const { loadTemplateBuffer, clearTemplateCache } = await import(
  '../services/documentGeneration/TemplateResolver.js'
);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TPL_ROOT = path.join(__dirname, '..', 'template_master_files');
const TEST_FILE = '__resolver_test__.txt';
const TEST_PATH = path.join(TPL_ROOT, TEST_FILE);

function setup(content = 'hello-v1') {
  if (!fs.existsSync(TPL_ROOT)) fs.mkdirSync(TPL_ROOT, { recursive: true });
  fs.writeFileSync(TEST_PATH, content);
}
function cleanup() {
  if (fs.existsSync(TEST_PATH)) fs.unlinkSync(TEST_PATH);
  clearTemplateCache();
}

test('loadTemplateBuffer reads from local template_master_files when Azure unavailable', async () => {
  setup('hello-v1');
  try {
    const buf = await loadTemplateBuffer({
      template_key: 'tk',
      file_path: TEST_FILE,
      file_name: TEST_FILE,
      version: 1,
    });
    assert.equal(buf.toString('utf8'), 'hello-v1');
  } finally {
    cleanup();
  }
});

test('loadTemplateBuffer cache returns cached buffer until version bumps', async () => {
  setup('cached-v1');
  try {
    const a = await loadTemplateBuffer({ file_path: TEST_FILE, file_name: TEST_FILE, version: 1 });
    fs.writeFileSync(TEST_PATH, 'rewritten-on-disk');
    const b = await loadTemplateBuffer({ file_path: TEST_FILE, file_name: TEST_FILE, version: 1 });
    assert.equal(a.toString('utf8'), 'cached-v1');
    assert.equal(b.toString('utf8'), 'cached-v1', 'second read should be served from cache');

    const c = await loadTemplateBuffer({ file_path: TEST_FILE, file_name: TEST_FILE, version: 2 });
    assert.equal(c.toString('utf8'), 'rewritten-on-disk', 'bumping version should bust cache');
  } finally {
    cleanup();
  }
});

test('loadTemplateBuffer throws TEMPLATE_NOT_FOUND when file is missing everywhere', async () => {
  await assert.rejects(
    () => loadTemplateBuffer({ file_path: 'does-not-exist.docx', file_name: 'does-not-exist.docx', version: 1 }),
    (err) => err.code === 'TEMPLATE_NOT_FOUND',
  );
});

test('loadTemplateBuffer throws TEMPLATE_INVALID when row has no file_path', async () => {
  await assert.rejects(
    () => loadTemplateBuffer({ file_name: 'x.docx' }),
    (err) => err.code === 'TEMPLATE_INVALID',
  );
});
