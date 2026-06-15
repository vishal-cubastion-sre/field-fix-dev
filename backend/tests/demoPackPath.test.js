import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  getDemoPackAllowedRoots,
  resolveDemoPackZipPath,
  DEMO_PACK_ZIP_NAME,
} from '../utils/demoPackPath.js';

test('resolveDemoPackZipPath rejects paths outside allowed roots', () => {
  const repoRoot = path.resolve(os.tmpdir(), 'ffp-demo-pack-test-repo');
  const allowed = getDemoPackAllowedRoots(repoRoot);
  assert.throws(
    () => resolveDemoPackZipPath(path.join(repoRoot, '..', 'outside.zip'), allowed),
    /outside allowed directories/,
  );
});

test('resolveDemoPackZipPath allows zip under repo root', () => {
  const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ffp-demo-pack-'));
  const zipPath = path.join(repoRoot, DEMO_PACK_ZIP_NAME);
  fs.writeFileSync(zipPath, 'pk');
  const allowed = getDemoPackAllowedRoots(repoRoot);
  assert.equal(resolveDemoPackZipPath(zipPath, allowed), zipPath);
  fs.rmSync(repoRoot, { recursive: true, force: true });
});

test('resolveDemoPackZipPath rejects non-zip extensions', () => {
  const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ffp-demo-pack-'));
  const txtPath = path.join(repoRoot, 'not-a-pack.txt');
  fs.writeFileSync(txtPath, 'x');
  const allowed = getDemoPackAllowedRoots(repoRoot);
  assert.throws(
    () => resolveDemoPackZipPath(txtPath, allowed),
    /must be a \.zip file/,
  );
  fs.rmSync(repoRoot, { recursive: true, force: true });
});
