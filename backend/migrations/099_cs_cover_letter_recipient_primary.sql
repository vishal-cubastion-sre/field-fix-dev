-- Primary vs non-primary CS cover letter recipients:
--   is_primary = TRUE  -> To block (recipients_to)
--   is_primary = FALSE -> From block (cs_from_name, email-only)

ALTER TABLE notification_recipient_master
  ADD COLUMN IF NOT EXISTS is_primary BOOLEAN NOT NULL DEFAULT TRUE;

INSERT INTO schema_migrations (version)
SELECT '099_cs_cover_letter_recipient_primary'
WHERE NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '099_cs_cover_letter_recipient_primary');
