#!/usr/bin/env node
/**
 * Smoke test D2S OAuth + upload (or dry-run payload only).
 *
 * Usage:
 *   node scripts/smoke_d2s_api.js [cftNumber]
 *   D2S_SMOKE_DRY_RUN=1 node scripts/smoke_d2s_api.js 8000
 */
import '../load-env.js';
import { buildD2sFfpRequest } from '../services/d2s/D2sSubmissionMapper.js';
import { d2sApiEnabled, uploadPreviewToD2s } from '../services/D2sApiService.js';
import { MasterCftService } from '../services/MasterCftService.js';

const cftNumber = process.argv[2] || '8000';
const dryRun = process.env.D2S_SMOKE_DRY_RUN === '1';

async function main() {
  console.log('D2S smoke:', { cftNumber, dryRun, enabled: d2sApiEnabled() });

  let preview;
  try {
    preview = await MasterCftService.getD2sPreviewData(cftNumber);
  } catch (err) {
    console.warn('CFT not in DB, using minimal preview:', err.message);
    preview = {
      cft_number: cftNumber,
      bom_data: [],
      material_master_data: [],
    };
  }

  const payload = buildD2sFfpRequest(preview);
  console.log('Payload preview:', JSON.stringify(payload, null, 2).slice(0, 1200));

  if (dryRun) {
    console.log('Dry run — skipping HTTP');
    return;
  }

  if (!d2sApiEnabled()) {
    console.error('D2S API not configured. Set D2S_API_ENABLED and credentials in .env');
    process.exit(1);
  }

  const result = await uploadPreviewToD2s(preview);
  console.log('Upload result:', result);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
