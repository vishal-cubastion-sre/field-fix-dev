import pool from '../config/database.js';
import { NotificationModel } from '../models/NotificationModel.js';
import {
  resolveDisplayContentHtml,
  pickPreferredNotificationLocale,
} from '../utils/notificationLocale.js';
import { isAzureTranslatorConfigured, translatePlainToMany } from './AzureTranslatorService.js';
import { sendMailSafe, htmlToPlainText } from './MailService.js';
import { pickFirstOverlapCountry } from './bellNotificationEmail.js';

function asContentLocales(raw) {
  if (!raw) return {};
  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const o = JSON.parse(raw);
      return typeof o === 'object' && o !== null && !Array.isArray(o) ? o : {};
    } catch {
      return {};
    }
  }
  return {};
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * @param {any[]} userIds
 * @returns {Promise<Array<{ id: any; email: string; language: string|null; countries: string[] }>>}
 */
async function fetchUserPrefsForCampaignMail(userIds) {
  if (!Array.isArray(userIds) || userIds.length === 0) return [];
  const idType = await NotificationModel.getUsersTableIdType();
  const tag = idType === 'uuid' ? 'uuid' : 'int';
  const res = await pool.query(
    `SELECT u.id, u.email, u.language,
      COALESCE(
        (SELECT json_agg(TRIM(uc.country) ORDER BY uc.country) FROM user_countries uc WHERE uc.user_id = u.id),
        '[]'::json
      ) AS countries
     FROM users u
     WHERE u.id = ANY($1::${tag}[])
       AND u.is_active = true`,
    [userIds]
  );
  return res.rows.map((row) => ({
    id: row.id,
    email: row.email,
    language: row.language,
    countries: Array.isArray(row.countries) ? row.countries : [],
  }));
}

/**
 * @param {object} master notification_master row
 * @param {any[]} userIds
 * @param {{ gdReleaseCountryNames?: string[]|null; externalEmailsLower?: string[]; emailByLower?: Map<string, { id: any }> }} [opts]
 */
export async function sendCampaignReleaseEmails(master, userIds, opts = {}) {
  const { gdReleaseCountryNames = null, externalEmailsLower = [], emailByLower = new Map() } = opts;
  const prefs = await fetchUserPrefsForCampaignMail(userIds);
  const locales = asContentLocales(master.content_locales);
  const titleBase = String(master.title || 'Notification').slice(0, 255);
  const baseUrl = (process.env.APP_PUBLIC_URL || '').trim().replace(/\/$/, '');
  const nid = master.notification_id ?? master.notificationId;
  const linkLine =
    baseUrl && nid != null
      ? `<p><a href="${escapeHtml(`${baseUrl}/notifications/${nid}`)}">Open in Field Fix Portal</a></p>`
      : '';

  const distinctLocales = new Set();
  for (const p of prefs) {
    const gdHint =
      gdReleaseCountryNames?.length > 0
        ? pickFirstOverlapCountry(p.countries, gdReleaseCountryNames)
        : null;
    distinctLocales.add(pickPreferredNotificationLocale(p.language, p.countries, gdHint));
  }
  const needTitle = [...distinctLocales].filter((l) => l !== 'en');
  let titleByLocale = { en: titleBase };
  if (needTitle.length > 0 && isAzureTranslatorConfigured()) {
    try {
      const tr = await translatePlainToMany(titleBase, 'en', needTitle);
      titleByLocale = { ...titleByLocale, ...tr };
    } catch (e) {
      console.error('[campaignNotificationEmail] title translate:', e?.message || e);
    }
  }

  for (const p of prefs) {
    const email = String(p.email || '').trim();
    if (!email) continue;
    const gdHint =
      gdReleaseCountryNames?.length > 0
        ? pickFirstOverlapCountry(p.countries, gdReleaseCountryNames)
        : null;
    const loc = pickPreferredNotificationLocale(p.language, p.countries, gdHint);
    const subject = (titleByLocale[loc] || titleBase).slice(0, 998);
    let html =
      resolveDisplayContentHtml(locales, p.language, p.countries, gdHint) ||
      locales.en ||
      `<p>${escapeHtml(titleBase)}</p>`;
    if (linkLine) html = `${html}${linkLine}`;
    await sendMailSafe({
      to: email,
      subject,
      html,
      text: htmlToPlainText(html),
    });
  }

  const englishHtml =
    resolveDisplayContentHtml(locales, 'en', [], null) ||
    locales.en ||
    `<p>${escapeHtml(titleBase)}</p>`;
  const englishBody = linkLine ? `${englishHtml}${linkLine}` : englishHtml;

  for (const em of externalEmailsLower) {
    if (!em || emailByLower.has(em)) continue;
    await sendMailSafe({
      to: em,
      subject: titleByLocale.en || titleBase,
      html: englishBody,
      text: htmlToPlainText(englishBody),
    });
  }
}
