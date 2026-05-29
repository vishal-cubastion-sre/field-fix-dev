const WINDOW_MS = 60 * 1000;
const MAX_ATTEMPTS = parseInt(process.env.LOGIN_RATE_LIMIT_MAX || '30', 10);
const hits = new Map();

/**
 * Simple in-memory rate limit for POST /api/auth/login (per IP).
 * For multi-replica deployments, prefer a shared store (e.g. Redis) later.
 */
export function loginRateLimit(req, res, next) {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  let entry = hits.get(ip);

  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + WINDOW_MS };
    hits.set(ip, entry);
  }

  entry.count += 1;

  if (entry.count > MAX_ATTEMPTS) {
    return res.status(429).json({
      error: 'Too many login attempts. Please try again later.',
    });
  }

  return next();
}
