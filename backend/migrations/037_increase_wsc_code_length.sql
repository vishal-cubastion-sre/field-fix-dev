-- Migration to increase the length of the wsc_code column since a Field Fix can now contain multiple WSC codes joined by commas.
-- E.g. "C10-001, C20-002, C30-003" could exceed the previous 20 chars limit.

ALTER TABLE field_fixes ALTER COLUMN wsc_code TYPE TEXT;

INSERT INTO schema_migrations (version) VALUES ('037_increase_wsc_code_length')
ON CONFLICT (version) DO NOTHING;
