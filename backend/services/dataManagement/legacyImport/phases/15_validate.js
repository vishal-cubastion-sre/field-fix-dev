/*
 * Phase 15 — Validation report.
 *
 * Runs every check from the migration plan plus a few extras and
 * persists a single JSONB report against `legacy_migration_runs.validation_report`.
 *
 * Checks:
 *   1. Row-count parity — migrated field_fixes vs SERVICE_MEASURE,
 *      VINs vs SM_VIN_LIST, etc.
 *   2. Orphan VINs (field_fix_vins without a parent field_fix).
 *   3. Field fixes without a legacy xref entry.
 *   4. VINs without country_id.
 *   5. Demo-admin role linkage.
 *   6. WSC coverage (VINs missing resolved_wsc_code).
 *   7. Country-alias misses.
 *   8. Falcon match rate.
 *   9. Approval-history coverage (xref vs SM_APPROVED).
 *  10. Country-resolution sample for the operator.
 */

import pool from '../../../../config/database.js';
import { countCsvRows } from '../oracleCsv.js';

export default async function phase15_validate(ctx) {
  const { csvFiles, refs, state, runId, validationFlags } = ctx;
  await state.setPhaseTotal(10);

  const report = {};

  // 1. Row counts.
  let smCount = 0;
  let vinCount = 0;
  let falconCount = 0;
  if (csvFiles.SERVICE_MEASURE) smCount = await countCsvRows(csvFiles.SERVICE_MEASURE);
  if (csvFiles.SM_VIN_LIST) vinCount = await countCsvRows(csvFiles.SM_VIN_LIST);
  if (csvFiles.SM_FALCON_DATA) falconCount = await countCsvRows(csvFiles.SM_FALCON_DATA);

  const migrated = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM field_fixes
          WHERE id IN (SELECT target_pk::uuid FROM legacy_migration_xref
                        WHERE source_table = 'SERVICE_MEASURE' AND target_table = 'field_fixes')) AS field_fixes,
       (SELECT COUNT(*) FROM field_fix_vins
          WHERE id IN (SELECT target_pk::uuid FROM legacy_migration_xref
                        WHERE source_table = 'SM_VIN_LIST' AND target_table = 'field_fix_vins')) AS field_fix_vins,
       (SELECT COUNT(*) FROM field_fix_parts) AS field_fix_parts,
       (SELECT COUNT(*) FROM falcon_claim_sync_legacy WHERE migrated_run_id = $1) AS falcon_claim_sync_legacy,
       (SELECT COUNT(*) FROM field_fix_documents
          WHERE id IN (SELECT target_pk::uuid FROM legacy_migration_xref
                        WHERE source_table = 'SM_ATTACHMENTS' AND target_table = 'field_fix_documents')) AS field_fix_documents,
       (SELECT COUNT(*) FROM field_fix_approval_history
          WHERE id IN (SELECT target_pk::uuid FROM legacy_migration_xref
                        WHERE source_table = 'SM_APPROVED' AND target_table = 'field_fix_approval_history'))
          AS approval_history,
       (SELECT COUNT(*) FROM field_fix_region_releases) AS region_releases`,
    [runId]
  );
  report.row_counts = {
    source: {
      service_measure: smCount,
      sm_vin_list: vinCount,
      sm_falcon_data: falconCount,
    },
    migrated: migrated.rows[0],
  };
  await state.bumpPhaseProgress(1);

  // 2. Orphan VINs.
  const orphanVins = await pool.query(
    `SELECT COUNT(*)::int AS n
       FROM field_fix_vins fv
       LEFT JOIN field_fixes ff ON ff.id = fv.field_fix_id
      WHERE ff.id IS NULL`
  );
  report.orphan_field_fix_vins = orphanVins.rows[0].n;
  await state.bumpPhaseProgress(1);

  // 3. Field fixes without xref.
  const ffNoXref = await pool.query(
    `SELECT COUNT(*)::int AS n
       FROM field_fixes ff
       LEFT JOIN legacy_migration_xref x
         ON x.target_table = 'field_fixes'
        AND x.target_pk = ff.id::text
      WHERE x.id IS NULL`
  );
  report.field_fixes_without_legacy_xref = ffNoXref.rows[0].n;
  await state.bumpPhaseProgress(1);

  // 4. VINs without country_id.
  const vinsNoCountry = await pool.query(
    `SELECT COUNT(*)::int AS n FROM field_fix_vins WHERE country_id IS NULL`
  );
  report.field_fix_vins_without_country_id = vinsNoCountry.rows[0].n;
  await state.bumpPhaseProgress(1);

  // 5. Demo-admin role linkage.
  const demoAdminRoles = await pool.query(
    `SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = $1`,
    [ctx.demoAdminUserId]
  );
  report.demo_admin = {
    user_id: ctx.demoAdminUserId,
    roles: demoAdminRoles.rows.map((r) => r.code),
  };
  await state.bumpPhaseProgress(1);

  // 6. WSC coverage.
  const wscCoverage = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE resolved_wsc_code IS NULL)::int AS missing,
            COUNT(*)::int AS total
       FROM field_fix_vins`
  );
  report.wsc_coverage = wscCoverage.rows[0];
  await state.bumpPhaseProgress(1);

  // 7. Country alias misses (from in-memory resolver).
  report.unresolved_country_names = [
    ...new Set([
      ...refs.countryAlias.getMisses(),
      ...validationFlags.unresolved_country_names,
    ]),
  ].sort();
  await state.bumpPhaseProgress(1);

  // 8. Falcon match rate.
  const falconMatch = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE matched_field_fix_vin_id IS NOT NULL)::int AS matched,
            COUNT(*)::int AS total
       FROM falcon_claim_sync_legacy WHERE migrated_run_id = $1`,
    [runId]
  );
  const fm = falconMatch.rows[0];
  report.falcon_match_rate = {
    matched: fm.matched,
    total: fm.total,
    percentage: fm.total > 0 ? Math.round((fm.matched / fm.total) * 10000) / 100 : null,
  };
  await state.bumpPhaseProgress(1);

  // 9. Approval-history coverage.
  const apprCov = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM legacy_migration_xref
          WHERE source_table = 'SM_APPROVED' AND target_table = 'field_fix_approval_history')::int AS migrated,
       (SELECT COUNT(*) FROM field_fix_approval_history)::int AS total`
  );
  report.approval_history_coverage = apprCov.rows[0];
  await state.bumpPhaseProgress(1);

  // 10. Status flag distribution.
  const statusDist = await pool.query(
    `SELECT status, COUNT(*)::int AS n
       FROM field_fixes
       JOIN legacy_migration_xref x ON x.target_table = 'field_fixes' AND x.target_pk = field_fixes.id::text
       GROUP BY status ORDER BY status`
  );
  report.field_fix_status_distribution = statusDist.rows;
  report.status_flag_counts = {
    ambiguous_pending_status: validationFlags.ambiguous_pending_status || 0,
    missing_pending_status: validationFlags.missing_pending_status || 0,
    unmapped_pending_status: validationFlags.unmapped_pending_status || 0,
  };
  await state.bumpPhaseProgress(1);

  // Persist + return.
  await state.setValidationReport(report);
  await state.setPhaseSummary({
    field_fixes_migrated: migrated.rows[0].field_fixes,
    field_fix_vins_migrated: migrated.rows[0].field_fix_vins,
    falcon_match_rate: report.falcon_match_rate,
    unresolved_country_names_count: report.unresolved_country_names.length,
  });
}
