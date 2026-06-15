#!/usr/bin/env node
/**
 * Ingest latest FFP_KPI_Data_*.xlsx from Azure Blob into d2s_parts_allocations.
 *
 * Usage:
 *   node scripts/ingest_d2s_kpi_blob.js
 *   node scripts/ingest_d2s_kpi_blob.js --force
 */
import '../crypto-polyfill.js';
import '../load-env.js';
import { ingestLatestKpiBlob, getD2sKpiIngestStatus } from '../services/d2s/D2sKpiBlobIngestService.js';

const force = process.argv.includes('--force');

async function main() {
  const status = await getD2sKpiIngestStatus();
  console.log('D2S KPI ingest status:', JSON.stringify(status, null, 2));

  const result = await ingestLatestKpiBlob({ force });
  console.log('Result:', JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
