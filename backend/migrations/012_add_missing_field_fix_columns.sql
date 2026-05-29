-- Migration to add missing columns to field_fixes table that are used in FieldFixModel.js
-- but were missing from the initial schema definition.

DO $$
BEGIN
  -- ff_qm_code_number
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'field_fixes' AND column_name = 'ff_qm_code_number'
  ) THEN
    ALTER TABLE field_fixes ADD COLUMN ff_qm_code_number VARCHAR(50);
  END IF;

  -- target_date_overridden
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'field_fixes' AND column_name = 'target_date_overridden'
  ) THEN
    ALTER TABLE field_fixes ADD COLUMN target_date_overridden BOOLEAN DEFAULT FALSE;
  END IF;

  -- budget_allocated
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'field_fixes' AND column_name = 'budget_allocated'
  ) THEN
    ALTER TABLE field_fixes ADD COLUMN budget_allocated NUMERIC(15, 2) DEFAULT 0;
  END IF;

  -- cft_number
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'field_fixes' AND column_name = 'cft_number'
  ) THEN
    ALTER TABLE field_fixes ADD COLUMN cft_number VARCHAR(50);
  END IF;

  -- cft_type
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'field_fixes' AND column_name = 'cft_type'
  ) THEN
    ALTER TABLE field_fixes ADD COLUMN cft_type VARCHAR(50);
  END IF;

  -- work_description
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'field_fixes' AND column_name = 'work_description'
  ) THEN
    ALTER TABLE field_fixes ADD COLUMN work_description TEXT;
  END IF;

  -- work_summary
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'field_fixes' AND column_name = 'work_summary'
  ) THEN
    ALTER TABLE field_fixes ADD COLUMN work_summary TEXT;
  END IF;

END $$;

-- Record this migration
INSERT INTO schema_migrations (version) VALUES ('012_add_missing_field_fix_columns')
ON CONFLICT (version) DO NOTHING;
