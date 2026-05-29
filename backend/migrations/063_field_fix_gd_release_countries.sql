-- RC "Release to GD": optional subset of country names/codes (lowercased at write time).
-- When NULL or empty, GD visibility follows VIN countries only (legacy behavior).

ALTER TABLE field_fixes
  ADD COLUMN IF NOT EXISTS gd_release_countries TEXT[] DEFAULT NULL;

INSERT INTO schema_migrations (version) VALUES ('063_field_fix_gd_release_countries')
ON CONFLICT (version) DO NOTHING;
