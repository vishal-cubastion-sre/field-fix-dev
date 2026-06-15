import fs from 'fs';
import path from 'path';
import { resolvePathInsideAllowedRoots, resolvePathInsideRoot } from './safePath.js';

export const DEMO_PACK_ZIP_NAME = 'ffp_dashboard_demo_csv_pack.zip';

/** @param {string} repoRoot Absolute path to repository root */
export function getDemoPackAllowedRoots(repoRoot) {
  const roots = [path.resolve(process.cwd()), path.resolve(repoRoot)];
  const home = process.env.HOME || process.env.USERPROFILE;
  if (home) {
    roots.push(path.resolve(home, 'Downloads'));
  }
  return [...new Set(roots)];
}

function findDefaultDemoPackZip(allowedRoots) {
  for (const root of allowedRoots) {
    const candidate = path.join(root, DEMO_PACK_ZIP_NAME);
    try {
      const safe = resolvePathInsideRoot(candidate, root);
      if (fs.existsSync(safe)) return safe;
    } catch {
      // skip invalid root
    }
  }
  return null;
}

/**
 * Resolve a dashboard demo pack ZIP path (CLI or API).
 * @param {string | undefined | null} maybePath
 * @param {string[]} allowedRoots
 */
export function resolveDemoPackZipPath(maybePath, allowedRoots) {
  let resolved;
  if (maybePath) {
    resolved = resolvePathInsideAllowedRoots(
      path.resolve(maybePath),
      allowedRoots,
      'Demo pack path is outside allowed directories',
    );
    if (!resolved.toLowerCase().endsWith('.zip')) {
      throw new Error('Demo pack must be a .zip file');
    }
  } else {
    resolved = findDefaultDemoPackZip(allowedRoots);
    if (!resolved) {
      throw new Error(
        `Demo pack ZIP not found. Place ${DEMO_PACK_ZIP_NAME} in project root, cwd, or Downloads, or pass a path under those directories.`,
      );
    }
  }
  return resolved;
}
