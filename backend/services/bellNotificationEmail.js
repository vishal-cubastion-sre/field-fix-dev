import pool from '../config/database.js';
import { pickPreferredNotificationLocale } from '../utils/notificationLocale.js';
import {
  isAzureTranslatorConfigured,
  translatePlainToMany,
  translateHtmlToMany,
} from './AzureTranslatorService.js';
import { sendMailSafe, htmlToPlainText } from './MailService.js';

const OPTIONAL_LOCALES = ['de', 'es', 'it', 'fr'];

/**
 * @param {string[]} userCountries
 * @param {string[]} releaseCountryNames
 * @returns {string|null} original casing hint for locale resolution
 */
export function pickFirstOverlapCountry(userCountries, releaseCountryNames) {
  if (!Array.isArray(userCountries) || !Array.isArray(releaseCountryNames)) return null;
  const rel = new Set(
    releaseCountryNames.map((c) => String(c || '').trim().toLowerCase()).filter(Boolean)
  );
  for (const c of userCountries) {
    const t = String(c || '').trim().toLowerCase();
    if (rel.has(t)) return String(c).trim();
  }
  return null;
}

/**
 * @param {any[]} userIds
 * @param {'int'|'uuid'} idType
 */
export async function fetchUserBellPrefsByIds(userIds, idType) {
  if (!Array.isArray(userIds) || userIds.length === 0) return [];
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
 * @param {object} opts
 * @param {any[]} opts.userIds
 * @param {'int'|'uuid'} opts.idType
 * @param {string} opts.baseTitle
 * @param {string} opts.baseMessage
 * @param {boolean} [opts.isMessageHtml]
 * @param {Map<any, string>|null} [opts.gdCountryHintByUserId]
 * @param {string[]|null} [opts.releaseCountryNames]
 */
export async function buildLocalizedBellRows(opts) {
  const {
    userIds,
    idType,
    baseTitle,
    baseMessage,
    isMessageHtml = false,
    gdCountryHintByUserId = null,
    releaseCountryNames = null,
  } = opts;

  const prefs = await fetchUserBellPrefsByIds(userIds, idType);
  const hintMap = gdCountryHintByUserId instanceof Map ? gdCountryHintByUserId : new Map();

  let titleByLocale = {};
  let messageByLocale = {};
  if (isAzureTranslatorConfigured()) {
    try {
      titleByLocale = await translatePlainToMany(baseTitle, 'en', OPTIONAL_LOCALES);
      messageByLocale = isMessageHtml
        ? await translateHtmlToMany(baseMessage, 'en', OPTIONAL_LOCALES)
        : await translatePlainToMany(baseMessage, 'en', OPTIONAL_LOCALES);
    } catch (e) {
      console.error('[bellNotificationEmail] translate failed:', e?.message || e);
    }
  }

  const rows = [];
  for (const u of prefs) {
    let gdHint = hintMap.get(u.id) ?? hintMap.get(String(u.id));
    if (gdHint == null && releaseCountryNames?.length) {
      gdHint = pickFirstOverlapCountry(u.countries, releaseCountryNames);
    }
    const loc = pickPreferredNotificationLocale(u.language, u.countries, gdHint);
    let title = baseTitle;
    let message = baseMessage;
    if (loc !== 'en' && titleByLocale[loc]) {
      title = titleByLocale[loc];
    }
    if (loc !== 'en' && messageByLocale[loc]) {
      message = messageByLocale[loc];
    }
    rows.push({
      user_id: u.id,
      title: String(title).slice(0, 255),
      message: String(message).slice(0, 10000),
    });
  }
  return { rows, prefs };
}

/**
 * @param {Array<{ id: any; email?: string|null }>} prefs
 * @param {Array<{ user_id: any; title: string; message: string }>} rows
 * @param {{ isMessageHtml?: boolean; suppressEmail?: boolean }} [mailOpts]
 */
export async function sendBellEmailsForPrefs(prefs, rows, mailOpts = {}) {
  const { isMessageHtml = false, suppressEmail = false } = mailOpts;
  if (suppressEmail) return;
  const byId = new Map(rows.map((r) => [String(r.user_id), r]));
  for (const u of prefs) {
    const email = String(u.email || '').trim();
    if (!email) continue;
    const row = byId.get(String(u.id));
    if (!row) continue;
    if (isMessageHtml) {
      await sendMailSafe({
        to: email,
        subject: row.title,
        html: row.message,
        text: htmlToPlainText(row.message),
      });
    } else {
      await sendMailSafe({
        to: email,
        subject: row.title,
        text: row.message,
      });
    }
  }
}

export async function sendEnglishEmailOnly(to, subject, bodyText, bodyHtml = null) {
  const addr = String(to || '').trim();
  if (!addr) return;
  if (bodyHtml) {
    await sendMailSafe({
      to: addr,
      subject: String(subject).slice(0, 255),
      html: bodyHtml,
      text: bodyText || htmlToPlainText(bodyHtml),
    });
  } else {
    await sendMailSafe({
      to: addr,
      subject: String(subject).slice(0, 255),
      text: String(bodyText || ''),
    });
  }
}
