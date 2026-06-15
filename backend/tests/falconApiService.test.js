import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  collectFalconErrors,
  combineAcrossCodes,
  formatFalconErrorMessage,
  isFalconAlreadyExistsMessage,
  isFalconSubmissionSuccess,
  isIdempotentFalconDuplicate,
  resolveFalconSubmissionOutcome,
} from '../services/FalconApiService.js';
import { validateAccountingOrderForFalcon } from '../services/falcon/FalconSubmissionMapper.js';

describe('FalconApiService postFalconJson', () => {
  let originalFetch;
  let captured;

  before(() => {
    originalFetch = global.fetch;
    global.fetch = async (url, init) => {
      captured = { url, init };
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ fieldFixResult: { fieldFixId: '1', errors: [] } }),
      };
    };
  });

  after(() => {
    global.fetch = originalFetch;
  });

  it('sends session cookie and JSON body', async () => {
    const prevUser = process.env.FALCON_API_USERNAME;
    const prevPass = process.env.FALCON_API_PASSWORD;
    const prevBase = process.env.FALCON_API_BASE_URL;
    const prevBypass = process.env.FALCON_TEST_BYPASS_SESSION;
    process.env.FALCON_API_USERNAME = 'FFP_USER';
    process.env.FALCON_API_PASSWORD = 'secret';
    process.env.FALCON_API_BASE_URL = 'https://falcon.example';
    process.env.FALCON_TEST_BYPASS_SESSION = '1';

    const { postFalconJson } = await import(`../services/FalconApiService.js?test=${Date.now()}`);
    await postFalconJson('/rest/service/fieldFixSubmission', { fieldFixCode: 'X' });

    assert.equal(captured.url, 'https://falcon.example/rest/service/fieldFixSubmission');
    assert.equal(captured.init.method, 'POST');
    assert.equal(captured.init.headers['Content-Type'], 'application/json');
    assert.match(captured.init.headers.Cookie, /JSESSIONID=test-session/);
    assert.equal(JSON.parse(captured.init.body).fieldFixCode, 'X');

    process.env.FALCON_API_USERNAME = prevUser;
    process.env.FALCON_API_PASSWORD = prevPass;
    process.env.FALCON_API_BASE_URL = prevBase;
    if (prevBypass === undefined) delete process.env.FALCON_TEST_BYPASS_SESSION;
    else process.env.FALCON_TEST_BYPASS_SESSION = prevBypass;
  });
});

describe('FalconApiService error formatting', () => {
  it('isFalconSubmissionSuccess treats UAT success body as non-failure', () => {
    assert.equal(
      isFalconSubmissionSuccess({
        fieldFixResult: {
          fieldFixCode: 'SC11002-1',
          fieldFixId: 'abc-123',
          message: 'Field Fix created successfully.',
          errors: [],
          status: 'Active',
        },
      }),
      true
    );
    assert.deepEqual(
      collectFalconErrors({
        fieldFixResult: {
          fieldFixCode: 'SC11002-1',
          message: 'Field Fix created successfully.',
          errors: [],
          status: 'Active',
        },
      }),
      []
    );
  });

  it('collectFalconErrors extracts fieldFixResult error descriptions', () => {
    const lines = collectFalconErrors({
      fieldFixResult: {
        message: 'Field Fix validation failed.',
        errors: [{ errorDescription: 'accountingOrder is invalid.' }],
      },
    });
    assert.ok(lines.includes('Field Fix validation failed.'));
    assert.ok(lines.includes('accountingOrder is invalid.'));
  });

  it('formatFalconErrorMessage joins collected lines', () => {
    const msg = formatFalconErrorMessage(
      {
        fieldFixResult: {
          errors: [{ errorDescription: 'startDate is mandatory.' }],
        },
      },
      400
    );
    assert.match(msg, /startDate is mandatory/);
  });
});

describe('FalconApiService idempotent re-sync', () => {
  const ffWithPrior = {
    falcon_submission_results: [
      {
        field_fix_code: 'SC11002-1',
        wsc_code: 'SC11002',
        order_number: 1,
        external_id: 'falcon-uuid-1',
        status: 'success',
      },
    ],
  };

  it('isFalconAlreadyExistsMessage detects duplicate code errors', () => {
    assert.equal(isFalconAlreadyExistsMessage('Field Fix SC11002-1 already exists'), true);
    assert.equal(isFalconAlreadyExistsMessage('created successfully'), false);
  });

  it('isIdempotentFalconDuplicate when prior success row matches code', () => {
    const response = {
      fieldFixResult: {
        message: 'Field Fix SC11002-1 already exists',
        errors: [{ errorDescription: 'Field Fix SC11002-1 already exists' }],
      },
    };
    assert.equal(
      isIdempotentFalconDuplicate(ffWithPrior, 'SC11002-1', { response }),
      true
    );
    assert.equal(
      isIdempotentFalconDuplicate(ffWithPrior, 'SC14003-1', { response }),
      false
    );
  });

  it('resolveFalconSubmissionOutcome treats known duplicate as success', () => {
    const outcome = resolveFalconSubmissionOutcome(ffWithPrior, 'SC11002-1', {
      response: {
        fieldFixResult: {
          message: 'Field Fix SC11002-1 already exists',
          errors: [{ errorDescription: 'Field Fix SC11002-1 already exists' }],
        },
      },
    });
    assert.equal(outcome.ok, true);
    assert.equal(outcome.idempotent, true);
    assert.equal(outcome.externalId, 'falcon-uuid-1');
    assert.equal(outcome.fieldFixCode, 'SC11002-1');
  });

  it('resolveFalconSubmissionOutcome treats duplicate as success without prior FFP row', () => {
    const outcome = resolveFalconSubmissionOutcome({ falcon_submission_results: [] }, 'SC11002-1', {
      response: {
        fieldFixResult: {
          message: 'Field Fix validation failed.',
          errors: [
            { errorDescription: "Field Fix Code 'SC11002-1' already exists in FALCON." },
          ],
        },
      },
    });
    assert.equal(outcome.ok, true);
    assert.equal(outcome.idempotent, true);
    assert.equal(outcome.fieldFixCode, 'SC11002-1');
  });
});

describe('combineAcrossCodes', () => {
  it('never places the same VIN in both success and failed lists', () => {
    const combined = combineAcrossCodes([
      {
        fieldFixCode: 'SC11002-1',
        successVins: ['FK71R  0700550'],
        failedVins: [{ chassisNumber: 'FK71R  0700551' }],
      },
      {
        fieldFixCode: 'SC14003-1',
        successVins: ['FK71R  0700551'],
        failedVins: [{ chassisNumber: 'FK71R  0700550' }],
      },
    ]);

    const successKeys = new Set(combined.successVins.map((v) => String(v).trim().toUpperCase()));
    const failedKeys = combined.failedVins.map((row) =>
      String(row?.chassisNumber || row).trim().toUpperCase()
    );
    for (const key of failedKeys) {
      assert.equal(successKeys.has(key), false);
    }
    assert.equal(combined.totalSuccess, 2);
    assert.equal(combined.totalFailed, 0);
  });
});

describe('validateAccountingOrderForFalcon', () => {
  it('accepts standard MFTBC format with literal ** segment', () => {
    const r = validateAccountingOrderForFalcon('M7-26-**-AB');
    assert.equal(r.ok, true);
    assert.equal(r.value, 'M7-26-**-AB');
  });

  it('accepts complete accounting orders without **', () => {
    const r = validateAccountingOrderForFalcon('M7-26-01-AB');
    assert.equal(r.ok, true);
    assert.equal(r.value, 'M7-26-01-AB');
  });

  it('rejects empty accounting orders', () => {
    const r = validateAccountingOrderForFalcon('  ');
    assert.equal(r.ok, false);
  });
});
