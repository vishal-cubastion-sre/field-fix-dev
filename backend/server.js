import './crypto-polyfill.js';
import './load-env.js';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { attachNotificationSocket } from './realtime/notificationSocket.js';
import pool from './config/database.js';
import fieldFixesRouter from './routes/fieldFixes.js';
import dashboardRouter from './routes/dashboard.js';
import partsRouter from './routes/parts.js';
import masterDataRouter from './routes/masterData.js';
import vinsRouter from './routes/vins.js';
import masterCftRouter from './routes/masterCft.js';
import notificationsRouter from './routes/notifications.js';
import documentsRouter from './routes/documents.js';
import campaignNotificationsRouter from './routes/campaignNotifications.js';
import usersRouter from './routes/users.js';
import falconMockRouter from './routes/falconMock.js';
import searchRouter from './routes/search.js';
import ascentRouter from './routes/ascent.js';
import dataManagementRouter from './routes/dataManagement.js';
import templatesRouter from './routes/templates.js';
import signaturesRouter from './routes/signatures.js';
import notificationRecipientsRouter from './routes/notificationRecipients.js';
import wscBucketsRouter from './routes/wscBuckets.js';
// User Management Module Routes
import authRoutes from './modules/user-management/routes/authRoutes.js';
import userManagementRoutes from './modules/user-management/routes/userRoutes.js';
import roleRoutes from './modules/user-management/routes/roleRoutes.js';
import moduleRoutes from './modules/user-management/routes/moduleRoutes.js';
import permissionRoutes from './modules/user-management/routes/permissionRoutes.js';
import masterRoutes from './modules/user-management/routes/masterRoutes.js';
import countryRcMappingRoutes from './modules/user-management/routes/countryRcMappingRoutes.js';
import authenticate from './modules/user-management/middleware/auth.js';
import rbac from './modules/user-management/middleware/rbac.js';
import { runMigrations } from './migrations/migrate.js';
import { NotificationModel } from './models/NotificationModel.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import { createLogger } from './utils/logger.js';
import { PORT } from './config/app.js';
import { createAppServer, isTlsTerminatedAtProxy } from './config/createAppServer.js';
import seedMasterData from './seeders/user-management/index.js';
import { importData as importD2SData } from './scripts/import_d2s_data.js';
import { ingestLatestKpiBlob, isD2sBlobIngestEnabled } from './services/d2s/D2sKpiBlobIngestService.js';
import { startD2sKpiIngestScheduler } from './services/d2s/d2sKpiIngestScheduler.js';

const log = createLogger('server');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');

app.set('trust proxy', 1);

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(requestLogger);

// Mock Falcon endpoints (public, Basic Auth; used for integration mimic/testing)
app.use('/falcon', falconMockRouter);

// Public routes (no auth/RBAC)
app.use('/api/auth', authRoutes);

// User Management Module Routes (with auth + RBAC)
app.use('/api/users', authenticate, rbac, userManagementRoutes);
app.use('/api/roles', authenticate, rbac, roleRoutes);
app.use('/api/modules', authenticate, rbac, moduleRoutes);
app.use('/api/permissions', authenticate, rbac, permissionRoutes);
app.use('/api/masters', authenticate, rbac, masterRoutes);
app.use('/api/country-rc-mappings', authenticate, rbac, countryRcMappingRoutes);

// Field fix and app APIs (auth required; RBAC can be added later)
app.use('/api/field-fixes', authenticate, fieldFixesRouter);
app.use('/api/dashboard', authenticate, dashboardRouter);
app.use('/api/parts', authenticate, partsRouter);
app.use('/api/master', authenticate, masterDataRouter);
app.use('/api/master-cft', authenticate, masterCftRouter);
app.use('/api/vins', authenticate, vinsRouter);
app.use('/api/notifications', authenticate, notificationsRouter);
app.use('/api/documents', authenticate, documentsRouter);
// Campaign notifications APIs (auth required)
app.use('/api/campaign-notifications', authenticate, campaignNotificationsRouter);
app.use('/api/search', authenticate, rbac, searchRouter);
app.use('/api/ascent', ascentRouter);
app.use('/api/data-management', authenticate, rbac, dataManagementRouter);
// Document generation rebuild — templates, signatures, recipients, WSC buckets
app.use('/api/templates', authenticate, templatesRouter);
app.use('/api', authenticate, signaturesRouter);
app.use('/api/notification-recipients', authenticate, notificationRecipientsRouter);
app.use('/api/wsc-buckets', authenticate, wscBucketsRouter);

app.get('/api/health', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW()');
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      database: 'connected'
    });
  } catch (error) {
    res.status(503).json({
      status: 'error',
      timestamp: new Date().toISOString(),
      database: 'disconnected',
      error: error.message
    });
  }
});

// Error handling middleware (must be last)
app.use(errorHandler);

async function startServer() {
  log.info('Field Fix Portal backend starting');

  try {
    log.info('Testing database connection');
    const result = await pool.query('SELECT NOW() as current_time, version() as pg_version');
    log.info('Database connected', {
      time: result.rows[0].current_time,
      postgres: result.rows[0].pg_version.split(',')[0],
    });

    // Run database seeding and migrations
    try {
      await seedMasterData();
    } catch (seedErr) {
      log.warn('Master data seeding failed; falling back to migrations only', { err: seedErr });
      // fallback to just migrations if full seeding fails
      await runMigrations();
    }
    
    NotificationModel.clearBroadcastColumnTypeCaches();
    
    // Run D2S Data Ingestion (Mapping Sheets)
    log.info('Starting D2S data ingestion');
    try {
      await importD2SData();
      log.info('D2S data ingestion complete');
    } catch (err) {
      log.warn('D2S data ingestion failed; continuing startup', { err });
    }

    if (isD2sBlobIngestEnabled() && process.env.D2S_BLOB_INGEST_ON_STARTUP !== 'false') {
      log.info('Starting D2S KPI blob ingest (startup)');
      try {
        const kpiResult = await ingestLatestKpiBlob();
        log.info('D2S KPI blob ingest complete', kpiResult);
      } catch (err) {
        log.warn('D2S KPI blob ingest failed; continuing startup', { err });
      }
    }

    startD2sKpiIngestScheduler();

    const tablesResult = await pool.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      ORDER BY table_name
    `);

    if (tablesResult.rows.length > 0) {
      log.info('Database tables found', {
        count: tablesResult.rows.length,
        tables: tablesResult.rows.map((row) => row.table_name),
      });
    } else {
      log.warn('No tables found; run migrations to create schema');
    }

  } catch (error) {
    log.error('Database connection failed', {
      err: error,
      pgHost: process.env.PG_HOST || '(not set)',
      pgPort: process.env.PG_PORT || '(not set)',
      pgDatabase: process.env.PG_DATABASE || '(not set)',
      pgUser: process.env.PG_USER || '(not set)',
      pgPasswordSet: Boolean(process.env.PG_PASSWORD),
    });
    process.exit(1);
  }

  const { server: httpServer, protocol } = await createAppServer(app);
  await attachNotificationSocket(httpServer);

  httpServer.on('error', (err) => {
    if (err?.code === 'EADDRINUSE') {
      log.error('Port already in use', { port: PORT, err });
    } else {
      log.error('API server error', { err });
    }
    process.exit(1);
  });

  httpServer.listen(PORT, () => {
    const scheme = protocol === 'https' ? 'https' : 'http';
    log.info('API server listening', {
      port: PORT,
      protocol,
      tlsTerminatedAtProxy: protocol === 'http' ? isTlsTerminatedAtProxy() : false,
      apiUrl: `${scheme}://localhost:${PORT}/api`,
      healthUrl: `${scheme}://localhost:${PORT}/api/health`,
      socketPath: '/socket.io',
    });
  });
}

startServer();

