import cron from 'node-cron';
import { createLogger } from '../../utils/logger.js';
import { ingestLatestKpiBlob, isD2sBlobIngestEnabled } from './D2sKpiBlobIngestService.js';

const log = createLogger('D2sKpiIngestScheduler');

/** @type {import('node-cron').ScheduledTask | null} */
let scheduledTask = null;

export function startD2sKpiIngestScheduler() {
  const expr = (process.env.D2S_BLOB_INGEST_CRON || '').trim();
  if (!expr || !isD2sBlobIngestEnabled()) {
    return;
  }

  if (!cron.validate(expr)) {
    log.warn('Invalid D2S_BLOB_INGEST_CRON; scheduler not started', { expr });
    return;
  }

  if (scheduledTask) {
    scheduledTask.stop();
  }

  scheduledTask = cron.schedule(expr, async () => {
    try {
      log.info('Scheduled D2S KPI blob ingest starting');
      const result = await ingestLatestKpiBlob();
      log.info('Scheduled D2S KPI blob ingest finished', result);
    } catch (err) {
      log.error('Scheduled D2S KPI blob ingest failed', { err });
    }
  });

  log.info('D2S KPI blob ingest scheduler started', { cron: expr });
}

export function stopD2sKpiIngestScheduler() {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
}
