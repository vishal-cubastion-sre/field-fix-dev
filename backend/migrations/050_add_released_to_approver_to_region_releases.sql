-- Migration 050: Add released_to_cs_approver_at to field_fix_region_releases
-- This allows granular, per-region release from CS-HQ to CS Approver.

ALTER TABLE field_fix_region_releases 
ADD COLUMN IF NOT EXISTS released_to_cs_approver_at TIMESTAMPTZ;

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('050_add_released_to_approver_to_region_releases')
ON CONFLICT (version) DO NOTHING;
