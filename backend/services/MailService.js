/**
 * Production SMTP (nodemailer). Best-effort: callers should not rely on throws.
 * Mail is on when `SMTP_HOST` and `SMTP_FROM` are set. Set `SMTP_EMAIL_ENABLED=false` (or `0`) to turn off.
 * (Explicit `SMTP_EMAIL_ENABLED=true` is optional; tighten policy later via env if needed.)
 */
import nodemailer from 'nodemailer';

/** @type {import('nodemailer').Transporter | null} */
let transporter = null;

function smtpEmailExplicitlyDisabled() {
  const v = String(process.env.SMTP_EMAIL_ENABLED || '').trim().toLowerCase();
  return v === 'false' || v === '0';
}

export function isSmtpEmailEnabled() {
  const host = (process.env.SMTP_HOST || '').trim();
  const from = (process.env.SMTP_FROM || '').trim();
  if (!host || !from) return false;
  if (smtpEmailExplicitlyDisabled()) return false;
  return true;
}

function getOrCreateTransport() {
  if (transporter) return transporter;
  const host = (process.env.SMTP_HOST || '').trim();
  const port = parseInt((process.env.SMTP_PORT || '25').trim(), 10);
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const from = (process.env.SMTP_FROM || '').trim();
  if (!host || !from) return null;

  transporter = nodemailer.createTransport({
    host,
    port: Number.isNaN(port) ? 25 : port,
    secure: port === 465,
    requireTLS: process.env.SMTP_REQUIRE_TLS === 'true',
    auth: user && pass ? { user, pass } : undefined,
  });
  return transporter;
}

/**
 * @param {{ to: string; subject: string; text?: string; html?: string }} opts
 * @returns {Promise<{ ok: boolean; skippedReason?: string; messageId?: string }>}
 */
export async function sendMailSafe(opts) {
  const to = (opts?.to || '').trim();
  const subject = (opts?.subject || '').trim();
  if (!to || !subject) {
    return { ok: false, skippedReason: 'missing_to_or_subject' };
  }
  if (!isSmtpEmailEnabled()) {
    return { ok: false, skippedReason: 'smtp_email_disabled' };
  }
  const t = getOrCreateTransport();
  if (!t) {
    return { ok: false, skippedReason: 'smtp_not_configured' };
  }
  const from = (process.env.SMTP_FROM || '').trim();
  try {
    const info = await t.sendMail({
      from,
      to,
      subject: subject.slice(0, 998),
      text: opts.text || undefined,
      html: opts.html || undefined,
    });
    return { ok: true, messageId: info.messageId };
  } catch (err) {
    console.error('[MailService] send failed:', err?.message || err);
    return { ok: false, skippedReason: err?.message || 'send_error' };
  }
}

/** Strip simple HTML tags for multipart text fallback */
export function htmlToPlainText(html) {
  if (!html || typeof html !== 'string') return '';
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 50000);
}
