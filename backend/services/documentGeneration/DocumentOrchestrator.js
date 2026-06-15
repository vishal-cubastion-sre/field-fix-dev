/**
 * DocumentOrchestrator — public entry point for field-fix document generation.
 *
 * Responsibilities:
 *   - For QM flow: one field-level cover letter; work orders / VIN lists per WSC bucket
 *   - For CS flow: loop per region (from RegionWscRuleEngine.resolveCsScopes)
 *   - Per scope: resolve the right template (TemplateResolver), build the doc
 *     context (buildFieldFixDocumentContext) with the appropriate filter,
 *     render via TemplateRenderer, persist via GeneratedDocumentService.
 *   - Falls back to legacy programmatic OOXML renderer (renderCoverLetterDocx)
 *     ONLY when no template_master row exists for the scope AND env flag
 *     FIELD_FIX_DOC_GEN_LEGACY=true (rollback safety net).
 *
 * The orchestrator is concurrency-safe per (field_fix, scope) via a Postgres
 * advisory transaction lock so concurrent regenerate calls serialize.
 */

import pool from '../../config/database.js';
import { buildFieldFixDocumentContext } from './fieldFixDocumentContext.js';
import { resolveQmScopes, resolveCsScopes } from './RegionWscRuleEngine.js';
import { resolveTemplate } from './TemplateResolver.js';
import { renderTemplate } from './TemplateRenderer.js';
import { persistGeneratedDocument, findActiveDocument } from './GeneratedDocumentService.js';
import { renderCoverLetterDocx } from './renderCoverLetterDocx.js';
import { renderWorkOrderXlsx } from './renderWorkOrderXlsx.js';
import { FieldFixModel } from '../../models/FieldFixModel.js';
import { SignatureService } from '../SignatureService.js';

const LEGACY_ENABLED = String(process.env.FIELD_FIX_DOC_GEN_LEGACY || 'true').toLowerCase() === 'true';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function mimeForType(t) {
  if (t === 'cover_letter') return DOCX_MIME;
  if (t === 'work_order' || t === 'vin_list') return XLSX_MIME;
  return 'application/octet-stream';
}

function hashForLock(s) {
  // Lightweight stable 31-bit hash for pg_advisory_xact_lock.
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return h;
}

/**
 * Acquire a Postgres advisory transaction lock keyed by (ffId + scopeKey).
 * Released automatically at commit/rollback. Used to serialise concurrent
 * regeneration attempts on the same scope.
 */
async function withScopeLock(client, fieldFixId, scopeKey, fn) {
  const key = hashForLock(`${fieldFixId}::${scopeKey}`);
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock($1)', [key]);
  try {
    const result = await fn();
    await client.query('COMMIT');
    return result;
  } catch (e) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore
    }
    throw e;
  }
}

/**
 * @param {string} fieldFixId
 * @returns {Promise<object>} field_fix row
 */
async function loadFieldFix(fieldFixId) {
  const ff = await FieldFixModel.findById(fieldFixId);
  if (!ff) {
    const e = new Error('Field fix not found');
    e.status = 404;
    throw e;
  }
  return ff;
}

/**
 * Flag the context so the renderer swaps the CS cover-letter's baked-in sample
 * signature with the CS Approver's uploaded one (CS_APPROVER slot only).
 * Empty string => renderer blanks the sample signature.
 */
export function applyCsCoverLetterSignature(ctx, isCs, documentType) {
  if (!isCs || documentType !== 'cover_letter') return;
  const s = (ctx && ctx.signatures) || {};
  ctx.__cs_cover_letter = true;
  ctx.__cs_signature_b64 = (s.CS_APPROVER && s.CS_APPROVER.image_b64) || '';
}

/**
 * Render + persist a single (scope x documentType) combination.
 * Internal helper.
 */
function isQmFieldLevelDoc(documentType) {
  // QM cover letter, work order, and VIN list are one combined file per field fix
  // (all VIN regions / work_order_blocks). Per-bucket splits are opt-in via wsc_bucket_id.
  return documentType === 'cover_letter' || documentType === 'work_order' || documentType === 'vin_list';
}

function scopeLookupIds(flow, documentType, scope) {
  if (flow === 'CS') {
    return { regionId: scope.regionId || null, wscBucketId: null };
  }
  if (isQmFieldLevelDoc(documentType)) {
    return { regionId: null, wscBucketId: null };
  }
  return { regionId: null, wscBucketId: scope.wscBucketId || null };
}

async function renderAndPersistOne({
  fieldFixId,
  ff,
  flow,
  documentType,
  scope, // { regionId?, regionCode?, regionName?, wscBucketId?, bucketCode?, bucketName? }
  actorUser,
  remarks,
  includeVinList = false,
  includeMarketName = false,
}) {
  const isCs = flow === 'CS';
  const isQmGlobal = flow === 'QM' && isQmFieldLevelDoc(documentType);
  const signatures = await SignatureService.getSignaturesForContext(fieldFixId);
  const ctxOptions = isCs
    ? { regionId: scope.regionId || null, signatures, includeVinList, includeMarketName }
    : isQmGlobal
      ? { signatures }
      : {
          wscBucketId: scope.wscBucketId || null,
          wscBucketCode: scope.bucketCode || null,
          wscBucketName: scope.bucketName || null,
          signatures,
        };

  const ctx = await buildFieldFixDocumentContext(fieldFixId, ctxOptions);
  applyCsCoverLetterSignature(ctx, isCs, documentType);

  // Template resolution
  const resolved = await resolveTemplate({
    flow,
    documentType,
    regionId: isCs ? scope.regionId : null,
    campaignType: ff.campaign_type,
  });

  let buffer;
  let templateMasterId = null;
  let mimeType = mimeForType(documentType);

  if (resolved) {
    templateMasterId = resolved.template.id;
    mimeType = resolved.template.mime_type || mimeType;
    buffer = await renderTemplate(resolved.template, resolved.buffer, ctx);
  } else if (LEGACY_ENABLED) {
    // Legacy fallback: programmatic OOXML renderers.
    if (documentType === 'cover_letter') {
      buffer = renderCoverLetterDocx(ctx);
    } else if (documentType === 'work_order') {
      // Legacy work order requires a template buffer; if we have none, throw a meaningful error.
      throw new Error(
        `No active template_master row for flow=${flow} document_type=work_order. ` +
          `Upload a template via Templates admin or disable FIELD_FIX_DOC_GEN_LEGACY.`,
      );
    } else if (documentType === 'vin_list') {
      throw new Error(
        `vin_list generation now requires a template_master row. Upload an XLSX template.`,
      );
    } else {
      throw new Error(`Unsupported documentType: ${documentType}`);
    }
  } else {
    const e = new Error(
      `No active template configured for flow=${flow} document_type=${documentType}` +
        (isCs && scope.regionCode ? ` region=${scope.regionCode}` : '') +
        (!isCs && scope.bucketCode ? ` bucket=${scope.bucketCode}` : ''),
    );
    e.code = 'TEMPLATE_NOT_FOUND';
    throw e;
  }

  const codeSuffix = ff.ff_qm_code_number || ff.cft_number || 'Draft';
  const baseSegment = isCs
    ? `${documentType}_${scope.regionCode || 'region'}_${codeSuffix}`
    : isQmGlobal
      ? `${documentType}_${codeSuffix}`
      : `${documentType}_${scope.bucketCode || 'all'}_${codeSuffix}`;

  const { document, isRegeneration } = await persistGeneratedDocument({
    fieldFixId,
    documentType,
    scope: flow,
    regionId: isCs ? scope.regionId : null,
    regionCode: isCs ? scope.regionCode : null,
    wscBucketId: !isCs && !isQmGlobal ? scope.wscBucketId : null,
    wscBucketCode: !isCs && !isQmGlobal ? scope.bucketCode : null,
    buffer,
    mimeType,
    downloadBaseName: baseSegment,
    templateMasterId,
    actorUserId: actorUser?.id || null,
    actorUser,
    remarks,
  });

  return { document, isRegeneration, scope, documentType };
}

/**
 * Render a document for inline preview without reading or writing persisted rows.
 * Always uses the active template_master row and current field-fix data.
 */
export async function renderDraft({
  fieldFixId,
  documentType,
  flow,
  regionId,
  wscBucketId,
  includeVinList = false,
  includeMarketName = false,
}) {
  const ff = await loadFieldFix(fieldFixId);
  const isCs = flow === 'CS';

  let scope;
  if (isCs) {
    const csScopes = await resolveCsScopes(fieldFixId, { regionId: regionId || null });
    if (csScopes.length === 0) {
      const e = new Error(
        regionId
          ? `No VINs found for region ${regionId} on this field fix`
          : 'No CS regions resolved from VINs on this field fix',
      );
      e.status = 422;
      throw e;
    }
    const s = csScopes[0];
    scope = {
      regionId: s.region_id,
      regionCode: s.region_code,
      regionName: s.region_name,
    };
  } else if (flow === 'QM' && isQmFieldLevelDoc(documentType)) {
    scope = {};
  } else {
    let qmScopes = await resolveQmScopes(fieldFixId);
    if (wscBucketId) {
      qmScopes = qmScopes.filter((sc) => String(sc.wsc_bucket_id) === String(wscBucketId));
    }
    if (qmScopes.length === 0) {
      const e = new Error('No WSC buckets resolved from VINs on this field fix');
      e.status = 422;
      throw e;
    }
    const s = qmScopes[0];
    scope = {
      wscBucketId: s.wsc_bucket_id,
      bucketCode: s.bucket_code,
      bucketName: s.bucket_name,
    };
  }

  const isQmGlobal = flow === 'QM' && documentType === 'cover_letter';
  const signatures = await SignatureService.getSignaturesForContext(fieldFixId);
  const ctxOptions = isCs
    ? { regionId: scope.regionId || null, signatures, includeVinList, includeMarketName }
    : isQmGlobal
      ? { signatures }
      : {
          wscBucketId: scope.wscBucketId || null,
          wscBucketCode: scope.bucketCode || null,
          wscBucketName: scope.bucketName || null,
          signatures,
        };

  const ctx = await buildFieldFixDocumentContext(fieldFixId, ctxOptions);
  applyCsCoverLetterSignature(ctx, isCs, documentType);
  const resolved = await resolveTemplate({
    flow,
    documentType,
    regionId: isCs ? scope.regionId : null,
    campaignType: ff.campaign_type,
  });

  if (resolved) {
    const buffer = await renderTemplate(resolved.template, resolved.buffer, ctx);
    return {
      buffer,
      mimeType: resolved.template.mime_type || mimeForType(documentType),
      fileName: `${documentType}_preview.${documentType === 'cover_letter' ? 'docx' : 'xlsx'}`,
    };
  }

  if (LEGACY_ENABLED && documentType === 'cover_letter') {
    return {
      buffer: renderCoverLetterDocx(ctx),
      mimeType: DOCX_MIME,
      fileName: 'cover_letter_preview.docx',
    };
  }

  const e = new Error(
    `No active template configured for flow=${flow} document_type=${documentType}`,
  );
  e.code = 'TEMPLATE_NOT_FOUND';
  throw e;
}

/**
 * Generate one or more document types for one or more scopes.
 *
 * @param {{
 *   fieldFixId: string,
 *   flow: 'QM'|'CS',
 *   documentTypes: Array<'cover_letter'|'work_order'|'vin_list'>,
 *   regionId?: string|null,             // CS only - single region; omit to generate for all CS regions
 *   wscBucketId?: string|null,          // QM only - single bucket; omit to generate for all WSC buckets
 *   regenerate?: boolean,
 *   actorUser?: object|null,
 *   remarks?: string|null,
 *   includeVinList?: boolean,          // CS cover letter: render the VIN table when true
 *   includeMarketName?: boolean,       // CS cover letter: market-name preference
 * }} args
 * @returns {Promise<{ documents: object[], isRegeneration: boolean }>}
 */
export async function generate(args) {
  const {
    fieldFixId,
    flow,
    documentTypes,
    regionId,
    wscBucketId,
    regenerate,
    actorUser,
    remarks,
    includeVinList = false,
    includeMarketName = false,
  } = args;

  if (!fieldFixId) throw new Error('generate: fieldFixId required');
  if (flow !== 'QM' && flow !== 'CS') throw new Error("generate: flow must be 'QM' or 'CS'");
  const types = (Array.isArray(documentTypes) ? documentTypes : []).filter(Boolean);
  if (types.length === 0) throw new Error('generate: documentTypes required');

  const ff = await loadFieldFix(fieldFixId);

  const qmGlobalTypes = flow === 'QM' ? types.filter(isQmFieldLevelDoc) : [];
  const scopedTypes = flow === 'QM' ? types.filter((t) => !isQmFieldLevelDoc(t)) : types;

  const results = [];

  async function runOne(scope, docType) {
    const client = await pool.connect();
    try {
      const lookup = scopeLookupIds(flow, docType, scope);
      const result = await withScopeLock(
        client,
        fieldFixId,
        `${scope.scopeKey}:${docType}`,
        async () => {
          if (!regenerate) {
            const existing = await findActiveDocument({
              fieldFixId,
              documentType: docType,
              regionId: lookup.regionId,
              wscBucketId: lookup.wscBucketId,
            });
            if (existing) {
              return { document: existing, isRegeneration: false, scope, documentType: docType };
            }
          }
          return renderAndPersistOne({
            fieldFixId,
            ff,
            flow,
            documentType: docType,
            scope,
            actorUser,
            remarks,
            includeVinList,
            includeMarketName,
          });
        },
      );
      results.push(result);
    } finally {
      client.release();
    }
  }

  if (qmGlobalTypes.length > 0) {
    const globalScope = { scopeKey: 'qm:global' };
    for (const docType of qmGlobalTypes) {
      await runOne(globalScope, docType);
    }
  }

  if (scopedTypes.length > 0) {
    /** @type {Array<{ regionId?: string, regionCode?: string, regionName?: string, wscBucketId?: string, bucketCode?: string, bucketName?: string, scopeKey: string }>} */
    let scopes;
    if (flow === 'CS') {
      const csScopes = await resolveCsScopes(fieldFixId, { regionId: regionId || null });
      if (csScopes.length === 0) {
        const e = new Error(
          regionId
            ? `No VINs found for region ${regionId} on this field fix`
            : 'No CS regions resolved from VINs on this field fix',
        );
        e.status = 422;
        throw e;
      }
      scopes = csScopes.map((s) => ({
        regionId: s.region_id,
        regionCode: s.region_code,
        regionName: s.region_name,
        scopeKey: `cs:${s.region_id}`,
      }));
    } else {
      let qmScopes = await resolveQmScopes(fieldFixId);
      if (wscBucketId) {
        qmScopes = qmScopes.filter((s) => String(s.wsc_bucket_id) === String(wscBucketId));
      }
      if (qmScopes.length === 0) {
        const e = new Error('No WSC buckets resolved from VINs on this field fix');
        e.status = 422;
        throw e;
      }
      scopes = qmScopes.map((s) => ({
        wscBucketId: s.wsc_bucket_id,
        bucketCode: s.bucket_code,
        bucketName: s.bucket_name,
        scopeKey: `qm:${s.wsc_bucket_id}`,
      }));
    }

    for (const scope of scopes) {
      for (const docType of scopedTypes) {
        await runOne(scope, docType);
      }
    }
  }

  return {
    documents: results.map((r) => r.document),
    isRegeneration: results.some((r) => r.isRegeneration),
    details: results.map((r) => ({
      document_id: r.document.id,
      document_type: r.documentType,
      scope: flow,
      region_id: r.scope.regionId || null,
      region_code: r.scope.regionCode || null,
      wsc_bucket_id: r.scope.wscBucketId || null,
      wsc_bucket_code: r.scope.bucketCode || null,
      version: r.document.version,
      file_name: r.document.file_name,
      is_regeneration: r.isRegeneration,
    })),
  };
}

/**
 * Fetch-or-generate: returns the active row when present (no new render);
 * otherwise generates one.
 *
 * Used by the legacy download endpoint so existing GET clients keep working.
 */
export async function fetchOrGenerate(args) {
  const {
    fieldFixId,
    documentType,
    flow,
    regionId,
    wscBucketId,
    actorUser,
  } = args;

  // 1. Look for a matching active row by scope (region_id and/or wsc_bucket_id).
  const scopedWsc =
    flow === 'QM' && !isQmFieldLevelDoc(documentType) ? wscBucketId : null;
  const existing = await findActiveDocument({
    fieldFixId,
    documentType,
    regionId: flow === 'CS' ? regionId : null,
    wscBucketId: scopedWsc,
  });
  if (existing) {
    return { document: existing, generated: false };
  }

  // 2. Nothing on file -> generate (covers all scopes when wsc/region not provided).
  const res = await generate({
    fieldFixId,
    flow,
    documentTypes: [documentType],
    regionId: flow === 'CS' ? regionId : null,
    wscBucketId: scopedWsc,
    actorUser,
    regenerate: false,
  });
  return { document: res.documents[0], generated: true };
}

export default { generate, fetchOrGenerate, renderDraft };
