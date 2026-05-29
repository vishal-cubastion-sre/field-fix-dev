-- Optional RC → GD extra recipients (email-only when not registered; matched users get bell + localized email)
ALTER TABLE field_fixes
  ADD COLUMN IF NOT EXISTS gd_release_external_emails TEXT[] DEFAULT NULL;

INSERT INTO schema_migrations (version) VALUES ('064_field_fix_gd_release_external_emails')
ON CONFLICT (version) DO NOTHING;
