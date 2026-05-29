/** Allowed locale keys for notification rich content */
export const NOTIFICATION_CONTENT_LOCALES = ['en', 'de', 'es', 'it', 'fr'];

const ISO2_TO_LOCALE = {
  DE: 'de',
  AT: 'de',
  CH: 'de',
  ES: 'es',
  IT: 'it',
  FR: 'fr',
  BE: 'fr',
};

/** Display country names / aliases (ASCII-normalized keys) → content_locales key */
const COUNTRY_NAME_TO_LOCALE = {
  germany: 'de',
  deutschland: 'de',
  austria: 'de',
  osterreich: 'de',
  switzerland: 'de',
  schweiz: 'de',
  spain: 'es',
  espana: 'es',
  españa: 'es',
  italy: 'it',
  italia: 'it',
  france: 'fr',
  'united kingdom': 'en',
  uk: 'en',
  'great britain': 'en',
  england: 'en',
  netherlands: 'en',
  belgium: 'fr',
  luxembourg: 'fr',
};

function normalizeCountryHintKey(str) {
  if (!str || typeof str !== 'string') return '';
  let s = str.trim().toLowerCase();
  try {
    s = s.normalize('NFD').replace(/\p{M}/gu, '');
  } catch {
    /* ignore */
  }
  return s.replace(/\s+/g, ' ');
}

/**
 * Map GD header country label (e.g. "Spain") to a content_locales key when possible.
 * @param {string} countryName
 * @returns {string|null}
 */
export function countryNameToContentLocale(countryName) {
  const key = normalizeCountryHintKey(countryName);
  if (!key) return null;
  return COUNTRY_NAME_TO_LOCALE[key] || null;
}

/**
 * Parse and sanitize content_locales from API (object or JSON string).
 * @returns {Record<string, string>}
 */
export function parseContentLocalesInput(raw) {
  if (raw == null || raw === '') return {};
  let obj = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) return {};

  const out = {};
  const MAX_PER_LOCALE = 400_000;
  for (const key of NOTIFICATION_CONTENT_LOCALES) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      const v = obj[key];
      if (typeof v === 'string' && v.trim()) {
        out[key] = v.length > MAX_PER_LOCALE ? v.slice(0, MAX_PER_LOCALE) : v;
      }
    }
  }
  return out;
}

function nonEmpty(str) {
  return typeof str === 'string' && str.trim().length > 0;
}

/**
 * Pick HTML body for viewer from stored locales.
 * @param {object} contentLocales - from DB (object)
 * @param {string} viewerLanguage - users.language
 * @param {string[]} viewerCountryHints - e.g. from user_countries (names or codes)
 * @param {string|null} [viewerGdCountry] - GD header selected country (display name), tried first when it maps to a filled locale
 */
export function resolveDisplayContentHtml(
  contentLocales,
  viewerLanguage,
  viewerCountryHints = [],
  viewerGdCountry = null
) {
  const loc =
    contentLocales && typeof contentLocales === 'object' && !Array.isArray(contentLocales)
      ? contentLocales
      : {};

  if (viewerGdCountry && typeof viewerGdCountry === 'string' && viewerGdCountry.trim()) {
    const fromGd = countryNameToContentLocale(viewerGdCountry);
    if (fromGd && nonEmpty(loc[fromGd])) return loc[fromGd];
  }

  const lang = (viewerLanguage || 'en').toLowerCase().slice(0, 5);
  if (nonEmpty(loc[lang])) return loc[lang];
  if (nonEmpty(loc.en)) return loc.en;

  const hints = Array.isArray(viewerCountryHints) ? viewerCountryHints : [];
  for (const h of hints) {
    if (!h || typeof h !== 'string') continue;
    const t = h.trim().toUpperCase();
    if (t.length === 2 && ISO2_TO_LOCALE[t]) {
      const lc = ISO2_TO_LOCALE[t];
      if (nonEmpty(loc[lc])) return loc[lc];
    }
    const fromName = countryNameToContentLocale(h);
    if (fromName && nonEmpty(loc[fromName])) return loc[fromName];
  }

  for (const lc of NOTIFICATION_CONTENT_LOCALES) {
    if (nonEmpty(loc[lc])) return loc[lc];
  }
  return null;
}

/**
 * Pick locale key used for resolveDisplayContentHtml (first match with non-empty HTML).
 * @returns {string|null}
 */
export function resolveDisplayContentLocale(
  contentLocales,
  viewerLanguage,
  viewerCountryHints = [],
  viewerGdCountry = null
) {
  const loc =
    contentLocales && typeof contentLocales === 'object' && !Array.isArray(contentLocales)
      ? contentLocales
      : {};

  if (viewerGdCountry && typeof viewerGdCountry === 'string' && viewerGdCountry.trim()) {
    const fromGd = countryNameToContentLocale(viewerGdCountry);
    if (fromGd && nonEmpty(loc[fromGd])) return fromGd;
  }

  const lang = (viewerLanguage || 'en').toLowerCase().slice(0, 5);
  if (nonEmpty(loc[lang])) return lang.length <= 2 ? lang : lang.slice(0, 2);
  if (nonEmpty(loc.en)) return 'en';

  const hints = Array.isArray(viewerCountryHints) ? viewerCountryHints : [];
  for (const h of hints) {
    if (!h || typeof h !== 'string') continue;
    const t = h.trim().toUpperCase();
    if (t.length === 2 && ISO2_TO_LOCALE[t]) {
      const lc = ISO2_TO_LOCALE[t];
      if (nonEmpty(loc[lc])) return lc;
    }
    const fromName = countryNameToContentLocale(h);
    if (fromName && nonEmpty(loc[fromName])) return fromName;
  }

  for (const lc of NOTIFICATION_CONTENT_LOCALES) {
    if (nonEmpty(loc[lc])) return lc;
  }
  return null;
}

/**
 * Preferred locale key for bell / email copy (no content_locales lookup).
 * Mirrors resolveDisplayContentHtml priority: GD country → language → country hints → en.
 * @param {string} viewerLanguage - users.language
 * @param {string[]} viewerCountryHints
 * @param {string|null} viewerGdCountry
 * @returns {'en'|'de'|'es'|'it'|'fr'}
 */
export function pickPreferredNotificationLocale(
  viewerLanguage,
  viewerCountryHints = [],
  viewerGdCountry = null
) {
  if (viewerGdCountry && typeof viewerGdCountry === 'string' && viewerGdCountry.trim()) {
    const fromGd = countryNameToContentLocale(viewerGdCountry);
    if (fromGd && NOTIFICATION_CONTENT_LOCALES.includes(fromGd)) {
      return /** @type {'de'|'es'|'it'|'fr'} */ (fromGd);
    }
  }

  const lang = (viewerLanguage || 'en').toLowerCase().slice(0, 5);
  const two = lang.slice(0, 2);
  if (['de', 'es', 'it', 'fr'].includes(two)) {
    return /** @type {'de'|'es'|'it'|'fr'} */ (two);
  }
  if (two === 'en') return 'en';

  const hints = Array.isArray(viewerCountryHints) ? viewerCountryHints : [];
  for (const h of hints) {
    if (!h || typeof h !== 'string') continue;
    const t = h.trim().toUpperCase();
    if (t.length === 2 && ISO2_TO_LOCALE[t]) {
      return /** @type {'de'|'es'|'it'|'fr'} */ (ISO2_TO_LOCALE[t]);
    }
    const fromName = countryNameToContentLocale(h);
    if (fromName && NOTIFICATION_CONTENT_LOCALES.includes(fromName)) {
      return /** @type {'de'|'es'|'it'|'fr'} */ (fromName);
    }
  }

  return 'en';
}
