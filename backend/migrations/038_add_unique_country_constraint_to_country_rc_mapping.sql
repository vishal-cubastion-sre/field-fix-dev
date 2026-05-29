-- Migration 038: Enforce one RC per country in country_rc_mapping
-- First deduplicate existing rows (keep the one with the highest id), then add constraint.

DELETE FROM country_rc_mapping
WHERE id NOT IN (
  SELECT MAX(id) FROM country_rc_mapping GROUP BY country_id
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'uq_country_rc_mapping_country'
  ) THEN
    ALTER TABLE country_rc_mapping
      ADD CONSTRAINT uq_country_rc_mapping_country UNIQUE (country_id);
  END IF;
END $$;

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('038_add_unique_country_constraint_to_country_rc_mapping')
ON CONFLICT (version) DO NOTHING;
