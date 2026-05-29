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
