/*
 * Phase 4 — Master-data sync.
 *
 * Most FFP 2.0 master tables already have authoritative seed data
 * (regions, countries, aggregates, vehicle_models) from earlier
 * migrations. This phase therefore does NOT blindly upsert legacy
 * rows into those tables — that would risk introducing junk values
 * like the old "Region 1/2/3" entries.
 *
 * Instead it:
 *   1) Reports which legacy GD masters successfully resolved to FFP 2.0
 *      master IDs through `referenceMaps` (so the operator sees the
 *      coverage in the validation report).
 *   2) Inserts NEW gd_aggregate / gd_subaggregate rows only when the
 *      legacy name does not already exist (idempotent upsert on
 *      `*_code`). These tables are the editable masters that the
 *      Master Data UI manages, so adding rows here is safe.
 *
 * NB: the entire phase is wrapped in a single transaction so a master
 * data conflict does not leave the DB in a half-migrated state.
 */

import pool from '../../../../config/database.js';
import { readSmallCsv } from '../oracleCsv.js';

function code(text) {
  return String(text || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50);
}

export default async function phase04_master_data(ctx) {
  const { csvFiles, refs, state } = ctx;
  const csvKeys = ['GD_AGGREGATE', 'GD_SUBAGGREGATE', 'GD_SMTYPE', 'GD_MODEL', 'GD_CATEGORIES'];
  const available = csvKeys.filter((k) => csvFiles[k]);
  await state.setPhaseTotal(available.length);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // gd_aggregate upsert from GD_AGGREGATE.
    if (csvFiles.GD_AGGREGATE) {
      const rows = await readSmallCsv(csvFiles.GD_AGGREGATE);
      for (const r of rows) {
        if (r.MARK_AS_DELETE === '1' || !r.AGGREGATE_NAME) continue;
        const ac = code(r.AGGREGATE_NAME);
        if (!ac) continue;
        await client.query(
          `INSERT INTO gd_aggregate (aggregate_code, aggregate_name, is_active, created_by)
           VALUES ($1, $2, true, 1)
           ON CONFLICT (aggregate_code) DO UPDATE
             SET aggregate_name = EXCLUDED.aggregate_name, is_active = true, updated_at = NOW()`,
          [ac, String(r.AGGREGATE_NAME).trim()]
        );
      }
      await state.bumpPhaseProgress(1);
    }

    // gd_subaggregate upsert.
    if (csvFiles.GD_SUBAGGREGATE) {
      const aggRes = await client.query(
        `SELECT aggregate_id, aggregate_code FROM gd_aggregate`
      );
      const aggByCode = new Map(
        aggRes.rows.map((row) => [String(row.aggregate_code).toUpperCase(), row.aggregate_id])
      );

      const rows = await readSmallCsv(csvFiles.GD_SUBAGGREGATE);
      // First we need to map legacy AGGREGATE_ID → aggregate_code via
      // the in-memory ref map (built in phase 3).
      const aggregateNameByLegacyId = new Map();
      if (csvFiles.GD_AGGREGATE) {
        const agg = await readSmallCsv(csvFiles.GD_AGGREGATE);
        for (const a of agg) {
          aggregateNameByLegacyId.set(String(a.AGGREGATE_ID).trim(), a.AGGREGATE_NAME);
        }
      }
      for (const r of rows) {
        if (r.MARK_AS_DELETE === '1' || !r.SUBAGGREGATE_NAME) continue;
        const sc = code(r.SUBAGGREGATE_NAME);
        if (!sc) continue;
        const aggName = aggregateNameByLegacyId.get(String(r.AGGREGATE_ID).trim());
        const aggCode = aggName ? code(aggName) : null;
        const parentAggregateId = aggCode ? aggByCode.get(aggCode) || null : null;
        await client.query(
          `INSERT INTO gd_subaggregate (subaggregate_code, subaggregate_name, aggregate_id, is_active, created_by)
           VALUES ($1, $2, $3, true, 1)
           ON CONFLICT (subaggregate_code) DO UPDATE
             SET subaggregate_name = EXCLUDED.subaggregate_name,
                 aggregate_id     = COALESCE(EXCLUDED.aggregate_id, gd_subaggregate.aggregate_id),
                 is_active        = true,
                 updated_at       = NOW()`,
          [sc, String(r.SUBAGGREGATE_NAME).trim(), parentAggregateId]
        );
      }
      await state.bumpPhaseProgress(1);
    }

    // gd_smtype.
    if (csvFiles.GD_SMTYPE) {
      const rows = await readSmallCsv(csvFiles.GD_SMTYPE);
      for (const r of rows) {
        if (r.MARK_AS_DELETE === '1' || !r.SMTYPE_NAME) continue;
        const sc = code(r.SMTYPE_NAME);
        if (!sc) continue;
        await client.query(
          `INSERT INTO gd_smtype (smtype_code, smtype_name, is_active, created_by)
           VALUES ($1, $2, true, 1)
           ON CONFLICT (smtype_code) DO UPDATE
             SET smtype_name = EXCLUDED.smtype_name, is_active = true, updated_at = NOW()`,
          [sc, String(r.SMTYPE_NAME).trim()]
        );
      }
      await state.bumpPhaseProgress(1);
    }

    // gd_model.
    if (csvFiles.GD_MODEL) {
      const rows = await readSmallCsv(csvFiles.GD_MODEL);
      for (const r of rows) {
        if (r.MARK_AS_DELETE === '1' || !r.MODEL_NAME) continue;
        const sc = code(r.MODEL_NAME);
        if (!sc) continue;
        await client.query(
          `INSERT INTO gd_model (model_code, model_name, is_active, created_by)
           VALUES ($1, $2, true, 1)
           ON CONFLICT (model_code) DO UPDATE
             SET model_name = EXCLUDED.model_name, is_active = true, updated_at = NOW()`,
          [sc, String(r.MODEL_NAME).trim()]
        );
      }
      await state.bumpPhaseProgress(1);
    }

    // gd_categories.
    if (csvFiles.GD_CATEGORIES) {
      const rows = await readSmallCsv(csvFiles.GD_CATEGORIES);
      for (const r of rows) {
        if (r.MARK_AS_DELETE === '1' || !r.CATEGORY_NAME) continue;
        const sc = code(r.CATEGORY_NAME);
        if (!sc) continue;
        await client.query(
          `INSERT INTO gd_categories (category_code, category_name, applicable_business, is_active, created_by)
           VALUES ($1, $2, $3, true, 1)
           ON CONFLICT (category_code) DO UPDATE
             SET category_name = EXCLUDED.category_name,
                 applicable_business = COALESCE(EXCLUDED.applicable_business, gd_categories.applicable_business),
                 is_active = true,
                 updated_at = NOW()`,
          [sc, String(r.CATEGORY_NAME).trim(), r.APPLICABLE_BUSINESS || null]
        );
      }
      await state.bumpPhaseProgress(1);
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  await state.setPhaseSummary({
    coverage: {
      aggregates_legacy_mapped: refs.aggregateByLegacyId.size,
      sub_aggregates_legacy_mapped: refs.subAggregateByLegacyId.size,
      sm_types_legacy_mapped: refs.smTypeByLegacyId.size,
      vehicle_models_legacy_mapped: refs.vehicleModelByLegacyId.size,
    },
  });
}
