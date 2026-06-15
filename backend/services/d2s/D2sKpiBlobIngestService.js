import pool from '../../config/database.js';
import { createLogger } from '../../utils/logger.js';
import {
  downloadD2sBlobToBuffer,
  findLatestKpiBlob,
  isD2sBlobConfigured,
} from './D2sBlobStorageService.js';
import { D2S_BLOB_SOURCE, parseKpiXlsxBuffer } from './D2sKpiBlobMapper.js';

const log = createLogger('D2sKpiBlobIngest');

const BATCH_SIZE = 500;

/** Last row wins for duplicate (kit_part_number, sold_to_code) in the same file. */
function dedupeAllocationRows(rows) {
  const map = new Map();
  for (const r of rows) {
    map.set(`${r.kit_part_number}\0${r.sold_to_code}`, r);
  }
  return [...map.values()];
}

function envFlag(name) {
  const v = String(process.env[name] || '')
    .trim()
    .toLowerCase();
  return v === 'true' || v === '1';
}

export function isD2sBlobIngestEnabled() {
  return envFlag('D2S_BLOB_INGEST_ENABLED') && isD2sBlobConfigured();
}

async function getLastSuccessfulRun() {
  const res = await pool.query(
    `SELECT id, blob_path, blob_last_modified, rows_inserted, finished_at
     FROM d2s_kpi_ingestion_runs
     WHERE status = 'success'
     ORDER BY finished_at DESC NULLS LAST
     LIMIT 1`
  );
  return res.rows[0] || null;
}

export async function getD2sKpiIngestStatus() {
  const last = await getLastSuccessfulRun();
  const latestBlob = isD2sBlobConfigured() ? await findLatestKpiBlob().catch(() => null) : null;
  return {
    enabled: isD2sBlobIngestEnabled(),
    configured: isD2sBlobConfigured(),
    latestBlob,
    lastSuccess: last,
  };
}

async function insertRunStart(blobPath, blobLastModified) {
  const res = await pool.query(
    `INSERT INTO d2s_kpi_ingestion_runs (blob_path, blob_last_modified, status, started_at)
     VALUES ($1, $2, 'running', NOW())
     RETURNING id`,
    [blobPath, blobLastModified]
  );
  return res.rows[0].id;
}

async function finishRun(runId, { status, rowsInserted = 0, errorMessage = null }) {
  await pool.query(
    `UPDATE d2s_kpi_ingestion_runs
     SET status = $2,
         rows_inserted = $3,
         error_message = $4,
         finished_at = NOW()
     WHERE id = $1`,
    [runId, status, rowsInserted, errorMessage]
  );
}

async function replaceBlobAllocations(client, rows) {
  await client.query(`DELETE FROM d2s_parts_allocations WHERE source = $1`, [D2S_BLOB_SOURCE]);

  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE);
    const values = [];
    const params = [];
    let p = 1;

    for (const r of batch) {
      values.push(
        `($${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++}, $${p++})`
      );
      params.push(
        r.cl,
        r.sold_to_code,
        r.customer_name,
        r.kit_part_number,
        r.possible_order_qty,
        r.orders_created_qty,
        r.allocated_qty,
        r.total_shipment_qty,
        r.recall_qty,
        r.dealer_stock_qty,
        r.changed_on,
        r.changed_by,
        r.source
      );
    }

    await client.query(
      `INSERT INTO d2s_parts_allocations (
         cl, sold_to_code, customer_name, kit_part_number,
         possible_order_qty, orders_created_qty, allocated_qty,
         total_shipment_qty, recall_qty, dealer_stock_qty,
         changed_on, changed_by, source
       ) VALUES ${values.join(', ')}`,
      params
    );
  }
}

/**
 * Ingest latest FFP_KPI_Data_*.xlsx from Azure Blob into d2s_parts_allocations.
 * @param {{ force?: boolean }} [options]
 */
export async function ingestLatestKpiBlob({ force = false } = {}) {
  const started = Date.now();

  if (!isD2sBlobIngestEnabled()) {
    const err = new Error('D2S blob ingest is not enabled or blob storage is not configured');
    err.statusCode = 503;
    throw err;
  }

  const latest = await findLatestKpiBlob();
  if (!latest) {
    const err = new Error('No FFP_KPI_Data_*.xlsx file found in D2S blob container');
    err.statusCode = 404;
    throw err;
  }

  const lastSuccess = await getLastSuccessfulRun();
  if (
    !force &&
    lastSuccess &&
    lastSuccess.blob_path === latest.path &&
    new Date(lastSuccess.blob_last_modified).getTime() === latest.lastModified.getTime()
  ) {
    log.info('D2S KPI blob unchanged; skipping ingest', { blobPath: latest.path });
    return {
      skipped: true,
      blobPath: latest.path,
      blobLastModified: latest.lastModified.toISOString(),
      rowsInserted: 0,
      durationMs: Date.now() - started,
    };
  }

  const runId = await insertRunStart(latest.path, latest.lastModified);

  try {
    log.info('Downloading D2S KPI blob', { path: latest.path, size: latest.size });
    const buffer = await downloadD2sBlobToBuffer(latest.path);
    const parsed = parseKpiXlsxBuffer(buffer);
    const rows = dedupeAllocationRows(parsed.rows);
    const { sheetName, totalRows } = parsed;

    if (rows.length === 0) {
      throw new Error(`No data rows parsed from sheet "${sheetName}" (${totalRows} raw rows)`);
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await replaceBlobAllocations(client, rows);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    await finishRun(runId, { status: 'success', rowsInserted: rows.length });

    const summary = {
      skipped: false,
      blobPath: latest.path,
      blobLastModified: latest.lastModified.toISOString(),
      rowsInserted: rows.length,
      sheetName,
      durationMs: Date.now() - started,
    };
    log.info('D2S KPI blob ingest complete', summary);
    return summary;
  } catch (err) {
    await finishRun(runId, {
      status: 'failed',
      errorMessage: err.message || 'D2S KPI ingest failed',
    });
    log.error('D2S KPI blob ingest failed', { err, blobPath: latest.path });
    throw err;
  }
}
