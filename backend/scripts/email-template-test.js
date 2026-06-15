/**
 * Send sample field-fix branded templates for visual QA.
 * Run: npm run email:templates
 *
 * Requires SMTP_* in backend/.env. Uses SMTP_DEV_REDIRECT_TO when set.
 */
import '../load-env.js';
import { listTemplateNames, renderTemplate } from '../services/EmailTemplateService.js';
import { EVENT_CONFIG, buildFieldFixVars } from '../services/FieldFixEmailService.js';
import { sendMailSafe, isSmtpEmailEnabled, getSmtpDevRedirectTo } from '../services/MailService.js';
import { createLogger } from '../utils/logger.js';

const log = createLogger('email-template-test');

const SAMPLE_FF = {
  id: 'sample-ff-1',
  name: 'Brake recall — template test',
  wsc_code: 'WSC-TEST-01',
  ff_qm_code_number: 'QM-TEST-01',
  campaign_type: 'Recall',
  qm_release_date: '2026-01-15',
  target_end_date: '2026-06-15',
  total_vins: 50,
  completed_vins: 5,
  remarks: 'Sample remarks for template preview',
  gd_release_countries: ['Germany', 'France'],
};

const SAMPLE_VARS = buildFieldFixVars(SAMPLE_FF, {
  reagion_center: 'Europe',
  country: 'Germany',
  general_distributor: 'Sample GD',
  pending_Days: '14',
  remarks: 'Urgent — template test',
});

const WORKFLOW_TEMPLATES = [...new Set(Object.values(EVENT_CONFIG).map((c) => c.template))];

async function sendOne(templateName, subject) {
  const html = renderTemplate(templateName, SAMPLE_VARS, { strict: false });
  const result = await sendMailSafe({
    to: getSmtpDevRedirectTo() || process.env.SMTP_DEV_REDIRECT_TO || 'saraswat.shiva2001@gmail.com',
    subject: `Field Fix Portal — template test: ${templateName}`,
    html,
    text: `Template preview: ${templateName}`,
  });
  if (!result.ok) {
    throw new Error(`${templateName}: ${result.skippedReason || 'send failed'}`);
  }
  log.info('Sent', { templateName, messageId: result.messageId, subject });
}

async function run() {
  if (!isSmtpEmailEnabled()) {
    log.error('SMTP is not enabled. Set SMTP_HOST, SMTP_FROM, and SMTP_EMAIL_ENABLED in backend/.env');
    process.exit(1);
  }

  const redirect = getSmtpDevRedirectTo();
  log.info('Starting template test send', {
    workflowTemplates: WORKFLOW_TEMPLATES.length,
    allTemplates: listTemplateNames().length,
    redirectTo: redirect || '(no redirect — check SMTP_DEV_REDIRECT_TO)',
  });

  let sent = 0;
  for (const templateName of WORKFLOW_TEMPLATES.sort()) {
    await sendOne(templateName, templateName);
    sent += 1;
  }

  log.info('Done', { sent, redirectTo: redirect });
  process.exit(0);
}

run().catch((err) => {
  log.error('Template test failed', { err: err?.message || err });
  process.exit(1);
});
