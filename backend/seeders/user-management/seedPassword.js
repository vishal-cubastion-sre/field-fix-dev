import crypto from 'crypto';
import '../../load-env.js';

/**
 * Password for seeded demo/admin users. Never hardcode in source (SonarQube S2068).
 * Set SEED_USER_PASSWORD in backend/.env for a stable local password; otherwise a
 * one-time random password is generated and printed when seeding runs.
 */
export function resolveSeedUserPassword() {
  const fromEnv = (process.env.SEED_USER_PASSWORD || '').trim();
  if (fromEnv) {
    return { password: fromEnv, source: 'env' };
  }

  const password = crypto.randomBytes(18).toString('base64url');
  return { password, source: 'generated' };
}
