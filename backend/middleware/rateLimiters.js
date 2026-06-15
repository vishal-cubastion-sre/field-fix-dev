import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

function downloadKey(req) {
  const uid = req.user?.id ?? req.user?.user_id;
  if (uid != null && String(uid).trim() !== '') {
    return `user:${uid}`;
  }
  return ipKeyGenerator(req.ip);
}

/**
 * Throttle expensive download / export handlers (document generation, blob pipe, CSV export).
 * Configurable via RATE_LIMIT_DOWNLOAD_MAX (default 30) per RATE_LIMIT_DOWNLOAD_WINDOW_MS (default 1 min).
 */
export const documentDownloadLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_DOWNLOAD_WINDOW_MS || '60000', 10),
  max: parseInt(process.env.RATE_LIMIT_DOWNLOAD_MAX || '30', 10),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: downloadKey,
  message: { error: 'Too many download requests. Please try again later.' },
});
