import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = path.join(__dirname, '..', 'email_templates');
const EMBEDDED_LOGO_FILE = path.join(__dirname, '..', 'assets', 'email-logo.png');

/** @type {Map<string, string>} */
const cache = new Map();
/** @type {string | null} */
let embeddedLogoDataUri = null;

const PLACEHOLDER_RE = /\$\{([a-zA-Z0-9_]+)\}/g;

function isLocalhostUrl(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch {
    return false;
  }
}

function getEmbeddedLogoDataUri() {
  if (embeddedLogoDataUri) return embeddedLogoDataUri;
  if (!fs.existsSync(EMBEDDED_LOGO_FILE)) return '';
  const buf = fs.readFileSync(EMBEDDED_LOGO_FILE);
  embeddedLogoDataUri = `data:image/png;base64,${buf.toString('base64')}`;
  return embeddedLogoDataUri;
}

function resolveLogoUrl(baseUrl) {
  const explicit = (process.env.LOGO_URL || '').trim();
  if (explicit) return explicit;

  // Email clients cannot fetch images from localhost — embed the logo instead.
  if (!baseUrl || isLocalhostUrl(baseUrl)) {
    const embedded = getEmbeddedLogoDataUri();
    if (embedded) return embedded;
  }

  return baseUrl ? `${baseUrl}/images/osprey_logo.png` : '';
}

function envDefaults() {
  const baseUrl = (process.env.APP_PUBLIC_URL || '').trim().replace(/\/$/, '');
  return {
    logo_url: resolveLogoUrl(baseUrl),
    support_mail: (process.env.SUPPORT_EMAIL || process.env.SMTP_FROM || '').trim(),
    web_url: baseUrl ? `${baseUrl}/` : '',
  };
}

/**
 * @param {string} templateName - file base name without .html
 * @returns {string}
 */
export function loadTemplateRaw(templateName) {
  const key = String(templateName || '').trim();
  if (!key || /[^a-zA-Z0-9_]/.test(key)) {
    throw new Error(`Invalid template name: ${templateName}`);
  }
  if (cache.has(key)) return cache.get(key);
  const filePath = path.join(TEMPLATES_DIR, `${key}.html`);
  if (!fs.existsSync(filePath)) {
    const err = new Error(`Email template not found: ${key}`);
    err.code = 'TEMPLATE_NOT_FOUND';
    throw err;
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  cache.set(key, raw);
  return raw;
}

/**
 * @param {string} templateName
 * @param {Record<string, string|number|null|undefined>} vars
 * @param {{ strict?: boolean }} [opts]
 * @returns {string}
 */
export function renderTemplate(templateName, vars = {}, opts = {}) {
  const { strict = true } = opts;
  const merged = { ...envDefaults(), ...vars };
  let html = loadTemplateRaw(templateName);
  html = html.replace(PLACEHOLDER_RE, (_, name) => {
    const v = merged[name];
    if (v == null || v === '') {
      return strict ? `\${${name}}` : '';
    }
    return String(v);
  });
  if (strict) {
    const leftover = html.match(PLACEHOLDER_RE);
    if (leftover?.length) {
      const err = new Error(
        `Unresolved placeholders in ${templateName}: ${[...new Set(leftover)].join(', ')}`
      );
      err.code = 'UNRESOLVED_PLACEHOLDERS';
      throw err;
    }
  }
  return html;
}

export function clearTemplateCache() {
  cache.clear();
}

export function listTemplateNames() {
  if (!fs.existsSync(TEMPLATES_DIR)) return [];
  return fs
    .readdirSync(TEMPLATES_DIR)
    .filter((f) => f.endsWith('.html'))
    .map((f) => f.replace(/\.html$/i, ''));
}
