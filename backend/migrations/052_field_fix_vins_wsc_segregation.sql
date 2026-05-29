-- VIN rows: per-step WSC resolution, country from upload, region for CS-HQ segregation
ALTER TABLE field_fix_procedures
  ADD COLUMN IF NOT EXISTS primary_wsc_code VARCHAR(80);

ALTER TABLE field_fix_vins
  ADD COLUMN IF NOT EXISTS step_number INTEGER,
  ADD COLUMN IF NOT EXISTS country_id UUID REFERENCES countries(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS country_code_raw TEXT,
  ADD COLUMN IF NOT EXISTS country_name_raw TEXT,
  ADD COLUMN IF NOT EXISTS resolved_wsc_code VARCHAR(80),
  ADD COLUMN IF NOT EXISTS resolution_source VARCHAR(40),
  ADD COLUMN IF NOT EXISTS vin_region_id UUID REFERENCES regions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_field_fix_vins_country_id ON field_fix_vins (field_fix_id, country_id);
CREATE INDEX IF NOT EXISTS idx_field_fix_vins_resolved_wsc ON field_fix_vins (field_fix_id, resolved_wsc_code);
CREATE INDEX IF NOT EXISTS idx_field_fix_vins_step ON field_fix_vins (field_fix_id, step_number);
CREATE INDEX IF NOT EXISTS idx_field_fix_vins_vin_region ON field_fix_vins (field_fix_id, vin_region_id);

INSERT INTO schema_migrations (version) VALUES ('052_field_fix_vins_wsc_segregation');
