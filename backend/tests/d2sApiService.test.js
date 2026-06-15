import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { responseIndicatesFailure, evaluateD2sSyncOutcome } from '../services/D2sApiService.js';

describe('D2sApiService responseIndicatesFailure', () => {
  it('accepts explicit OK/success status on HTTP 200', () => {
    assert.equal(responseIndicatesFailure({ FFP_REQUEST: { Status: 'OK' } }, true), null);
    assert.equal(responseIndicatesFailure({ FFP_REQUEST: { Status: 'success' } }, true), null);
    assert.equal(responseIndicatesFailure({ FFP_REQUEST: { Status: 'S' } }, true), null);
  });

  it('accepts HTTP 200 FFP_RESPONSE with empty top-level Status when row statuses are clean', () => {
    assert.equal(
      responseIndicatesFailure(
        {
          FFP_RESPONSE: {
            Status: '',
            Message: '',
            bomData: { Status: '', Message: '' },
            materialMasterData: { Status: '', Message: '' },
          },
        },
        true
      ),
      null
    );
  });

  it('rejects FFP_RESPONSE row-level ERROR statuses with nested messages', () => {
    const reason = responseIndicatesFailure(
      {
        FFP_RESPONSE: {
          Status: '',
          Message: '',
          bomData: { Status: 'ERROR', Message: 'BOM Creation Failed : Invalid date' },
          materialMasterData: {
            Status: 'ERROR',
            Message: 'Country of origin is not maintained against plant 5758',
          },
        },
      },
      true
    );
    assert.match(reason, /Invalid date/i);
    assert.match(reason, /Country of origin/i);
    assert.match(reason, /child part/i);
  });

  it('allows UAT partial sync when material succeeds and BOM fails', () => {
    const prev = process.env.D2S_UAT_ALLOW_PARTIAL_SYNC;
    process.env.D2S_UAT_ALLOW_PARTIAL_SYNC = 'true';
    try {
      assert.equal(
        evaluateD2sSyncOutcome(
          {
            FFP_RESPONSE: {
              bomData: { Status: 'ERROR', Message: 'BOM Creation Failed : Invalid date' },
              materialMasterData: { Status: 'SUCCESS', Message: 'Material Master is created successfully' },
            },
          },
          true
        ).failureReason,
        null
      );
      assert.equal(
        evaluateD2sSyncOutcome(
          {
            FFP_RESPONSE: {
              bomData: { Status: 'ERROR', Message: 'BOM Creation Failed : Invalid date' },
            },
          },
          true
        ).failureReason,
        null
      );
    } finally {
      if (prev === undefined) delete process.env.D2S_UAT_ALLOW_PARTIAL_SYNC;
      else process.env.D2S_UAT_ALLOW_PARTIAL_SYNC = prev;
    }
  });

  it('accepts HTTP 200 when top-level Status is empty and payload has no row errors', () => {
    assert.equal(
      responseIndicatesFailure({ FFP_RESPONSE: { requestMeta: { requestId: 'x' } } }, true),
      null
    );
    assert.equal(responseIndicatesFailure({}, true), null);
  });

  it('rejects explicit failure business status', () => {
    assert.match(
      responseIndicatesFailure({ FFP_REQUEST: { Status: 'ERROR', Message: 'Validation failed' } }, true),
      /Validation failed/
    );
  });

  it('rejects non-OK HTTP responses', () => {
    assert.match(responseIndicatesFailure({}, false), /request failed/i);
  });
});

describe('D2sApiService', () => {
  let originalFetch;
  let calls;

  before(() => {
    originalFetch = global.fetch;
    calls = [];
    global.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      if (String(url).includes('/oauth/token')) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ access_token: 'tok-abc', expires_in: 3600 }),
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            FFP_REQUEST: {
              Status: 'OK',
              requestMeta: { requestId: 'ffp-20260101-8000' },
            },
          }),
      };
    };
  });

  after(() => {
    global.fetch = originalFetch;
  });

  it('obtains OAuth token and posts FFP_REQUEST with Bearer auth', async () => {
    const prev = {
      enabled: process.env.D2S_API_ENABLED,
      url: process.env.D2S_API_URL,
      clientId: process.env.D2S_CLIENT_ID,
      clientSecret: process.env.D2S_CLIENT_SECRET,
      tokenUrl: process.env.D2S_OAUTH_TOKEN_URL,
      bypass: process.env.D2S_TEST_BYPASS_AUTH,
    };

    process.env.D2S_API_ENABLED = 'true';
    process.env.D2S_API_URL = 'https://example.it-cpi006-rt.cfapps.jp10.hana.ondemand.com/http/FFP_To_D2S_Test';
    process.env.D2S_CLIENT_ID = 'client-id';
    process.env.D2S_CLIENT_SECRET = 'client-secret';
    process.env.D2S_OAUTH_TOKEN_URL = 'https://example.authentication.jp10.hana.ondemand.com/oauth/token';
    delete process.env.D2S_TEST_BYPASS_AUTH;

    const { clearD2sTokenCache, uploadPreviewToD2s } = await import(
      `../services/D2sApiService.js?test=${Date.now()}`
    );
    clearD2sTokenCache();

    const preview = {
      cft_number: '8000',
      bom_data: [
        {
          kit_header_part_no: 'K1',
          plant: '5758',
          valid_from: '2026-01-01',
          child_part_number: 'C1',
          child_part_quantity: 2,
          bom_usage: '3',
          psa: 'PSA_R_KITS',
        },
      ],
      material_master_data: [
        {
          material_number: 'K1',
          dist_channel: '6',
          material_description_en: 'EN',
          material_description_ja: 'JA',
          country_of_origin: 'INT',
          seihin_code: '',
          hanbai_code: '',
          hinmoku_code: '',
          yuken_code: '00',
        },
      ],
    };

    const result = await uploadPreviewToD2s(preview, { requestedBy: 'TEST_USER' });
    assert.equal(result.success, true);
    assert.equal(result.d2s_reference, 'ffp-20260101-8000');
    assert.equal(result.records_synced.bom, 1);
    assert.equal(result.records_synced.material_master, 1);

    assert.equal(calls.length, 2);
    assert.match(calls[0].url, /oauth\/token$/);
    assert.match(String(calls[0].init.body), /grant_type=client_credentials/);

    assert.match(calls[1].url, /FFP_To_D2S_Test$/);
    assert.equal(calls[1].init.method, 'POST');
    assert.equal(calls[1].init.headers.Authorization, 'Bearer tok-abc');
    const posted = JSON.parse(calls[1].init.body);
    assert.equal(posted.FFP_REQUEST.cftNumber, '8000');
    assert.equal(posted.FFP_REQUEST.syncAction, 'UPLOAD_TO_D2S');
    assert.equal(posted.FFP_REQUEST.requestMeta.requestedBy, 'TEST_USER');

    process.env.D2S_API_ENABLED = prev.enabled;
    process.env.D2S_API_URL = prev.url;
    process.env.D2S_CLIENT_ID = prev.clientId;
    process.env.D2S_CLIENT_SECRET = prev.clientSecret;
    if (prev.tokenUrl === undefined) delete process.env.D2S_OAUTH_TOKEN_URL;
    else process.env.D2S_OAUTH_TOKEN_URL = prev.tokenUrl;
    if (prev.bypass === undefined) delete process.env.D2S_TEST_BYPASS_AUTH;
    else process.env.D2S_TEST_BYPASS_AUTH = prev.bypass;
  });

  it('rejects HTTP 200 upload when FFP_RESPONSE rows report ERROR', async () => {
    const prevFetch = global.fetch;
    global.fetch = async (url) => {
      if (String(url).includes('/oauth/token')) {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ access_token: 'tok-row-error', expires_in: 3600 }),
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            FFP_RESPONSE: {
              Status: '',
              requestMeta: { requestId: 'ffp-row-error' },
              bomData: { Status: 'ERROR', Message: 'BOM Creation Failed : Invalid date' },
              materialMasterData: { Status: 'ERROR', Message: 'Country of origin is not maintained' },
            },
          }),
      };
    };

    const prev = {
      enabled: process.env.D2S_API_ENABLED,
      url: process.env.D2S_API_URL,
      clientId: process.env.D2S_CLIENT_ID,
      clientSecret: process.env.D2S_CLIENT_SECRET,
      tokenUrl: process.env.D2S_OAUTH_TOKEN_URL,
      bypass: process.env.D2S_TEST_BYPASS_AUTH,
    };

    process.env.D2S_API_ENABLED = 'true';
    process.env.D2S_API_URL = 'https://example.it-cpi006-rt.cfapps.jp10.hana.ondemand.com/http/FFP_To_D2S_Test';
    process.env.D2S_CLIENT_ID = 'client-id';
    process.env.D2S_CLIENT_SECRET = 'client-secret';
    process.env.D2S_OAUTH_TOKEN_URL = 'https://example.authentication.jp10.hana.ondemand.com/oauth/token';
    delete process.env.D2S_TEST_BYPASS_AUTH;

    const { clearD2sTokenCache, uploadPreviewToD2s } = await import(
      `../services/D2sApiService.js?missing-status=${Date.now()}`
    );
    clearD2sTokenCache();

    await assert.rejects(
      () =>
        uploadPreviewToD2s({
          cft_number: '8002',
          bom_data: [],
          material_master_data: [],
        }),
      /Invalid date/i
    );

    global.fetch = prevFetch;
    process.env.D2S_API_ENABLED = prev.enabled;
    process.env.D2S_API_URL = prev.url;
    process.env.D2S_CLIENT_ID = prev.clientId;
    process.env.D2S_CLIENT_SECRET = prev.clientSecret;
    if (prev.tokenUrl === undefined) delete process.env.D2S_OAUTH_TOKEN_URL;
    else process.env.D2S_OAUTH_TOKEN_URL = prev.tokenUrl;
    if (prev.bypass === undefined) delete process.env.D2S_TEST_BYPASS_AUTH;
    else process.env.D2S_TEST_BYPASS_AUTH = prev.bypass;
  });
});

describe('D2sApiService deriveOAuthTokenUrl', () => {
  it('builds SAP BTP authentication host', async () => {
    const { deriveOAuthTokenUrl } = await import(`../services/D2sApiService.js?derive=${Date.now()}`);
    const url = deriveOAuthTokenUrl(
      'https://fuso-integrationsuite-dev-nzag5opx.it-cpi006-rt.cfapps.jp10.hana.ondemand.com/http/FFP_To_D2S_Test'
    );
    assert.equal(
      url,
      'https://fuso-integrationsuite-dev-nzag5opx.authentication.jp10.hana.ondemand.com/oauth/token'
    );
  });
});
