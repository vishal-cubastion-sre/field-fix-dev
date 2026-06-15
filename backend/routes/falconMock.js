import express from 'express';
import { createLogger } from '../utils/logger.js';
import {
  parseXmlOrThrow,
  parseVinListRequest,
  parseVinFileRequest,
  buildErrorXml,
  buildVinListResponseXml,
  buildVinFileResponseXml,
  toSafeFalconClientError,
} from '../services/falconMock/xmlContract.js';
import {
  isWsccodeAvailableInFalcon,
  matchRequestVinsAgainstFalcon,
  buildVinFileCsv,
  buildFieldFixPortalBatchCsv,
} from '../services/falconMock/sampleData.js';

const router = express.Router();
const log = createLogger('falconMock');

// Raw text body for XML endpoints
router.use(
  express.text({
    type: ['application/xml', 'text/xml', '*/xml', 'application/octet-stream', 'text/plain'],
    limit: '5mb',
  })
);

function unauthorized(res) {
  res.setHeader('WWW-Authenticate', 'Basic realm="falcon-mock"');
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
  const expectedUser = process.env.FALCON_MOCK_USERNAME || 'FFP';
  const expectedPass = process.env.FALCON_MOCK_PASSWORD || 'tavant';
  const creds = parseBasicAuthHeader(req);
  if (!creds) return unauthorized(res);
  if (creds.username !== expectedUser || creds.password !== expectedPass) return unauthorized(res);
  return next();
}

router.use(basicAuth);

router.post('/ffp/vin-list', async (req, res) => {
  let header = null;
  try {
    const xmlObj = parseXmlOrThrow(req.body);
    const parsed = parseVinListRequest(xmlObj);
    header = parsed.header;

    if (!isWsccodeAvailableInFalcon(parsed.wsccode)) {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      return res
        .status(400)
        .send(
          buildErrorXml({
            interfaceNumber: header.interfaceNumber,
            referenceId: header.referenceId,
            code: 'WSC_NOT_FOUND',
            message: 'Wsccode is not available in FALCON system.',
          })
        );
    }

    const matched = matchRequestVinsAgainstFalcon(parsed.wsccode, parsed.vins);
    const out = buildVinListResponseXml({
      header,
      wsccode: parsed.wsccode,
      matchedVins: matched,
    });
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    return res.status(200).send(out);
  } catch (err) {
    log.warn('Falcon mock vin-list request failed', { code: err?.code, message: err?.message });
    const clientErr = toSafeFalconClientError(err);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    return res
      .status(400)
      .send(
        buildErrorXml({
          interfaceNumber: header?.interfaceNumber,
          referenceId: header?.referenceId,
          code: clientErr.code,
          message: clientErr.message,
        })
      );
  }
});

router.post('/ffp/vin-file', async (req, res) => {
  let header = null;
  try {
    const xmlObj = parseXmlOrThrow(req.body);
    const parsed = parseVinFileRequest(xmlObj);
    header = parsed.header;

    if (!isWsccodeAvailableInFalcon(parsed.wsccode)) {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      return res
        .status(400)
        .send(
          buildErrorXml({
            interfaceNumber: header.interfaceNumber,
            referenceId: header.referenceId,
            code: 'WSC_NOT_FOUND',
            message: 'Wsccode is not available in FALCON system.',
          })
        );
    }

    // In real Falcon this would write SFTP; in mock we expose a GET endpoint for the generated file.
    const filePath = '/falcon/grp10/FFP/VinList/';
    const fileName = `${parsed.wsccode}.csv`;

    const out = buildVinFileResponseXml({
      header,
      wsccode: parsed.wsccode,
      filePath,
      fileName,
    });
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    return res.status(200).send(out);
  } catch (err) {
    log.warn('Falcon mock vin-file request failed', { code: err?.code, message: err?.message });
    const clientErr = toSafeFalconClientError(err);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    return res
      .status(400)
      .send(
        buildErrorXml({
          interfaceNumber: header?.interfaceNumber,
          referenceId: header?.referenceId,
          code: clientErr.code,
          message: clientErr.message,
        })
      );
  }
});

/**
 * Mock “shared folder” file created by VinFile integration:
 * /falcon/grp10/FFP/VinList/wsccode.csv
 */
router.get('/grp10/FFP/VinList/:wsccode.csv', (req, res) => {
  const wsccode = req.params.wsccode;
  if (!isWsccodeAvailableInFalcon(wsccode)) {
    return res.status(404).json({ error: 'Wsccode is not available in FALCON system.' });
  }
  const csv = buildVinFileCsv(wsccode);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${String(wsccode).replace(/"/g, '')}.csv"`);
  return res.status(200).send(csv);
});

/**
 * Mock “FALCON → FFP” batch CSV file (FS_FPS-4253).
 * This would normally be produced via SFTP; we generate it on-demand.
 */
router.get('/grp10/FFP/field-fix-portal-file', (req, res) => {
  const date = String(req.query.date || '').trim();
  const n = String(req.query.n || '1').trim();
  const dateYYYYMMDD = /^\d{8}$/.test(date) ? date : new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const seq = /^\d+$/.test(n) ? n : '1';

  const csv = buildFieldFixPortalBatchCsv({ dateYYYYMMDD, n: seq });
  const fileName = `FieldFixPortal_${dateYYYYMMDD}_${seq}.csv`;

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  return res.status(200).send(csv);
});

export default router;

