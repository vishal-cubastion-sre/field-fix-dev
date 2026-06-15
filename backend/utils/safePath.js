import os from 'os';
import path from 'path';

/**
 * Resolve `targetPath` and ensure it stays inside `rootDir` (prevents path traversal).
 * @param {string} targetPath
 * @param {string} rootDir
 * @returns {string}
 */
export function resolvePathInsideRoot(targetPath, rootDir) {
  const root = path.resolve(rootDir);
  const resolved = path.resolve(targetPath);
  const prefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (resolved !== root && !resolved.startsWith(prefix)) {
    throw new Error('Invalid document path');
  }
  return resolved;
}

/** @param {string} absolutePath @param {string[]} allowedRoots */
export function resolvePathInsideAllowedRoots(absolutePath, allowedRoots, errorMessage) {
  for (const root of allowedRoots) {
    try {
      return resolvePathInsideRoot(absolutePath, root);
    } catch {
      // try next root
    }
  }
  throw new Error(errorMessage || 'Path is outside allowed directories');
}

/** Allowed roots for local dev/diagnostic CLI scripts that read data files. */
export function getDevCliAllowedRoots(repoRoot) {
  const roots = [
    path.resolve(process.cwd()),
    path.resolve(repoRoot),
    os.tmpdir(),
  ];
  const home = process.env.HOME || process.env.USERPROFILE;
  if (home) {
    roots.push(path.resolve(home, 'Downloads'));
  }
  if (process.platform === 'win32') {
    roots.push(path.resolve('C:/tmp'));
  } else {
    roots.push('/tmp');
  }
  return [...new Set(roots)];
}

/** Resolve a CSV path for dev CLI tools (blocks traversal outside allowed roots). */
export function resolveCliCsvPath(csvPath, allowedRoots) {
  if (!csvPath) {
    throw new Error('CSV path is required');
  }
  const resolved = resolvePathInsideAllowedRoots(
    path.resolve(csvPath),
    allowedRoots,
    'CSV path must be under cwd, project root, temp, Downloads, or /tmp (C:\\tmp on Windows)',
  );
  if (!resolved.toLowerCase().endsWith('.csv')) {
    throw new Error('Path must be a .csv file');
  }
  return resolved;
}
