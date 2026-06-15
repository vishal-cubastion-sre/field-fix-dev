import '../../../load-env.js';

const secret = process.env.JWT_SECRET?.trim();
if (!secret) {
  throw new Error(
    'JWT_SECRET is required. Set a strong random value in backend/.env (see .env.example).'
  );
}

export default {
  secret,
  expiresIn: process.env.JWT_EXPIRES_IN || '24h',
};
