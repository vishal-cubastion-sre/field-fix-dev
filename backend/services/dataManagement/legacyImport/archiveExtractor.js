/*
 * archiveExtractor.js — extract FFP 1.0 dumps to a per-run temp dir.
 *
 * The user uploads two zips:
 *   1. FFP_DUMP (1).zip — a "zip of zips": one folder containing 11
 *      sub-zips (dump1.zip … DUMP11.zip), each holding a handful of
 *      CSVs. Total ~550 MB compressed.
 *   2. dump12 (1) (1).zip — a flat zip with 8 CSVs (the newer
 *      SERVICE_MEASURE, SM_APPROVED, SM_ATTACHMENTS, SM_FALCON_DATA).
 *
 * This module:
 *   - Uses `yauzl` so individual entries can be streamed straight to
 *     disk; nothing is materialised in RAM (the 494 MB Falcon CSV
 *     would otherwise OOM the Node process).
 *   - Recurses one level: if a top-level entry is itself a .zip we open
 *     it from the on-disk temp copy and extract its CSVs.
 *   - Returns a `{ workdir, csvFiles }` manifest where `csvFiles` is a
 *     map of `TABLE_NAME_UPPER → absolute file path`. Phases consult
 *     this map by table name; if a table is missing they skip cleanly.
 *
 * Allowlist of source CSV filenames we will read. Anything else from
 * the dumps (OAuth tokens, login history, password resets, …) is
 * either deliberately ignored or only used for run statistics.
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import { promisify } from 'util';
import yauzl from 'yauzl';

const openZip = promisify(yauzl.open);

// Filename suffix → canonical table key used by every downstream phase.
// We strip "_DATA_TABLE.csv" so the keys stay short.
const SOURCE_FILES = [
  // Field fix headers + per-VIN / parts / docs
  'SERVICE_MEASURE_DATA_TABLE.csv',
  'SM_VIN_LIST_DATA_TABLE.csv',
  'SM_VIN_DETAILS_DATA_TABLE.csv',
  'SM_PARTS_DATA_TABLE.csv',
  'SM_PARTS_PROGRESS_DATA_TABLE.csv',
  'SM_ATTACHMENTS_DATA_TABLE.csv',
  'SM_APPROVED_DATA_TABLE.csv',
  // Falcon claim feed + status master
  'SM_FALCON_DATA_DATA_TABLE.csv',
  'SM_VIN_STATUS_DATA_TABLE.csv',
  // User identity (used only for display-name lookup; no DB inserts)
  'UM_USERS_DATA_TABLE.csv',
  'UM_ORG_USERS_DATA_TABLE.csv',
  'UM_ORG_ROLES_DATA_TABLE.csv',
  // GD masters
  'GD_REGION_DATA_TABLE.csv',
  'GD_REGIONCENTER_DATA_TABLE.csv',
  'GD_COUNTRIES_DATA_TABLE.csv',
  'GD_COUNTRY_MAPPING_DATA_TABLE.csv',
  'GD_RC_MAPPING_DATA_TABLE.csv',
  'GD_AGGREGATE_DATA_TABLE.csv',
  'GD_SUBAGGREGATE_DATA_TABLE.csv',
  'GD_SMTYPE_DATA_TABLE.csv',
  'GD_CATEGORIES_DATA_TABLE.csv',
  'GD_MODEL_DATA_TABLE.csv',
];

const ALLOWLIST = new Set(SOURCE_FILES.map((f) => f.toUpperCase()));

function csvKey(entryFileName) {
  const base = path.basename(entryFileName).toUpperCase();
  if (!ALLOWLIST.has(base)) return null;
  return base.replace(/_DATA_TABLE\.CSV$/, '');
}

/**
 * Stream a single zipfile entry to disk, returning a Promise that
 * resolves when the file is fully written. `dest` must be inside
 * `workdir` so cleanup is safe.
 */
async function streamEntryToDisk(zipfile, entry, dest) {
  await fs.promises.mkdir(path.dirname(dest), { recursive: true });
  return new Promise((resolve, reject) => {
    zipfile.openReadStream(entry, (err, readStream) => {
      if (err) return reject(err);
      const out = fs.createWriteStream(dest);
      readStream.on('error', reject);
      out.on('error', reject);
      out.on('close', () => resolve());
      readStream.pipe(out);
    });
  });
}

/**
 * Process every entry of a zipfile. For each entry the callback gets
 * `(entry, zipfile)` and can either skip (return) or stream the entry
 * to disk via `streamEntryToDisk`.
 */
function walkZip(zipPath, onEntry) {
  return new Promise(async (resolve, reject) => {
    let zipfile;
    try {
      zipfile = await openZip(zipPath, { lazyEntries: true });
    } catch (err) {
      return reject(err);
    }
    zipfile.on('error', reject);
    zipfile.on('end', () => resolve());
    zipfile.on('entry', async (entry) => {
      try {
        if (/\/$/.test(entry.fileName)) {
          // Directory entry — skip.
          zipfile.readEntry();
          return;
        }
        await onEntry(entry, zipfile);
        zipfile.readEntry();
      } catch (err) {
        zipfile.close();
        reject(err);
      }
    });
    zipfile.readEntry();
  });
}

/**
 * Pull every allowlisted CSV out of `zipPath` (recursing into nested
 * zips) and write it into `workdir/csv/`. Returns `{ key → absPath }`.
 */
async function extractCsvsFromZip(zipPath, workdir) {
  const csvDir = path.join(workdir, 'csv');
  const nestedDir = path.join(workdir, 'nested');
  await fs.promises.mkdir(csvDir, { recursive: true });
  await fs.promises.mkdir(nestedDir, { recursive: true });

  const result = {};

  await walkZip(zipPath, async (entry, zipfile) => {
    const name = path.basename(entry.fileName);
    const upper = name.toUpperCase();

    if (upper.endsWith('.CSV')) {
      const key = csvKey(entry.fileName);
      if (!key) return;
      const dest = path.join(csvDir, `${key}.csv`);
      await streamEntryToDisk(zipfile, entry, dest);
      // If the same table appears in both zips (e.g. SM_VIN_STATUS),
      // prefer the larger / later file.
      if (result[key]) {
        try {
          const [existing, fresh] = await Promise.all([
            fs.promises.stat(result[key]),
            fs.promises.stat(dest),
          ]);
          if (fresh.size > existing.size) {
            result[key] = dest;
          } else {
            await fs.promises.unlink(dest).catch(() => {});
          }
        } catch {
          result[key] = dest;
        }
      } else {
        result[key] = dest;
      }
      return;
    }

    if (upper.endsWith('.ZIP')) {
      const nestedZipPath = path.join(nestedDir, name);
      await streamEntryToDisk(zipfile, entry, nestedZipPath);
      const nested = await extractCsvsFromZip(nestedZipPath, workdir);
      for (const [k, p] of Object.entries(nested)) {
        if (!result[k]) {
          result[k] = p;
        } else {
          try {
            const [existing, fresh] = await Promise.all([
              fs.promises.stat(result[k]),
              fs.promises.stat(p),
            ]);
            if (fresh.size > existing.size) result[k] = p;
          } catch {
            /* keep existing */
          }
        }
      }
      // Drop the intermediate zip so cleanup is just `rm -rf workdir`.
      await fs.promises.unlink(nestedZipPath).catch(() => {});
    }
  });

  return result;
}

/**
 * Public entry point used by Phase 1.
 *
 * @param {Array<string>} zipPaths    Absolute paths to FFP_DUMP and dump12 zips.
 * @param {string}        baseWorkdir Optional override for the temp dir
 *                                    (used by tests; production uses os.tmpdir()).
 */
export async function extractDumps(zipPaths, baseWorkdir = null) {
  const workdir =
    baseWorkdir ||
    (await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ffp1-import-')));

  const csvFiles = {};
  for (const zipPath of zipPaths) {
    if (!zipPath) continue;
    const found = await extractCsvsFromZip(zipPath, workdir);
    for (const [k, p] of Object.entries(found)) {
      if (!csvFiles[k]) csvFiles[k] = p;
    }
  }

  // Remove the "nested" scratch dir; CSVs already moved into csv/.
  await fs.promises.rm(path.join(workdir, 'nested'), { recursive: true, force: true });

  return { workdir, csvFiles };
}

/**
 * Best-effort cleanup of a per-run temp directory. Swallows errors so a
 * crashed run can still be retried without leaking dangling rows.
 */
export async function cleanupWorkdir(workdir) {
  if (!workdir) return;
  await fs.promises.rm(workdir, { recursive: true, force: true }).catch(() => {});
}

export { SOURCE_FILES, ALLOWLIST };
export default { extractDumps, cleanupWorkdir, SOURCE_FILES };
