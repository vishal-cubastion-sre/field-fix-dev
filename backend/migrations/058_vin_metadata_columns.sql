-- Type / production metadata for field-fix VIN rows and optional master VIN enrichment
ALTER TABLE vins
  ADD COLUMN IF NOT EXISTS production_date DATE;

ALTER TABLE field_fix_vins
  ADD COLUMN IF NOT EXISTS production_date DATE,
  ADD COLUMN IF NOT EXISTS vehicle_type VARCHAR(100);

INSERT INTO schema_migrations (version) VALUES ('058_vin_metadata_columns')
ON CONFLICT (version) DO NOTHING;
