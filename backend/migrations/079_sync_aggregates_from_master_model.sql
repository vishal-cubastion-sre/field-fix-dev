/*
  Migration 079 — make Master Model the source of truth for aggregates / sub-aggregates.

  Background:
    - The Manage Masters UI ("Master Model") edits `gd_aggregate` and
      `gd_subaggregate` (BIGSERIAL ids, with code + name).
    - However, the Field Fix creation form's aggregate / sub-aggregate
      dropdowns are sourced from the legacy `aggregates` / `sub_aggregates`
      tables (UUID ids), which is also where `field_fixes.aggregate_id` /
      `sub_aggregate_id` FK to.
    - Result: anything edited in Master Model never reached the dropdowns,
      and the existing `/api/master/aggregates` query was actually broken
      (it referenced `aggregates.code` which doesn't exist).

  Strategy (preserves all existing FK relationships):
    - Treat `gd_aggregate` / `gd_subaggregate` as the canonical source.
    - Forward-project them into `aggregates` / `sub_aggregates` so the
      legacy tables become a synced mirror.
    - Add `code` and `is_active` columns + a `master_*_id` linkage column
      to legacy tables so we can reconcile cleanly.
    - One-time backfill: link existing legacy rows to Master Model rows by
      name (case-insensitive); upsert any Master Model rows that don't
      have a legacy twin yet.
    - Triggers on `gd_aggregate` / `gd_subaggregate` keep the mirror in
      sync for every future Manage Masters edit.

  Note: we never DELETE from legacy on Master Model delete — existing
  field_fixes may reference those rows. Instead we flip `is_active = false`,
  and the dropdown query filters them out.
*/

-- 1) Widen legacy `aggregates` schema -----------------------------------------
ALTER TABLE aggregates
  ADD COLUMN IF NOT EXISTS code VARCHAR(64);
ALTER TABLE aggregates
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE aggregates
  ADD COLUMN IF NOT EXISTS master_aggregate_id BIGINT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_aggregates_master_aggregate_id
  ON aggregates(master_aggregate_id)
  WHERE master_aggregate_id IS NOT NULL;

-- 2) Widen legacy `sub_aggregates` schema -------------------------------------
ALTER TABLE sub_aggregates
  ADD COLUMN IF NOT EXISTS code VARCHAR(64);
ALTER TABLE sub_aggregates
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE sub_aggregates
  ADD COLUMN IF NOT EXISTS master_subaggregate_id BIGINT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_sub_aggregates_master_subaggregate_id
  ON sub_aggregates(master_subaggregate_id)
  WHERE master_subaggregate_id IS NOT NULL;

-- 3) Reconcile existing legacy rows to Master Model rows by name --------------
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

-- 4) Backfill `code` for legacy rows still missing one ------------------------
--     Derive a code from the name (slug-style) so the dropdown can show one.
UPDATE aggregates
   SET code = upper(regexp_replace(name, '[^A-Za-z0-9]+', '_', 'g'))
 WHERE code IS NULL OR code = '';

UPDATE sub_aggregates
   SET code = upper(regexp_replace(name, '[^A-Za-z0-9]+', '_', 'g'))
 WHERE code IS NULL OR code = '';

-- 5) Sync function: Master Model → legacy -------------------------------------
CREATE OR REPLACE FUNCTION sync_aggregates_from_master_model()
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
  -- Aggregates: insert any active Master Model row not yet linked.
  INSERT INTO aggregates (name, description, code, is_active, master_aggregate_id)
  SELECT ga.aggregate_name,
         NULL::text,
         ga.aggregate_code,
         COALESCE(ga.is_active, TRUE),
         ga.aggregate_id
    FROM gd_aggregate ga
   WHERE NOT EXISTS (
           SELECT 1 FROM aggregates a WHERE a.master_aggregate_id = ga.aggregate_id
         );

  -- Aggregates: update linked rows to reflect Master Model edits.
  UPDATE aggregates a
     SET name = ga.aggregate_name,
         code = ga.aggregate_code,
         is_active = COALESCE(ga.is_active, TRUE),
         updated_at = NOW()
    FROM gd_aggregate ga
   WHERE a.master_aggregate_id = ga.aggregate_id
     AND ( a.name      IS DISTINCT FROM ga.aggregate_name
        OR a.code      IS DISTINCT FROM ga.aggregate_code
        OR a.is_active IS DISTINCT FROM COALESCE(ga.is_active, TRUE) );

  -- Sub-aggregates: insert any active Master Model row not yet linked.
  INSERT INTO sub_aggregates (aggregate_id, name, description, code, is_active, master_subaggregate_id)
  SELECT a.id,
         gsa.subaggregate_name,
         NULL::text,
         gsa.subaggregate_code,
         COALESCE(gsa.is_active, TRUE),
         gsa.subaggregate_id
    FROM gd_subaggregate gsa
    LEFT JOIN aggregates a ON a.master_aggregate_id = gsa.aggregate_id
   WHERE NOT EXISTS (
           SELECT 1 FROM sub_aggregates sa
            WHERE sa.master_subaggregate_id = gsa.subaggregate_id
         );

  -- Sub-aggregates: update linked rows (including re-parenting if MM's aggregate_id changes).
  UPDATE sub_aggregates sa
     SET name = gsa.subaggregate_name,
         code = gsa.subaggregate_code,
         is_active = COALESCE(gsa.is_active, TRUE),
         aggregate_id = a.id,
         updated_at = NOW()
    FROM gd_subaggregate gsa
    LEFT JOIN aggregates a ON a.master_aggregate_id = gsa.aggregate_id
   WHERE sa.master_subaggregate_id = gsa.subaggregate_id
     AND ( sa.name         IS DISTINCT FROM gsa.subaggregate_name
        OR sa.code         IS DISTINCT FROM gsa.subaggregate_code
        OR sa.is_active    IS DISTINCT FROM COALESCE(gsa.is_active, TRUE)
        OR sa.aggregate_id IS DISTINCT FROM a.id );
END;
$$;

-- 6) Trigger function used by both Master Model tables ------------------------
CREATE OR REPLACE FUNCTION trg_sync_aggregates_from_master_model()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM sync_aggregates_from_master_model();
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS gd_aggregate_sync_legacy ON gd_aggregate;
CREATE TRIGGER gd_aggregate_sync_legacy
AFTER INSERT OR UPDATE OR DELETE ON gd_aggregate
FOR EACH STATEMENT
EXECUTE FUNCTION trg_sync_aggregates_from_master_model();

DROP TRIGGER IF EXISTS gd_subaggregate_sync_legacy ON gd_subaggregate;
CREATE TRIGGER gd_subaggregate_sync_legacy
AFTER INSERT OR UPDATE OR DELETE ON gd_subaggregate
FOR EACH STATEMENT
EXECUTE FUNCTION trg_sync_aggregates_from_master_model();

-- 7) Run once now to populate the legacy tables -------------------------------
SELECT sync_aggregates_from_master_model();

-- 8) Mark migration applied ---------------------------------------------------
INSERT INTO schema_migrations (version) VALUES ('079_sync_aggregates_from_master_model')
ON CONFLICT (version) DO NOTHING;
