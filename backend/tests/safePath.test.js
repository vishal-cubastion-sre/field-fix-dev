import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import fs from 'fs';
import os from 'os';
import {
  getDevCliAllowedRoots,
  resolveCliCsvPath,
  resolvePathInsideRoot,
} from '../utils/safePath.js';

test('resolvePathInsideRoot allows paths under root', () => {
  const root = path.resolve('/var/app/field_fix_documents');
  const inside = path.join(root, 'ff-id', 'file.xlsx');
  assert.equal(resolvePathInsideRoot(inside, root), inside);
});

test('resolvePathInsideRoot rejects traversal outside root', () => {
  const root = path.resolve('/var/app/field_fix_documents');
  assert.throws(
    () => resolvePathInsideRoot(path.join(root, '..', 'etc', 'passwd'), root),
    /Invalid document path/,
  );
});

test('resolveCliCsvPath rejects paths outside dev CLI roots', () => {
  const repoRoot = path.resolve(os.tmpdir(), 'ffp-cli-csv-test');
  const allowed = getDevCliAllowedRoots(repoRoot);
  const outside =
    process.platform === 'win32'
      ? 'C:\\outside-ffp-cli-test\\secret.csv'
      : '/var/outside-ffp-cli-test/secret.csv';
  assert.throws(() => resolveCliCsvPath(outside, allowed), /must be under/);
});

test('resolveCliCsvPath allows csv under repo root', () => {
  const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ffp-cli-csv-'));
  const csvPath = path.join(repoRoot, 'SM_VIN_LIST_DATA_TABLE.csv');
  fs.writeFileSync(csvPath, 'VIN\n');
  const allowed = getDevCliAllowedRoots(repoRoot);
  assert.equal(resolveCliCsvPath(csvPath, allowed), csvPath);
  fs.rmSync(repoRoot, { recursive: true, force: true });
});
