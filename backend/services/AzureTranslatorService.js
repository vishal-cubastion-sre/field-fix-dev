import { createLogger, azureErrorMeta } from '../utils/logger.js';

const log = createLogger('AzureTranslator');

const COGNITIVE_SERVICES_SCOPE = 'https://cognitiveservices.azure.com/.default';

/** Lazy so server starts if @azure/identity is missing from node_modules until translation is used */
let credentialPromise = null;
async function getDefaultAzureCredential() {
  if (!credentialPromise) {
    credentialPromise = import('@azure/identity')
      .then(({ DefaultAzureCredential }) => new DefaultAzureCredential())
      .catch((e) => {
        const msg = e && e.code === 'ERR_MODULE_NOT_FOUND'
          ? 'Install backend deps: npm install (missing @azure/identity)'
          : (e instanceof Error ? e.message : String(e));
        throw new Error(`Azure identity not available: ${msg}`);
      });
  }
  return credentialPromise;
}

export function isAzureTranslatorConfigured() {
  return Boolean((process.env.AZURE_TRANSLATOR_ENDPOINT || '').trim());
}

function getTranslatorBaseUrl() {
  const base = (process.env.AZURE_TRANSLATOR_ENDPOINT || '').trim().replace(/\/$/, '');
  if (!base) {
    throw new Error('Azure Translator is not configured');
  }
  return base;
}

/**
 * Custom-domain Cognitive Services use /translator/text/v3.0/translate;
 * classic hosts (api.cognitive.microsofttranslator.com) use /translate.
 */
function buildTranslatorTranslateUrl(baseInput) {
  const base = baseInput.trim().replace(/\/$/, '');
  const url = new URL(base);
  const host = url.hostname.toLowerCase();
  const isCustomCognitive = host.endsWith('.cognitiveservices.azure.com');
  const path = (url.pathname || '/').replace(/\/$/, '') || '/';

  if (isCustomCognitive) {
    if (path === '/' || path === '') {
      url.pathname = '/translator/text/v3.0/translate';
    } else if (path.endsWith('/translator/text/v3.0/translate')) {
      url.pathname = path;
    } else if (path.endsWith('/translator/text/v3.0')) {
      url.pathname = `${path}/translate`;
    } else {
      url.pathname = '/translator/text/v3.0/translate';
    }
  } else {
    url.pathname = '/translate';
  }

  return url;
}

async function getTranslatorAccessToken() {
  try {
    const credential = await getDefaultAzureCredential();
    const token = await credential.getToken(COGNITIVE_SERVICES_SCOPE);
    if (!token?.token) {
      log.error('Translator token request returned empty token');
      return null;
    }
    log.debug('Translator access token acquired');
    return token.token;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    log.error('Translator token request failed', azureErrorMeta(e));
    throw new Error(`Azure Translator token failed (managed identity / RBAC): ${msg}`);
  }
}

/**
 * @param {string} text
 * @param {string} from - BCP-47 source
 * @param {string[]} toLanguages
 * @param {{ textType?: 'html' | 'plain' }} [opts]
 */
async function translateTextToMany(text, from, toLanguages, opts = {}) {
  if (!isAzureTranslatorConfigured()) {
    throw new Error('Azure Translator is not configured');
  }
  const base = getTranslatorBaseUrl();

  if (!text || typeof text !== 'string') {
    throw new Error('text is required');
  }

  const accessToken = await getTranslatorAccessToken();
  if (!accessToken) {
    throw new Error('Azure Translator token failed: empty token from managed identity');
  }

  const maxLen = 45000;
  const chunk = text.length > maxLen ? text.slice(0, maxLen) : text;
  const textType = opts.textType === 'plain' ? 'plain' : 'html';

  log.info('Translator request started', {
    from,
    toLanguages,
    textType,
    textLength: chunk.length,
    endpointHost: new URL(base).hostname,
  });

  const results = {};
  for (const to of toLanguages) {
    const url = buildTranslatorTranslateUrl(base);
    url.searchParams.set('api-version', '3.0');
    url.searchParams.set('from', from);
    url.searchParams.set('to', to);
    url.searchParams.set('textType', textType);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60000);

    try {
      const res = await fetch(url.toString(), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([{ Text: chunk }]),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text();
        log.error('Translator API error response', {
          statusCode: res.status,
          to,
          responsePreview: errText.slice(0, 500),
        });
        throw new Error(`Azure Translator error ${res.status}: ${errText.slice(0, 500)}`);
      }

      const data = await res.json();
      const translated = data[0]?.translations?.[0]?.text;
      results[to] = typeof translated === 'string' ? translated : '';
      log.debug('Translator language completed', { to, translatedLength: results[to].length });
    } catch (err) {
      if (err?.name === 'AbortError') {
        log.error('Translator request timed out', { to, timeoutMs: 60000 });
        throw new Error(`Azure Translator request timed out for language ${to}`);
      }
      if (!(err instanceof Error) || !err.message.startsWith('Azure Translator error')) {
        log.error('Translator request failed', azureErrorMeta(err, { to }));
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  log.info('Translator request completed', { from, toLanguages, textType });
  return results;
}

export async function translateHtmlToMany(html, from, toLanguages) {
  return translateTextToMany(html, from, toLanguages, { textType: 'html' });
}

/** Plain text / short subject lines (no HTML tags expected). */
export async function translatePlainToMany(text, from, toLanguages) {
  return translateTextToMany(text, from, toLanguages, { textType: 'plain' });
}
