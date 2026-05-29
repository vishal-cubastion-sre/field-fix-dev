-- Migration: Universal Search (backend + RBAC + performance)

-- 1) Recent searches (persisted per user)
CREATE TABLE IF NOT EXISTS user_recent_searches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  query TEXT NOT NULL,
  scope VARCHAR(32) NOT NULL DEFAULT 'all',
  entity_type VARCHAR(32) NULL,
  entity_id UUID NULL,
  searched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_recent_searches_user_time
  ON user_recent_searches (user_id, searched_at DESC);

-- 2) RBAC backfill for existing databases.
-- Source of truth for new environments lives in the user-management seeders.
INSERT INTO modules (key, name, parent_key, "order", is_active)
VALUES ('UNIVERSAL_SEARCH', 'Universal Search', NULL, 11, TRUE)
ON CONFLICT (key) DO NOTHING;

-- Grant READ access for all existing non-admin roles in already-initialized DBs.
INSERT INTO role_permissions (role_id, module_key, access)
SELECT r.id, 'UNIVERSAL_SEARCH', 'READ'
FROM roles r
WHERE r.code <> 'ADMIN'
ON CONFLICT (role_id, module_key) DO NOTHING;

-- Backfill API registry entries so existing databases do not depend on a seed rerun.
INSERT INTO api_registry (method, path, module_key, required_access)
VALUES
  ('GET', '/api/search/quick', 'UNIVERSAL_SEARCH', 'READ'),
  ('GET', '/api/search/field-fixes', 'UNIVERSAL_SEARCH', 'READ'),
  ('GET', '/api/search/recents', 'UNIVERSAL_SEARCH', 'READ'),
  ('POST', '/api/search/recents', 'UNIVERSAL_SEARCH', 'READ'),
  ('DELETE', '/api/search/recents', 'UNIVERSAL_SEARCH', 'READ'),
  ('DELETE', '/api/search/recents/:id', 'UNIVERSAL_SEARCH', 'READ')
ON CONFLICT (method, path) DO NOTHING;

-- 4) Search performance (non-destructive, safe to run repeatedly)
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- field_fixes matching
CREATE INDEX IF NOT EXISTS idx_field_fixes_name_trgm
  ON field_fixes USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_field_fixes_wsc_code_upper
  ON field_fixes (UPPER(wsc_code));

CREATE INDEX IF NOT EXISTS idx_field_fixes_mftbc_accounting_order_upper
  ON field_fixes (UPPER(mftbc_accounting_order));

CREATE INDEX IF NOT EXISTS idx_field_fixes_kit_part_number_upper
  ON field_fixes (UPPER(kit_part_number));

-- field_fix_vins VIN matching
CREATE INDEX IF NOT EXISTS idx_field_fix_vins_vin_upper
  ON field_fix_vins (UPPER(vin));

-- field_fix_parts part number matching
CREATE INDEX IF NOT EXISTS idx_field_fix_parts_part_number_upper
  ON field_fix_parts (UPPER(part_number));

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('065_universal_search')
ON CONFLICT (version) DO NOTHING;

