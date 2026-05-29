/**
 * Standalone SMTP POC — not imported by the app. Run: npm run email:poc
 * Set SMTP_* variables in backend/.env (see .env.example).
 *
 * Logging: uses backend/utils/logger.js
 *   LOG_FORMAT=json   — one JSON object per line (default when NODE_ENV=production)
 *   LOG_FORMAT=pretty — human-readable lines (default in dev)
 *   LOG_LEVEL=debug   — include stack traces and nodemailer wire logs
 *   SMTP_POC_DEBUG=true — enable nodemailer SMTP protocol debug (very verbose)
 */
import '../load-env.js';
import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { createLogger } from '../utils/logger.js';

const log = createLogger('email-smtp-poc');
const RUN_ID = crypto.randomUUID();
/** Hardcoded POC recipient until SMTP_POC_TO is configured in env. */
const POC_TO = 'saraswat.shiva2001@gmail.com';

const REQUIRED = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'];

function missingEnv() {
  return REQUIRED.filter((k) => !process.env[k]?.trim());
}

function smtpConfigSummary() {
  const port = parseInt((process.env.SMTP_PORT || '').trim(), 10);
  return {
    runId: RUN_ID,
    host: (process.env.SMTP_HOST || '').trim(),
    port: Number.isNaN(port) ? process.env.SMTP_PORT : port,
    secure: port === 465,
    requireTls: process.env.SMTP_REQUIRE_TLS === 'true',
    tlsInsecure: process.env.SMTP_TLS_INSECURE === 'true',
    user: (process.env.SMTP_USER || '').trim(),
    from: (process.env.SMTP_FROM || '').trim(),
    to: POC_TO,
    authConfigured: Boolean(
      (process.env.SMTP_USER || '').trim() && (process.env.SMTP_PASS || '').trim(),
    ),
  };
}

function buildTransportOptions(host, port, requireTls) {
  const tlsInsecure = process.env.SMTP_TLS_INSECURE === 'true';
  const options = {
    host,
    port,
    secure: port === 465,
    requireTLS: requireTls,
    auth: {
      user: process.env.SMTP_USER.trim(),
      pass: process.env.SMTP_PASS.trim(),
    },
  };

  if (tlsInsecure) {
    options.tls = { rejectUnauthorized: false };
  }

  if (process.env.SMTP_POC_DEBUG === 'true') {
    options.logger = true;
    options.debug = true;
  }

  return options;
}

function explainSmtpError(err) {
  const code = err?.code || err?.cause?.code;
  const msg = err?.message || String(err);
  const hints = [];

  if (code === 'ENOTFOUND' || /getaddrinfo ENOTFOUND/i.test(msg)) {
    hints.push(
      'DNS could not resolve SMTP_HOST. Many client SMTP relays (e.g. *.tbintra.net) are internal names.',
      'Try: connect corporate VPN, run from an office/on-prem network, or ask IT for an externally resolvable SMTP host.',
    );
  } else if (code === 'ETIMEDOUT' || code === 'ECONNREFUSED') {
    hints.push(
      'Could not reach the server. Port 25 is often blocked off-corporate networks; confirm host/port with IT.',
    );
  } else if (
    /certificate|altnames|UNABLE_TO_VERIFY|self signed/i.test(msg)
  ) {
    hints.push(
      'TLS certificate does not match SMTP_HOST (common when SMTP_HOST is an IP address).',
      'Use the hostname on the certificate instead of an IP, or set SMTP_TLS_INSECURE=true for POC only.',
    );
  }

  return { code, message: msg, hints };
}

async function run() {
  log.info('SMTP POC started', { runId: RUN_ID, pid: process.pid });

  const missing = missingEnv();
  if (missing.length) {
    log.error('Missing required environment variables', {
      runId: RUN_ID,
      missing,
      hint: 'Set them in backend/.env (see .env.example).',
    });
    process.exit(1);
  }

  const host = process.env.SMTP_HOST.trim();
  const port = parseInt(process.env.SMTP_PORT.trim(), 10);
  if (Number.isNaN(port) || port < 1 || port > 65535) {
    log.error('Invalid SMTP_PORT', {
      runId: RUN_ID,
      smtpPort: process.env.SMTP_PORT,
    });
    process.exit(1);
  }

  const requireTls = process.env.SMTP_REQUIRE_TLS === 'true';
  const config = smtpConfigSummary();

  log.info('SMTP configuration loaded', config);

  const transportOptions = buildTransportOptions(host, port, requireTls);
  const transporter = nodemailer.createTransport(transportOptions);

  log.info('Verifying SMTP connection', {
    runId: RUN_ID,
    host,
    port,
    secure: port === 465,
    requireTls,
  });

  try {
    await transporter.verify();
    log.info('SMTP connection verified', { runId: RUN_ID, host, port });
  } catch (err) {
    const explained = explainSmtpError(err);
    log.error('SMTP connection verification failed', {
      runId: RUN_ID,
      host,
      port,
      err,
      ...explained,
    });
    process.exit(1);
  }

  const subject = 'Field Fix Portal — SMTP POC';
  const text =
    'This is a one-off test message from the Field Fix Portal SMTP POC script.\n' +
    `Sent at ${new Date().toISOString()}\n` +
    `Run ID: ${RUN_ID}\n`;

  log.info('Sending test message', {
    runId: RUN_ID,
    from: process.env.SMTP_FROM.trim(),
    to: POC_TO,
    subject,
  });

  const info = await transporter.sendMail({
    from: process.env.SMTP_FROM.trim(),
    to: POC_TO,
    subject,
    text,
  });

  log.info('Test message sent', {
    runId: RUN_ID,
    messageId: info.messageId,
    accepted: info.accepted,
    rejected: info.rejected,
    response: info.response,
  });

  process.exit(0);
}

run().catch((err) => {
  const explained = explainSmtpError(err);
  log.error('SMTP POC failed', {
    runId: RUN_ID,
    err,
    ...explained,
  });
  process.exit(1);
});
