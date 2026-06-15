import { randomUUID } from 'crypto';
import pool from '../config/database.js';
import { query } from '../config/database.js';
import { parseUuid } from '../utils/uuid.js';
import { FieldFixDocumentModel } from '../models/FieldFixDocumentModel.js';
import { FieldFixDocumentShareModel } from '../models/FieldFixDocumentShareModel.js';
function userHasRoleCode(user, code) {
  const roles = user?.roles || user?.role_codes || [];
  const list = Array.isArray(roles) ? roles : [];
  return list.some((r) => String(r?.code || r).toUpperCase() === String(code).toUpperCase());
}

async function getWscBucketIdsForRegion(fieldFixId, regionId) {
  const { rows } = await query(
    `
    SELECT DISTINCT c.wsc_market_bucket_id::text AS bucket_id
    FROM field_fix_vins fv
    LEFT JOIN vins vm ON UPPER(TRIM(vm.vin)) = UPPER(TRIM(fv.vin))
    LEFT JOIN countries c ON c.id = COALESCE(fv.country_id, vm.country_id)
    WHERE fv.field_fix_id = $1
      AND c.wsc_market_bucket_id IS NOT NULL
      AND COALESCE(fv.vin_region_id, c.region_id) = $2
    `,
    [fieldFixId, regionId],
  );
  return new Set(rows.map((r) => String(r.bucket_id)).filter(Boolean));
}

function docLabel(row) {
  const type = String(row.document_type || '');
  const labels = {
    cover_letter: 'Cover letter',
    work_order: 'Work order',
    vin_list: 'VIN list',
    qm_additional: 'QM additional',
    region_additional: 'Regional additional',
    other: 'Dealer document',
  };
  const base = labels[type] || type;
  if (row.wsc_bucket_id && row.bucket_code) {
    return `${base} (${row.bucket_code})`;
  }
  if (row.region_name) {
    return `${base} (${row.region_name})`;
  }
  return base;
}

function mapPickRow(row, source) {
  return {
    id: row.id,
    document_type: row.document_type,
    file_name: row.file_name,
    region_id: row.region_id || null,
    wsc_bucket_id: row.wsc_bucket_id || null,
    version: row.version || 1,
    source,
    label: docLabel(row),
    mime_type: row.mime_type || null,
    file_size: row.file_size || null,
    created_at: row.created_at,
  };
}

export class FieldFixDocumentShareService {
  /**
   * Documents CS may offer when releasing a region to RC (QM overlap + CS regional).
   */
  static async listPickListForCsToRc(fieldFixId, regionId) {
    const ffId = parseUuid(fieldFixId);
    const rid = parseUuid(regionId);
    if (!ffId || !rid) {
      const err = new Error('Invalid field fix or region id');
      err.statusCode = 400;
      throw err;
    }

    const bucketIds = await getWscBucketIdsForRegion(ffId, rid);
    const all = await FieldFixDocumentModel.listByFieldFix(ffId);
    const active = (all || []).filter((d) => (d.status || 'active') === 'active');
    const bucketIdList = [...bucketIds];
    let bucketNames = new Map();
    if (bucketIdList.length > 0) {
      const bucketRes = await query(
        `SELECT id::text, code FROM wsc_market_buckets WHERE id = ANY($1::uuid[])`,
        [bucketIdList],
      );
      bucketNames = new Map(bucketRes.rows.map((b) => [String(b.id), b.code]));
    }
    const withBucket = (d) => ({
      ...d,
      bucket_code: d.wsc_bucket_id ? bucketNames.get(String(d.wsc_bucket_id)) : null,
    });

    const csRegional = active.filter(
      (d) =>
        String(d.region_id) === String(rid) &&
        ['cover_letter', 'work_order', 'vin_list', 'region_additional'].includes(d.document_type),
    );

    const qmForRegion = active.map(withBucket).filter((d) => {
      if (d.document_type === 'qm_additional') return !d.region_id;
      if (!['cover_letter', 'work_order', 'vin_list'].includes(d.document_type)) return false;
      if (d.region_id) return false;
      if (!d.wsc_bucket_id) return true;
      return bucketIds.has(String(d.wsc_bucket_id));
    });

    const sharedIds = new Set(
      await FieldFixDocumentShareModel.listDocumentIdsByTarget(ffId, { regionId: rid, toRole: 'RC' }),
    );

    const items = [
      ...qmForRegion.map((r) => mapPickRow(r, 'QM')),
      ...csRegional.map((r) => mapPickRow(r, 'CS')),
    ];

    return {
      region_id: rid,
      items: items.map((it) => ({ ...it, selected: sharedIds.has(String(it.id)) })),
      default_selected_ids: items
        .filter((it) =>
          ['cover_letter', 'work_order', 'vin_list'].includes(it.document_type),
        )
        .map((it) => it.id),
    };
  }

  static async shareCsToRc(fieldFixId, regionId, documentIds, actingUser) {
    if (!userHasRoleCode(actingUser, 'CS_APPROVER') && !userHasRoleCode(actingUser, 'CS_HQ_USER')) {
      const err = new Error('Only CS users can share documents to RC');
      err.statusCode = 403;
      throw err;
    }

    const ffId = parseUuid(fieldFixId);
    const rid = parseUuid(regionId);
    if (!ffId || !rid) {
      const err = new Error('Invalid field fix or region id');
      err.statusCode = 400;
      throw err;
    }

    const ids = [...new Set((Array.isArray(documentIds) ? documentIds : []).map(String).filter(Boolean))];
    if (ids.length === 0) {
      const err = new Error('Select at least one document to share with RC');
      err.statusCode = 400;
      throw err;
    }

    const pick = await this.listPickListForCsToRc(ffId, rid);
    const allowed = new Set(pick.items.map((it) => String(it.id)));
    const invalid = ids.filter((id) => !allowed.has(id));
    if (invalid.length > 0) {
      const err = new Error('One or more documents are not eligible for this region');
      err.statusCode = 400;
      throw err;
    }

    const batchId = randomUUID();
    const userId = actingUser?.id ?? actingUser?.user_id ?? null;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await FieldFixDocumentShareModel.deleteForTarget(ffId, { regionId: rid, toRole: 'RC' }, client);
      await FieldFixDocumentShareModel.insertMany(
        ids.map((documentId) => ({
          field_fix_id: ffId,
          document_id: documentId,
          region_id: rid,
          from_role: 'CS',
          to_role: 'RC',
          batch_id: batchId,
          shared_by: userId,
        })),
        client,
      );
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }

    return {
      region_id: rid,
      document_ids: ids,
      batch_id: batchId,
    };
  }

  /**
   * RC: documents CS shared for released regions in scope (for GD cascade picker).
   */
  static async listPickListForRcToGd(fieldFixId, releasedRegionIds) {
    const ffId = parseUuid(fieldFixId);
    if (!ffId) {
      const err = new Error('Invalid field fix id');
      err.statusCode = 400;
      throw err;
    }

    const releasedIds = releasedRegionIds instanceof Set ? releasedRegionIds : new Set(releasedRegionIds || []);
    if (releasedIds.size === 0) {
      return { items: [], default_selected_ids: [] };
    }

    const all = await FieldFixDocumentModel.listByFieldFix(ffId);
    const active = (all || []).filter((d) => (d.status || 'active') === 'active');
    const gdShared = new Set(await FieldFixDocumentShareModel.listGdDocumentIds(ffId));

    const items = [];
    for (const regionId of releasedIds) {
      const docIds = await FieldFixDocumentShareModel.listDocumentIdsByTarget(ffId, {
        regionId,
        toRole: 'RC',
      });
      const useLegacyAll = docIds.length === 0;
      const regionDocs = useLegacyAll
        ? active.filter(
            (d) =>
              String(d.region_id) === String(regionId) &&
              ['cover_letter', 'work_order', 'vin_list', 'region_additional'].includes(d.document_type),
          )
        : active.filter((d) => docIds.includes(String(d.id)));

      for (const d of regionDocs) {
        items.push({
          ...mapPickRow(d, 'CS'),
          share_region_id: regionId,
          region_name: d.region_name || null,
          selected: gdShared.has(String(d.id)),
        });
      }
    }

    const otherDocs = active.filter((d) => d.document_type === 'other');
    for (const d of otherDocs) {
      items.push({
        ...mapPickRow(d, 'RC'),
        share_region_id: null,
        selected: gdShared.has(String(d.id)),
      });
    }

    return {
      items,
      default_selected_ids: items
        .filter((it) => it.source === 'CS' && ['cover_letter', 'work_order'].includes(it.document_type))
        .map((it) => it.id),
    };
  }

  static async shareRcToGd(fieldFixId, documentIds, actingUser, { countries = [], releasedRegionIds = null } = {}) {
    const ffId = parseUuid(fieldFixId);
    if (!ffId) {
      const err = new Error('Invalid field fix id');
      err.statusCode = 400;
      throw err;
    }

    const ids = [...new Set((Array.isArray(documentIds) ? documentIds : []).map(String).filter(Boolean))];
    const pick = await this.listPickListForRcToGd(ffId, releasedRegionIds || new Set());
    const allowed = new Set(pick.items.map((it) => String(it.id)));

    if (ids.length > 0) {
      const invalid = ids.filter((id) => !allowed.has(id));
      if (invalid.length > 0) {
        const err = new Error('One or more documents are not available to cascade to GD');
        err.statusCode = 400;
        throw err;
      }
    }

    const batchId = randomUUID();
    const userId = actingUser?.id ?? actingUser?.user_id ?? null;

    await FieldFixDocumentShareModel.deleteForTarget(ffId, { regionId: null, toRole: 'GD' });
    if (ids.length > 0) {
      await FieldFixDocumentShareModel.insertMany(
        ids.map((documentId) => {
          const meta = pick.items.find((it) => String(it.id) === documentId);
          return {
            field_fix_id: ffId,
            document_id: documentId,
            region_id: meta?.share_region_id || null,
            from_role: 'RC',
            to_role: 'GD',
            batch_id: batchId,
            shared_by: userId,
          };
        }),
      );
    }

    return { document_ids: ids, batch_id: batchId };
  }
}
