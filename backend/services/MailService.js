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

function envFlagIsFalse(name) {
  const v = String(process.env[name] || '').trim().toLowerCase();
  return v === 'false' || v === '0';
}

/**
 * Field-fix branded workflow / EMT template emails (FieldFixEmailService).
 * Set `FIELD_FIX_EMAIL_ENABLED=false` to suppress sends while keeping SMTP configured.
 * When unset or `true`, follows {@link isSmtpEmailEnabled}.
 */
export function isFieldFixEmailEnabled() {
  if (envFlagIsFalse('FIELD_FIX_EMAIL_ENABLED')) return false;
  return isSmtpEmailEnabled();
}

/** When set, all outbound mail is sent here instead (dev/UAT testing). */
export function getSmtpDevRedirectTo() {
  const redirect = (process.env.SMTP_DEV_REDIRECT_TO || '').trim();
  if (!redirect || !redirect.includes('@')) return null;
  return redirect;
}

function applyDevRedirect({ to, cc, subject }) {
  const redirectTo = getSmtpDevRedirectTo();
  if (!redirectTo) return { to, cc, subject };

  const originalTo = String(to || '').trim();
  const originalCc =
    cc == null || cc === ''
      ? ''
      : Array.isArray(cc)
        ? cc.filter(Boolean).join(', ')
        : String(cc).trim();

  let nextSubject = subject;
  if (originalTo && originalTo.toLowerCase() !== redirectTo.toLowerCase()) {
    const ccNote = originalCc ? ` cc:${originalCc}` : '';
    nextSubject = `[DEV → ${originalTo}${ccNote}] ${subject}`;
  }

  return { to: redirectTo, cc: undefined, subject: nextSubject };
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
 * @param {{ to: string; cc?: string | string[]; subject: string; text?: string; html?: string }} opts
 * @returns {Promise<{ ok: boolean; skippedReason?: string; messageId?: string }>}
 */
export async function sendMailSafe(opts) {
  let to = (opts?.to || '').trim();
  let subject = (opts?.subject || '').trim();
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
  let cc;
  if (opts.cc != null && opts.cc !== '') {
    cc = Array.isArray(opts.cc) ? opts.cc.filter(Boolean).join(', ') : String(opts.cc).trim();
    if (!cc) cc = undefined;
  }

  const redirected = applyDevRedirect({ to, cc, subject });
  to = redirected.to;
  cc = redirected.cc;
  subject = redirected.subject;

  try {
    const info = await t.sendMail({
      from,
      to,
      cc,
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
