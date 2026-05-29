-- Add manufacturer_key column to field_fixes for QM Creator's Identification section.
-- Optional free-text identifier (typically the homologation / manufacturer key, e.g. M726**QY).
ALTER TABLE field_fixes
  ADD COLUMN IF NOT EXISTS manufacturer_key VARCHAR(50);

CREATE INDEX IF NOT EXISTS idx_field_fixes_manufacturer_key_upper
  ON field_fixes (UPPER(manufacturer_key));
