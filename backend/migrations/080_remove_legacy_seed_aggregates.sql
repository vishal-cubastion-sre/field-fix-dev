/*
 * Migration 080 — Remove legacy hard-coded seed rows from aggregates / sub_aggregates.
 *
 * Background:
 *   - Migration 001 inserts 10 hard-coded "starter" aggregates (Engine,
 *     Transmission, Brake System, …) and migration 002 adds sub_aggregates
 *     under them. These rows have master_aggregate_id = NULL, i.e. they
 *     are not linked to the canonical Master Model rows (gd_aggregate /
 *     gd_subaggregate) that the Master Model UI edits.
 *   - Migration 079 makes gd_aggregate / gd_subaggregate the source of
 *     truth and installs triggers that mirror them into the legacy tables.
 *   - During the Master-data sync phase of the legacy CSV import, the
 *     trigger tries to INSERT into `aggregates` rows whose names match
 *     the migration 001 seeds (e.g. "Engine"). Because aggregates.name
 *     has UNIQUE (aggregates_name_key), Postgres raises:
 *         duplicate key value violates unique constraint "aggregates_name_key"
 *     The entire phase aborts in a single transaction, so every later
 *     phase is shown as failed/skipped.
 *
 * Fix:
 *   1. Reconcile any unlinked legacy rows whose names DO match a Master
 *      Model row (this is the same logic migration 079 already runs;
 *      we repeat it here in case Master Model data was loaded between
 *      079 and now).
 *   2. NULL out field_fixes references that point at unlinked legacy
 *      rows (FK is nullable; phase 7 of the legacy import will re-link
 *      them by name when the CSVs are processed).
 *   3. Delete the remaining unlinked legacy aggregates / sub_aggregates.
 *      sub_aggregates.aggregate_id is ON DELETE CASCADE so deleting an
 *      aggregate automatically removes its sub_aggregates, but we delete
 *      sub_aggregates first to keep the order explicit.
 *
 * Idempotent: re-running this migration finds 0 unlinked rows and is a
 * no-op. Safe to run on dev / staging / prod.
 */

BEGIN;

-- 1) Late reconciliation in case gd_* tables have data already ---------------

UPDATE aggregates a
   SET master_aggregate_id = ga.aggregate_id,
       code = COALESCE(a.code, ga.aggregate_code)
  FROM gd_aggregate ga
 WHERE a.master_aggregate_id IS NULL
   AND lower(trim(a.name)) = lower(trim(ga.aggregate_name));

UPDATE sub_aggregates sa
   SET master_subaggregate_id = gsa.subaggregate_id,
       code = COALESCE(sa.code, gsa.subaggregate_code)
  FROM gd_subaggregate gsa
 WHERE sa.master_subaggregate_id IS NULL
   AND lower(trim(sa.name)) = lower(trim(gsa.subaggregate_name));

-- 2) Detach field_fixes that still point at unlinked legacy rows -------------

UPDATE field_fixes
   SET sub_aggregate_id = NULL
 WHERE sub_aggregate_id IN (
       SELECT id FROM sub_aggregates WHERE master_subaggregate_id IS NULL
 );

UPDATE field_fixes
   SET aggregate_id = NULL
 WHERE aggregate_id IN (
       SELECT id FROM aggregates WHERE master_aggregate_id IS NULL
 );

-- 3) Drop orphan legacy seeds ------------------------------------------------

DELETE FROM sub_aggregates WHERE master_subaggregate_id IS NULL;
DELETE FROM aggregates     WHERE master_aggregate_id    IS NULL;

COMMIT;
