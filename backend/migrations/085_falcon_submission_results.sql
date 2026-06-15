/*
  Per-row Falcon API #1 submission results (multi-WSC preview sync).
*/

ALTER TABLE field_fixes
  ADD COLUMN IF NOT EXISTS falcon_submission_results JSONB;

INSERT INTO schema_migrations (version) VALUES ('085_falcon_submission_results')
ON CONFLICT (version) DO NOTHING;
