import { createLogger } from '../utils/logger.js';
import { FALCON_PATHS, FALCON_SYNC_STATUS } from './falcon/falconApiContracts.js';
import { falconAuthenticatedFetch } from './falcon/falconSession.js';
import {
  buildFieldFixSubmissionRequest,
  buildVinAssociationRequest,
  validateAccountingOrderForFalcon,
} from './falcon/FalconSubmissionMapper.js';
import { buildFalconFieldFixCode } from '../utils/falconFieldFixCode.js';
import { FieldFixModel } from '../models/FieldFixModel.js';
import pool from '../config/database.js';
import { isFalconSyncedForVinValidate } from '../utils/falconVinValidateGate.js';

const log = createLogger('FalconApiService');

function falconApiEnabled() {
  const flag = String(process.env.FALCON_API_ENABLED || '').trim().toLowerCase();
  if (flag === 'false' || flag === '0') return false;
  if (flag === 'true' || flag === '1') return true;
  return Boolean(process.env.FALCON_API_USERNAME && process.env.FALCON_API_PASSWORD);
}

function getBaseUrl() {
  const base = (process.env.FALCON_API_BASE_URL || 'https://test2-falcon.mitsubishi-fuso.com').trim();
  return base.replace(/\/+$/, '');
}

function joinUrl(path) {
  return `${getBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;
}

function fieldFixResultErrorLines(fr) {
  if (!fr || typeof fr !== 'object') return [];
  const list = Array.isArray(fr.errors) ? fr.errors : [];
  const lines = [];
  for (const e of list) {
    if (typeof e === 'string' && String(e).trim()) lines.push(String(e).trim());
    else if (e?.errorDescription) lines.push(String(e.errorDescription).trim());
    else if (e?.message) lines.push(String(e.message).trim());
  }
  return lines;
}

/** Parse comma-joined or JSON `falcon_submission_results` from a field fix row. */
export function parseFalconSubmissionResults(ff) {
  const raw = ff?.falcon_submission_results ?? ff?.falconSubmissionResults;
  return Array.isArray(raw) ? raw : [];
}

/** Falcon rejected duplicate fieldFixCode (re-sync when record already exists in Falcon). */
export function isFalconAlreadyExistsMessage(text) {
  return /already exists/i.test(String(text || ''));
}

/** Collect error lines from a Falcon submission response or thrown error. */
function falconSubmissionErrorLines({ response = null, error = null } = {}) {
  const lines = [];
  if (response) lines.push(...collectFalconErrors(response));
  if (error) {
    if (error.message) lines.push(String(error.message));
    if (Array.isArray(error.falconErrors)) {
      for (const line of error.falconErrors) {
        if (line) lines.push(String(line));
      }
    }
  }
  return lines;
}

/**
 * Falcon returned "already exists" for this fieldFixCode — record exists in Falcon even if
 * FFP has no prior successful falcon_submission_results row (e.g. first portal sync after manual Falcon create).
 */
export function falconSubmissionHasAlreadyExists(fieldFixCode, { response = null, error = null } = {}) {
  const code = String(fieldFixCode || '').trim();
  const lines = falconSubmissionErrorLines({ response, error });
  return lines.some((line) => {
    if (!isFalconAlreadyExistsMessage(line)) return false;
    if (!code) return true;
    return line.includes(code);
  });
}

/**
 * Treat API #1 duplicate / re-sync as success when Falcon reports the field fix code already exists,
 * or when FFP already recorded a successful submission for that code.
 */
export function isIdempotentFalconDuplicate(ff, fieldFixCode, { response = null, error = null } = {}) {
  const code = String(fieldFixCode || '').trim();
  if (!code) return false;

  if (falconSubmissionHasAlreadyExists(code, { response, error })) return true;

  const prior = parseFalconSubmissionResults(ff).find(
    (r) => r?.status === 'success' && String(r?.field_fix_code || '').trim() === code
  );
  if (!prior) return false;

  if (response && !isFalconSubmissionSuccess(response)) {
    const errLines = collectFalconErrors(response);
    if (errLines.some((line) => isFalconAlreadyExistsMessage(line))) return true;
  }

  if (error) {
    const lines = falconSubmissionErrorLines({ error });
    if (lines.some((line) => isFalconAlreadyExistsMessage(line))) return true;
  }

  return false;
}

/**
 * Resolve API #1 outcome: success, or idempotent duplicate on re-sync.
 * @returns {{ ok: boolean, result?: object, fieldFixCode: string, externalId?: string|null, idempotent?: boolean, errors?: string[] }}
 */
export function resolveFalconSubmissionOutcome(ff, fieldFixCode, { response, error = null } = {}) {
  const code = String(fieldFixCode || '').trim();
  if (isFalconSubmissionSuccess(response)) {
    const fr = response?.fieldFixResult || {};
    return {
      ok: true,
      result: fr,
      fieldFixCode: fr.fieldFixCode || code,
      externalId: fr.fieldFixId || null,
    };
  }

  if (isIdempotentFalconDuplicate(ff, code, { response, error })) {
    const prior = parseFalconSubmissionResults(ff).find(
      (r) => r?.status === 'success' && String(r?.field_fix_code || '').trim() === code
    );
    return {
      ok: true,
      idempotent: true,
      fieldFixCode: code,
      externalId:
        prior?.external_id ||
        ff?.falcon_external_id ||
        ff?.falconExternalId ||
        null,
      result: response?.fieldFixResult || {},
    };
  }

  const errors = response
    ? collectFalconErrors(response)
    : Array.isArray(error?.falconErrors) && error.falconErrors.length
      ? error.falconErrors
      : [error?.message || 'Falcon submission failed'];
  return { ok: false, errors };
}

/** True when API #1 fieldFixResult indicates create/update succeeded (UAT returns message + empty errors). */
export function isFalconSubmissionSuccess(data) {
  const fr = data?.fieldFixResult;
  if (!fr) return false;

  const structured = fieldFixResultErrorLines(fr);
  if (structured.length > 0) return false;

  const status = String(fr.status || '').trim().toLowerCase();
  if (status && ['failed', 'error', 'rejected', 'invalid'].some((s) => status.includes(s))) {
    return false;
  }

  if (fr.fieldFixId || fr.fieldFixCode) return true;

  const msg = String(fr.message || '').trim();
  if (/success|created successfully|updated successfully/i.test(msg)) return true;

  return false;
}

/** Collect human-readable validation lines from a Falcon JSON body. */
export function collectFalconErrors(data) {
  const lines = [];
  if (!data || typeof data !== 'object') return lines;

  const fr = data.fieldFixResult;
  if (fr) {
    const structured = fieldFixResultErrorLines(fr);
    lines.push(...structured);
    if (structured.length > 0) {
      if (fr.message) lines.push(String(fr.message).trim());
    } else if (!isFalconSubmissionSuccess(data) && fr.message) {
      const msg = String(fr.message).trim();
      if (msg && !/success|created successfully|updated successfully/i.test(msg)) {
        lines.push(msg);
      }
    }
  }

  const vin = data.vinAssociationResult;
  if (vin?.message) lines.push(String(vin.message));
  if (Array.isArray(vin?.failedVins)) {
    for (const row of vin.failedVins) {
      if (typeof row === 'string') continue;
      const chassis = row?.chassisNumber || row?.vin;
      const errs = row?.errors;
      if (chassis && Array.isArray(errs) && errs.length) {
        for (const e of errs) {
          const desc = typeof e === 'string' ? e : e?.errorDescription || e?.message;
          if (desc) lines.push(`${chassis}: ${desc}`);
        }
      }
    }
  }

  if (data.message && lines.length === 0) lines.push(String(data.message));
  if (data.error && lines.length === 0) lines.push(String(data.error));

  return [...new Set(lines.map((s) => s.trim()).filter(Boolean))];
}

export function formatFalconErrorMessage(data, status) {
  const errors = collectFalconErrors(data);
  if (errors.length > 0) return errors.join('; ');
  return `Falcon API HTTP ${status}`;
}

function attachFalconError(err, data, status) {
  const falconErrors = collectFalconErrors(data);
  err.message = formatFalconErrorMessage(data, status);
  err.statusCode = status;
  err.falconResponse = data;
  err.falconErrors = falconErrors;
  return err;
}

async function parseJsonResponse(res) {
  const text = await res.text();
  if (!text) return {};
  if (/Warranty - Login Screen|login\.action/i.test(text)) {
    const err = new Error('Falcon API returned the login page instead of JSON (session expired or invalid credentials)');
    err.statusCode = 401;
    err.rawBody = text;
    throw err;
  }
  try {
    return JSON.parse(text);
  } catch {
    const err = new Error(`Falcon API returned non-JSON (${res.status}): ${text.slice(0, 500)}`);
    err.statusCode = res.status;
    err.rawBody = text;
    throw err;
  }
}

/**
 * Low-level POST helper for Falcon JSON endpoints.
 */
export async function postFalconJson(path, body) {
  const url = joinUrl(path);

  const res = await falconAuthenticatedFetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  });

  const data = await parseJsonResponse(res);
  if (!res.ok) {
    const err = new Error();
    throw attachFalconError(err, data, res.status);
  }
  return data;
}

export async function submitFieldFix(body) {
  return postFalconJson(FALCON_PATHS.fieldFixSubmission, body);
}

export async function associateVins(body) {
  return postFalconJson(FALCON_PATHS.fieldFixVinAssociation, body);
}

function actedByLabel(actingUser) {
  if (!actingUser) return null;
  return (
    actingUser.employee_id ||
    actingUser.name ||
    actingUser.email ||
    (actingUser.id != null ? String(actingUser.id) : null)
  );
}

async function recordFalconHistory(fieldFixId, action, { actingUser = null, remarks = null } = {}) {
  if (!fieldFixId) return;
  await FieldFixModel.insertApprovalHistory(
    fieldFixId,
    0,
    'FALCON',
    action,
    remarks,
    actedByLabel(actingUser)
  );
}

function formatVinValidationRemarks(result) {
  const success = Number(result?.totalSuccess ?? result?.successVins?.length ?? 0);
  const failed = Number(result?.totalFailed ?? result?.failedVins?.length ?? 0);
  const submitted = Number(result?.totalSubmitted ?? success + failed);
  return `Falcon VIN validation: ${success} valid, ${failed} invalid of ${submitted} submitted`;
}

const VIN_VALIDATE_BATCH_SIZE = 50;

function splitFalconFieldFixCodes(stored) {
  return String(stored || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseFieldFixCodeToWscOrder(fieldFixCode) {
  const code = String(fieldFixCode || '').trim();
  const dash = code.lastIndexOf('-');
  if (dash <= 0) return { wscCode: code, orderNumber: 1 };
  const suffix = code.slice(dash + 1);
  const ord = Number(suffix);
  if (Number.isFinite(ord) && ord >= 1 && String(ord) === suffix.trim()) {
    return { wscCode: code.slice(0, dash).trim(), orderNumber: ord };
  }
  return { wscCode: code, orderNumber: 1 };
}

/** Map Falcon field fix codes to WSC + procedure order (preview row segregation). */
export function buildFalconCodeTargets(codes, fieldFix = null) {
  const submissionResults = parseFalconSubmissionResults(fieldFix);
  return (Array.isArray(codes) ? codes : []).map((code) => {
    const trimmed = String(code).trim();
    const hit = submissionResults.find(
      (r) => String(r?.field_fix_code || '').trim() === trimmed
    );
    if (hit && String(hit.wsc_code || '').trim()) {
      return {
        fieldFixCode: trimmed,
        wscCode: String(hit.wsc_code).trim(),
        orderNumber: Number(hit.order_number) || 1,
      };
    }
    const parsed = parseFieldFixCodeToWscOrder(trimmed);
    return { fieldFixCode: trimmed, ...parsed };
  });
}

/** Keep only submitted chassis numbers that belong to a Falcon code's WSC + procedure step. */
export function filterChassisForWscTarget(dbVins, chassisNumbers, target) {
  const submitted = [
    ...new Set(
      (Array.isArray(chassisNumbers) ? chassisNumbers : [])
        .map(normalizeChassisFromMapper)
        .filter(Boolean)
    ),
  ];
  if (submitted.length === 0) return [];

  const wsc = String(target?.wscCode || '').trim();
  const order = Number(target?.orderNumber);
  if (!wsc || !Number.isFinite(order)) return submitted;

  const vinIndex = new Map();
  for (const row of dbVins || []) {
    const key = String(row?.vin || '').trim().toUpperCase();
    if (key) vinIndex.set(key, row);
  }

  return submitted.filter((vin) => {
    const row = vinIndex.get(vin);
    if (!row) return false;
    return (
      String(row.resolved_wsc_code || '').trim() === wsc &&
      Number(row.step_number) === order
    );
  });
}

async function resolveFalconFieldFixCodesForValidation({ fieldFixId, fieldFixCode }) {
  const explicit = String(fieldFixCode || '').trim();
  if (fieldFixId) {
    const ff = await FieldFixModel.findById(fieldFixId);
    if (!ff) {
      const err = new Error('Field fix not found');
      err.statusCode = 404;
      throw err;
    }
    if (explicit) return { codes: [explicit], fieldFix: ff };
    const parts = splitFalconFieldFixCodes(ff.falcon_field_fix_code || ff.falconFieldFixCode);
    if (parts.length === 0) {
      const err = new Error(
        'Sync this field fix to Falcon first; VIN validation requires an existing Falcon field fix code.'
      );
      err.statusCode = 400;
      throw err;
    }
    return { codes: parts, fieldFix: ff };
  }

  const err = new Error(
    'Save the field fix and sync to Falcon first; VIN validation requires a persisted field fix with falcon_field_fix_code.'
  );
  err.statusCode = 400;
  throw err;
}

function vinKeyFromFailedRow(row) {
  return typeof row === 'string'
    ? row.trim().toUpperCase()
    : String(row?.chassisNumber || row?.vin || '')
        .trim()
        .toUpperCase();
}

/** Combine per-code Falcon VIN results into one unique valid/failed partition. */
export function combineAcrossCodes(perCodeResults, submittedVins = []) {
  const successMap = new Map();
  const failedVins = [];
  const seenFailed = new Set();

  for (const r of perCodeResults) {
    for (const v of r?.successVins || []) {
      const key = String(v).trim().toUpperCase();
      if (key && !successMap.has(key)) {
        successMap.set(key, v);
      }
    }
  }

  const successKeys = new Set(successMap.keys());

  for (const r of perCodeResults) {
    for (const row of r?.failedVins || []) {
      const key = vinKeyFromFailedRow(row);
      if (key && !successKeys.has(key) && !seenFailed.has(key)) {
        seenFailed.add(key);
        failedVins.push(row);
      }
    }
  }

  const successVins = [...successMap.values()];
  const submittedCount =
    Array.isArray(submittedVins) && submittedVins.length > 0
      ? submittedVins.length
      : successVins.length + failedVins.length;

  return {
    successVins,
    failedVins,
    totalSuccess: successVins.length,
    totalFailed: failedVins.length,
    totalSubmitted: submittedCount,
  };
}

async function validateVinsForSingleCode(code, numbers) {
  const batchResults = [];
  for (let i = 0; i < numbers.length; i += VIN_VALIDATE_BATCH_SIZE) {
    const chunk = numbers.slice(i, i + VIN_VALIDATE_BATCH_SIZE);
    const vinBody = buildVinAssociationRequest(code, chunk, 'ADD');
    log.info('Falcon fieldFixVinAssociation (validate)', {
      fieldFixCode: code,
      batch: Math.floor(i / VIN_VALIDATE_BATCH_SIZE) + 1,
      count: chunk.length,
    });
    const vinRes = await associateVins(vinBody);
    batchResults.push(vinRes?.vinAssociationResult || {});
  }

  return {
    fieldFixCode: code,
    ...mergeVinAssociationResults(batchResults),
  };
}

function mergeVinAssociationResults(results) {
  const successVins = [];
  const failedVins = [];
  const seenSuccess = new Set();
  const seenFailed = new Set();

  for (const r of results) {
    for (const v of r?.successVins || []) {
      const key = String(v).trim().toUpperCase();
      if (key && !seenSuccess.has(key)) {
        seenSuccess.add(key);
        successVins.push(v);
      }
    }
    for (const row of r?.failedVins || []) {
      const key =
        typeof row === 'string'
          ? row.trim().toUpperCase()
          : String(row?.chassisNumber || row?.vin || '')
              .trim()
              .toUpperCase();
      if (key && !seenFailed.has(key)) {
        seenFailed.add(key);
        failedVins.push(row);
      }
    }
  }

  return {
    successVins,
    failedVins,
    totalSuccess: successVins.length,
    totalFailed: failedVins.length,
    totalSubmitted: successVins.length + failedVins.length,
  };
}

/**
 * API #2 — validate chassis/VIN list with Falcon (fieldFixVinAssociation).
 */
export async function validateVinsWithFalcon({
  chassisNumbers = [],
  fieldFixCode: _fieldFixCode,
  fieldFixId = null,
  actingUser = null,
} = {}) {
  const numbers = [...new Set(chassisNumbers.map(normalizeChassisFromMapper).filter(Boolean))];
  if (numbers.length === 0) {
    const err = new Error('At least one chassis/VIN is required for Falcon validation');
    err.statusCode = 400;
    throw err;
  }
  if (!falconApiEnabled()) {
    const err = new Error('Falcon API is not configured');
    err.statusCode = 503;
    throw err;
  }

  const { codes, fieldFix } = await resolveFalconFieldFixCodesForValidation({
    fieldFixId,
    fieldFixCode: _fieldFixCode,
  });

  if (fieldFix && !isFalconSyncedForVinValidate(fieldFix)) {
    const err = new Error(
      'Sync this field fix to Falcon first; VIN validation requires a successful Falcon sync (success or partial).'
    );
    err.statusCode = 400;
    throw err;
  }

  const dbVins = fieldFixId ? await FieldFixModel.getVins(fieldFixId) : [];
  const codeTargets = buildFalconCodeTargets(codes, fieldFix);
  const perCode = [];
  const warnings = [];

  for (const target of codeTargets) {
    const scopedNumbers =
      dbVins.length > 0
        ? filterChassisForWscTarget(dbVins, numbers, target)
        : numbers;

    if (scopedNumbers.length === 0) {
      log.info('Skipping Falcon VIN validation — no VINs for WSC row', {
        fieldFixCode: target.fieldFixCode,
        wscCode: target.wscCode,
        orderNumber: target.orderNumber,
      });
      continue;
    }

    try {
      const result = await validateVinsForSingleCode(target.fieldFixCode, scopedNumbers);
      perCode.push({
        ...result,
        wscCode: target.wscCode,
        orderNumber: target.orderNumber,
        vinCount: scopedNumbers.length,
      });
    } catch (err) {
      warnings.push({
        fieldFixCode: target.fieldFixCode,
        wscCode: target.wscCode,
        orderNumber: target.orderNumber,
        error: err?.message || 'Falcon VIN validation failed',
      });
      log.warn('Falcon VIN validation failed for field fix code', {
        fieldFixCode: target.fieldFixCode,
        wscCode: target.wscCode,
        orderNumber: target.orderNumber,
        error: err?.message,
      });
    }
  }

  if (perCode.length === 0) {
    if (warnings.length > 0) {
      const first = warnings[0];
      const err = new Error(first?.error || 'Falcon VIN validation failed for all field fix codes');
      err.statusCode = 502;
      throw err;
    }
    const err = new Error(
      'No VINs match Falcon field fix codes by WSC segregation. Ensure VINs are saved with resolved WSC codes before Falcon validation.'
    );
    err.statusCode = 400;
    throw err;
  }

  const combined = combineAcrossCodes(perCode, numbers);
  const fieldFixCodeLabel = codes.join(', ');
  const vinAssociationResult = {
    fieldFixCode: fieldFixCodeLabel,
    fieldFixCodes: codes,
    ...combined,
    perCode,
    ...(warnings.length > 0 ? { warnings } : {}),
  };

  if (fieldFixId) {
    await updateFalconSyncState(fieldFixId, {
      vinAssociationResult,
      errorMessage: null,
    });
    await recordFalconHistory(fieldFixId, 'falcon_vin_validated', {
      actingUser,
      remarks: formatVinValidationRemarks(vinAssociationResult),
    });
  }

  return {
    fieldFixCode: fieldFixCodeLabel,
    fieldFixCodes: codes,
    vinAssociationResult,
    successVins: combined.successVins,
    failedVins: combined.failedVins,
    totalSuccess: combined.totalSuccess,
    totalFailed: combined.totalFailed,
    totalSubmitted: combined.totalSubmitted,
    perCode,
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

function normalizeChassisFromMapper(v) {
  return String(v || '')
    .trim()
    .toUpperCase();
}

export async function updateFalconSyncState(fieldFixId, patch) {
  await pool.query(
    `UPDATE field_fixes
     SET falcon_sync_status = COALESCE($2, falcon_sync_status),
         falcon_synced_at = COALESCE($3, falcon_synced_at),
         falcon_external_id = COALESCE($4, falcon_external_id),
         falcon_field_fix_code = COALESCE($5, falcon_field_fix_code),
         falcon_sync_error_message = $6,
         falcon_vin_association_result = COALESCE($7::jsonb, falcon_vin_association_result),
         falcon_submission_results = COALESCE($8::jsonb, falcon_submission_results),
         updated_at = NOW()
     WHERE id = $1`,
    [
      fieldFixId,
      patch.status ?? null,
      patch.syncedAt ?? null,
      patch.externalId ?? null,
      patch.fieldFixCode ?? null,
      patch.errorMessage ?? null,
      patch.vinAssociationResult != null ? JSON.stringify(patch.vinAssociationResult) : null,
      patch.submissionResults != null ? JSON.stringify(patch.submissionResults) : null,
    ]
  );
}

/**
 * Submit or update a field fix in Falcon (API #1 only). VIN validation uses API #2 separately.
 */
export async function syncFieldFixToFalcon(ff, { actingUser = null, inline = {} } = {}) {
  if (!ff?.id) {
    throw new Error('Field fix id is required for Falcon sync');
  }

  if (!falconApiEnabled()) {
    await updateFalconSyncState(ff.id, {
      status: FALCON_SYNC_STATUS.skipped,
      errorMessage: 'Falcon API disabled (set FALCON_API_ENABLED=true and credentials)',
    });
    return {
      skipped: true,
      reason: 'Falcon API not enabled',
    };
  }

  await updateFalconSyncState(ff.id, {
    status: FALCON_SYNC_STATUS.syncing,
    errorMessage: null,
  });

  const isResync = Boolean(
    ff?.falcon_field_fix_code ||
      ff?.falconFieldFixCode ||
      ff?.falcon_external_id ||
      ff?.falconExternalId ||
      ff?.falcon_synced_at ||
      ff?.falconSyncedAt
  );
  let fieldFixCode;

  try {
    const submissionBody = await buildFieldFixSubmissionRequest(ff, {
      actingUser,
      inline,
      includeChassis: false,
    });
    fieldFixCode = submissionBody.fieldFixCode;

    const accountingCheck = validateAccountingOrderForFalcon(submissionBody.accountingOrder);
    if (!accountingCheck.ok) {
      const err = new Error(accountingCheck.message);
      err.statusCode = 400;
      err.falconErrors = [accountingCheck.message];
      throw err;
    }

    log.info('Falcon fieldFixSubmission', { fieldFixId: ff.id, fieldFixCode, isResync });
    let submissionRes;
    try {
      submissionRes = await submitFieldFix(submissionBody);
    } catch (submitErr) {
      const outcome = resolveFalconSubmissionOutcome(ff, fieldFixCode, { error: submitErr });
      if (!outcome.ok) throw submitErr;
      fieldFixCode = outcome.fieldFixCode;
      const externalId = outcome.externalId || ff?.falcon_external_id || null;
      const syncStatus = FALCON_SYNC_STATUS.success;
      await updateFalconSyncState(ff.id, {
        status: syncStatus,
        syncedAt: new Date(),
        externalId,
        fieldFixCode,
        errorMessage: null,
      });
      const historyAction = isResync ? 'falcon_resynced' : 'falcon_synced';
      await recordFalconHistory(ff.id, historyAction, {
        actingUser,
        remarks: `Field fix synced to Falcon (${fieldFixCode}${outcome.idempotent ? ', already existed in Falcon' : ''})`,
      });
      const fresh = await FieldFixModel.findById(ff.id);
      return {
        skipped: false,
        isResync,
        fieldFix: fresh,
        falcon: { fieldFixCode, externalId, status: syncStatus, idempotent: outcome.idempotent },
      };
    }

    const outcome = resolveFalconSubmissionOutcome(ff, fieldFixCode, { response: submissionRes });
    if (!outcome.ok) {
      const err = new Error(outcome.errors.join('; ') || 'Falcon submission failed');
      err.falconResponse = submissionRes;
      err.falconErrors = outcome.errors;
      throw err;
    }

    fieldFixCode = outcome.fieldFixCode;
    const externalId = outcome.externalId || ff?.falcon_external_id || null;
    const syncStatus = FALCON_SYNC_STATUS.success;

    await updateFalconSyncState(ff.id, {
      status: syncStatus,
      syncedAt: new Date(),
      externalId,
      fieldFixCode,
      errorMessage: null,
    });

    const historyAction = isResync ? 'falcon_resynced' : 'falcon_synced';
    const historyRemarks = isResync
      ? `Field fix re-synced to Falcon (${fieldFixCode}${externalId ? `, id ${externalId}` : ''})`
      : `Field fix synced to Falcon (${fieldFixCode}${externalId ? `, id ${externalId}` : ''})`;
    await recordFalconHistory(ff.id, historyAction, {
      actingUser,
      remarks: historyRemarks,
    });

    const fresh = await FieldFixModel.findById(ff.id);
    return {
      skipped: false,
      isResync,
      fieldFix: fresh,
      falcon: {
        submission: submissionRes,
        fieldFixCode,
        externalId,
        status: syncStatus,
      },
    };
  } catch (err) {
    log.error('Falcon sync failed', { fieldFixId: ff.id, err });
    const detail =
      Array.isArray(err.falconErrors) && err.falconErrors.length
        ? err.falconErrors.join('; ')
        : err.message || 'Falcon sync failed';
    await updateFalconSyncState(ff.id, {
      status: FALCON_SYNC_STATUS.failed,
      fieldFixCode: fieldFixCode || null,
      errorMessage: detail,
    });
    if (!err.falconErrors && err.falconResponse) {
      err.falconErrors = collectFalconErrors(err.falconResponse);
    }
    throw err;
  }
}

export async function syncFieldFixesToFalcon(fieldFixes, options = {}) {
  const results = [];
  for (const ff of fieldFixes) {
    results.push(await syncFieldFixToFalcon(ff, options));
  }
  return results;
}

/**
 * One Falcon API #1 submission per preview row (WSC × procedure).
 */
export async function syncFieldFixToFalconByPreviewRows(
  ff,
  previewRows = [],
  { actingUser = null, inline = {} } = {}
) {
  if (!ff?.id) {
    throw new Error('Field fix id is required for Falcon sync');
  }

  const rows = (Array.isArray(previewRows) ? previewRows : []).filter(
    (r) => r && (r.field_fix_code || r.wsc_code)
  );
  if (rows.length === 0) {
    return syncFieldFixToFalcon(ff, { actingUser, inline });
  }

  if (!falconApiEnabled()) {
    await updateFalconSyncState(ff.id, {
      status: FALCON_SYNC_STATUS.skipped,
      errorMessage: 'Falcon API disabled (set FALCON_API_ENABLED=true and credentials)',
    });
    return {
      skipped: true,
      reason: 'Falcon API not enabled',
    };
  }

  await updateFalconSyncState(ff.id, {
    status: FALCON_SYNC_STATUS.syncing,
    errorMessage: null,
  });

  const isResync = Boolean(
    ff?.falcon_field_fix_code ||
      ff?.falconFieldFixCode ||
      ff?.falcon_external_id ||
      ff?.falconExternalId ||
      ff?.falcon_synced_at ||
      ff?.falconSyncedAt ||
      (Array.isArray(ff?.falcon_submission_results) && ff.falcon_submission_results.length > 0)
  );

  const vins = await FieldFixModel.getVins(ff.id);
  const submissionResults = [];
  const errorLines = [];
  let successCount = 0;
  let failCount = 0;
  let firstExternalId = null;

  for (const row of rows) {
    const orderNo = Number(row.order_number);
    const wscCode = String(row.wsc_code || '').trim();
    const fieldFixCode = String(
      row.field_fix_code || buildFalconFieldFixCode(wscCode, orderNo)
    ).trim();

    const scopedVins = vins.filter(
      (v) =>
        String(v.resolved_wsc_code || '').trim() === wscCode &&
        Number(v.step_number) === orderNo
    );

    const scopedInline = {
      ...inline,
      fieldFixCode,
      field_fix_code: fieldFixCode,
      procedureStepNumber: orderNo,
      _previewWscCode: wscCode,
      _previewOrderNumber: orderNo,
    };

    try {
      const submissionBody = await buildFieldFixSubmissionRequest(ff, {
        actingUser,
        inline: scopedInline,
        includeChassis: false,
      });

      const accountingCheck = validateAccountingOrderForFalcon(submissionBody.accountingOrder);
      if (!accountingCheck.ok) {
        throw Object.assign(new Error(accountingCheck.message), {
          falconErrors: [accountingCheck.message],
        });
      }

      log.info('Falcon fieldFixSubmission (preview row)', {
        fieldFixId: ff.id,
        fieldFixCode,
        wscCode,
        orderNumber: orderNo,
        vinCount: scopedVins.length,
        isResync,
      });

      let submissionRes = null;
      try {
        submissionRes = await submitFieldFix(submissionBody);
      } catch (submitErr) {
        const outcome = resolveFalconSubmissionOutcome(ff, fieldFixCode, { error: submitErr });
        if (outcome.ok) {
          if (!firstExternalId && outcome.externalId) firstExternalId = outcome.externalId;
          submissionResults.push({
            field_fix_code: outcome.fieldFixCode,
            wsc_code: wscCode,
            order_number: orderNo,
            external_id: outcome.externalId,
            status: 'success',
            idempotent: Boolean(outcome.idempotent),
            vin_count: scopedVins.length,
          });
          successCount += 1;
          continue;
        }
        const detail =
          outcome.errors?.join('; ') ||
          submitErr.message ||
          'Falcon sync failed';
        submissionResults.push({
          field_fix_code: fieldFixCode,
          wsc_code: wscCode,
          order_number: orderNo,
          status: 'failed',
          errors: [detail],
          vin_count: scopedVins.length,
        });
        failCount += 1;
        errorLines.push(`${fieldFixCode}: ${detail}`);
        continue;
      }

      const outcome = resolveFalconSubmissionOutcome(ff, fieldFixCode, { response: submissionRes });
      if (!outcome.ok) {
        submissionResults.push({
          field_fix_code: fieldFixCode,
          wsc_code: wscCode,
          order_number: orderNo,
          status: 'failed',
          errors: outcome.errors,
          vin_count: scopedVins.length,
        });
        failCount += 1;
        errorLines.push(`${fieldFixCode}: ${(outcome.errors || []).join('; ')}`);
        continue;
      }

      if (!firstExternalId && outcome.externalId) firstExternalId = outcome.externalId;

      submissionResults.push({
        field_fix_code: outcome.fieldFixCode,
        wsc_code: wscCode,
        order_number: orderNo,
        external_id: outcome.externalId,
        status: 'success',
        idempotent: Boolean(outcome.idempotent),
        vin_count: scopedVins.length,
      });
      successCount += 1;
    } catch (err) {
      const outcome = resolveFalconSubmissionOutcome(ff, fieldFixCode, { error: err });
      if (outcome.ok) {
        if (!firstExternalId && outcome.externalId) firstExternalId = outcome.externalId;
        submissionResults.push({
          field_fix_code: outcome.fieldFixCode,
          wsc_code: wscCode,
          order_number: orderNo,
          external_id: outcome.externalId,
          status: 'success',
          idempotent: Boolean(outcome.idempotent),
          vin_count: scopedVins.length,
        });
        successCount += 1;
        continue;
      }
      const detail =
        outcome.errors?.join('; ') ||
        (Array.isArray(err.falconErrors) && err.falconErrors.length
          ? err.falconErrors.join('; ')
          : err.message || 'Falcon sync failed');
      submissionResults.push({
        field_fix_code: fieldFixCode,
        wsc_code: wscCode,
        order_number: orderNo,
        status: 'failed',
        errors: [detail],
        vin_count: scopedVins.length,
      });
      failCount += 1;
      errorLines.push(`${fieldFixCode}: ${detail}`);
    }
  }

  const successfulCodes = submissionResults
    .filter((r) => r.status === 'success')
    .map((r) => r.field_fix_code)
    .filter(Boolean);

  const aggregateStatus =
    successCount === 0
      ? FALCON_SYNC_STATUS.failed
      : failCount === 0
        ? FALCON_SYNC_STATUS.success
        : FALCON_SYNC_STATUS.partial;

  await updateFalconSyncState(ff.id, {
    status: aggregateStatus,
    syncedAt: successCount > 0 ? new Date() : null,
    externalId: firstExternalId,
    fieldFixCode: successfulCodes.length > 0 ? successfulCodes.join(', ') : null,
    submissionResults,
    errorMessage: errorLines.length > 0 ? errorLines.join('; ') : null,
  });

  const historyAction = isResync ? 'falcon_resynced' : 'falcon_synced';
  const historyRemarks =
    successCount === rows.length
      ? `Field fix synced to Falcon (${successfulCodes.join(', ')})`
      : `Falcon sync ${aggregateStatus}: ${successCount}/${rows.length} rows (${successfulCodes.join(', ') || 'none'})`;
  await recordFalconHistory(ff.id, historyAction, {
    actingUser,
    remarks: historyRemarks,
  });

  const fresh = await FieldFixModel.findById(ff.id);
  const resultPayload = {
    skipped: false,
    isResync,
    multiSubmit: true,
    fieldFix: fresh,
    falcon: {
      status: aggregateStatus,
      submissionResults,
      successCount,
      failCount,
      totalRows: rows.length,
      fieldFixCode: successfulCodes.join(', '),
      externalId: firstExternalId,
    },
    rows: submissionResults,
  };

  if (successCount === 0) {
    const err = new Error(errorLines.join('; ') || 'Falcon sync failed for all preview rows');
    err.falconErrors = errorLines;
    err.partialResult = resultPayload;
    throw err;
  }

  return resultPayload;
}

export function isFalconApiConfigured() {
  return falconApiEnabled();
}
