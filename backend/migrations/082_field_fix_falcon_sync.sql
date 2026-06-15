/*
  Outbound Falcon JSON API sync state (fieldFixSubmission + fieldFixVinAssociation).
  Separate from dashboard file-sharing tables (falcon_work_orders, etc.).
*/

ALTER TABLE field_fixes
  ADD COLUMN IF NOT EXISTS falcon_sync_status VARCHAR(20) DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS falcon_synced_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS falcon_external_id TEXT,
  ADD COLUMN IF NOT EXISTS falcon_field_fix_code TEXT,
  ADD COLUMN IF NOT EXISTS falcon_sync_error_message TEXT,
  ADD COLUMN IF NOT EXISTS falcon_vin_association_result JSONB;

CREATE INDEX IF NOT EXISTS idx_field_fixes_falcon_sync_status
  ON field_fixes(falcon_sync_status);

INSERT INTO schema_migrations (version) VALUES ('082_field_fix_falcon_sync')
ON CONFLICT (version) DO NOTHING;
