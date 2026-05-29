import express from 'express';
import { AscentController } from '../controllers/AscentController.js';

const router = express.Router();

function unauthorized(res) {
  res.setHeader('WWW-Authenticate', 'Basic realm="ascent-api"');
  return res.status(401).send('Unauthorized');
}

function parseBasicAuthHeader(req) {
  const h = req.headers.authorization;
  if (!h || typeof h !== 'string') return null;
  const m = h.match(/^Basic\s+(.+)$/i);
  if (!m) return null;
  try {
    const decoded = Buffer.from(m[1], 'base64').toString('utf8');
    const idx = decoded.indexOf(':');
    if (idx < 0) return null;
    return { username: decoded.slice(0, idx), password: decoded.slice(idx + 1) };
  } catch {
    return null;
  }
}

function basicAuth(req, res, next) {
  const expectedUser = process.env.ASCENT_USERNAME || 'ASCENT';
  const expectedPass = process.env.ASCENT_PASSWORD || 'ascent_secret_tavant';
  const creds = parseBasicAuthHeader(req);
  if (!creds) return unauthorized(res);
  if (creds.username !== expectedUser || creds.password !== expectedPass) return unauthorized(res);
  return next();
}

router.use(basicAuth);

router.get('/field-fixes', AscentController.getFieldFixes);

export default router;
