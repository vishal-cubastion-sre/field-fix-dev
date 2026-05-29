-- Vehicle scope (creator UI), treatment text, and persisted VIN validation snapshot for edit flow.

ALTER TABLE field_fixes ADD COLUMN IF NOT EXISTS vehicle_scope_category VARCHAR(20);
ALTER TABLE field_fixes ADD COLUMN IF NOT EXISTS treatment_of_parts TEXT;
ALTER TABLE field_fixes ADD COLUMN IF NOT EXISTS vin_validation_state JSONB;

INSERT INTO schema_migrations (version)
SELECT '062_field_fix_scope_and_vin_validation'
WHERE NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '062_field_fix_scope_and_vin_validation');
