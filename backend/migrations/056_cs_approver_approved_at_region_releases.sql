-- Per-region CS Approver approval before Release to RC
ALTER TABLE field_fix_region_releases
ADD COLUMN IF NOT EXISTS cs_approver_approved_at TIMESTAMPTZ;

-- Regions already released to RC before this column existed
UPDATE field_fix_region_releases
SET cs_approver_approved_at = COALESCE(cs_approver_approved_at, released_to_rc_at)
WHERE released_to_rc_at IS NOT NULL AND cs_approver_approved_at IS NULL;

INSERT INTO schema_migrations (version) VALUES ('056_cs_approver_approved_at_region_releases')
ON CONFLICT (version) DO NOTHING;
