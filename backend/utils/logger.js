const LOG_LEVELS = Object.freeze({
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
});

function resolveLogLevel() {
  const configured = (process.env.LOG_LEVEL || '').trim().toLowerCase();
  if (configured in LOG_LEVELS) {
    return configured;
  }
  return process.env.NODE_ENV === 'production' ? 'info' : 'debug';
}

function useJsonFormat() {
  const configured = (process.env.LOG_FORMAT || '').trim().toLowerCase();
  if (configured === 'json' || configured === 'pretty') {
    return configured === 'json';
  }
  return process.env.NODE_ENV === 'production';
}

const activeLevel = resolveLogLevel();
const jsonFormat = useJsonFormat();

function shouldLog(level) {
  return LOG_LEVELS[level] <= LOG_LEVELS[activeLevel];
}

function sanitizeMeta(meta) {
  if (!meta || typeof meta !== 'object') {
    return undefined;
  }
  const out = {};
  for (const [key, value] of Object.entries(meta)) {
    if (value === undefined) continue;
    out[key] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function serializeError(err) {
  if (!err) return undefined;
  if (typeof err === 'string') return { message: err };
  const serialized = {
    name: err.name,
    message: err.message,
    code: err.code,
    statusCode: err.statusCode,
  };
  if (err.stack && activeLevel === 'debug') {
    serialized.stack = err.stack;
  }
  return serialized;
}

function write(level, module, message, meta) {
  if (!shouldLog(level)) return;

  const payload = sanitizeMeta(meta);
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    module,
    message,
    ...(payload || {}),
  };

  if (jsonFormat) {
    const line = JSON.stringify(entry);
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
    return;
  }

  const metaText = payload ? ` ${JSON.stringify(payload)}` : '';
  const line = `[${entry.timestamp}] ${level.toUpperCase()} [${module}] ${message}${metaText}`;
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export function createLogger(module) {
  const moduleName = module || 'app';
  return {
    error(message, meta) {
      const payload = sanitizeMeta(meta);
      if (payload?.err) {
        payload.err = serializeError(payload.err);
      }
      write('error', moduleName, message, payload);
    },
    warn(message, meta) {
      write('warn', moduleName, message, meta);
    },
    info(message, meta) {
      write('info', moduleName, message, meta);
    },
    debug(message, meta) {
      write('debug', moduleName, message, meta);
    },
  };
}

/** Normalize Azure SDK / fetch errors for structured logs. */
export function azureErrorMeta(err, extra = {}) {
  return {
    ...extra,
    err: err instanceof Error ? err : new Error(String(err)),
    azureCode: err?.code,
    azureStatusCode: err?.statusCode,
  };
}

export default createLogger('app');
