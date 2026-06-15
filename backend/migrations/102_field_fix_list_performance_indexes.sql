-- Performance indexes for the paginated field-fix list (and the many other
-- queries that join the master `vins` table to `field_fix_vins`).
--
-- Hot path: GET /api/field-fixes/paged → FieldFixModel.findPaged builds the
-- list projection from several LATERAL / correlated subqueries that all join
--   field_fix_vins fv  ->  vins vm ON UPPER(TRIM(vm.vin)) = UPPER(TRIM(fv.vin))
-- The existing indexes (vins(vin), field_fix_vins(UPPER(vin))) do NOT match the
-- UPPER(TRIM(...)) expression, so Postgres scans the whole master `vins` table
-- for every correlated subquery invocation. The functional indexes below let
-- that join use an index seek instead. This same join expression appears in
-- 20+ list/report/document queries, so the win is broad.
--
-- Plain (non-CONCURRENTLY) CREATE INDEX is used to match the project's existing
-- migration style and because the runner executes each file as one statement
-- batch (CONCURRENTLY cannot run inside that implicit transaction).

-- 1) Master VIN normalized-lookup index (matches the join's right-hand side).
CREATE INDEX IF NOT EXISTS idx_vins_vin_norm
  ON vins (UPPER(TRIM(vin)));

-- 2) Field-fix VIN normalized-lookup index (matches the join's left-hand side).
CREATE INDEX IF NOT EXISTS idx_field_fix_vins_vin_norm
  ON field_fix_vins (UPPER(TRIM(vin)));

-- 3) Support the list pagination ORDER BY ff.created_at DESC (page_ids CTE).
CREATE INDEX IF NOT EXISTS idx_field_fixes_created_at
  ON field_fixes (created_at DESC);

-- 4) Composite for the common "view" filter (ff.status = ANY(...)) ordered by
--    created_at — lets status-scoped pages avoid a separate sort.
CREATE INDEX IF NOT EXISTS idx_field_fixes_status_created_at
  ON field_fixes (status, created_at DESC);

-- 5) Reports Gallery + Universal Search VIN tab order by ff.updated_at DESC.
CREATE INDEX IF NOT EXISTS idx_field_fixes_updated_at
  ON field_fixes (updated_at DESC);

INSERT INTO schema_migrations (version) VALUES ('102_field_fix_list_performance_indexes')
ON CONFLICT (version) DO NOTHING;
