-- Migration to add cs_overrides column for field-level document overrides by CS Approver
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'field_fixes' AND column_name = 'cs_overrides'
  ) THEN
    ALTER TABLE field_fixes ADD COLUMN cs_overrides JSONB DEFAULT NULL;
  END IF;
END $$;

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('055_add_cs_overrides_to_field_fixes')
ON CONFLICT (version) DO NOTHING;
