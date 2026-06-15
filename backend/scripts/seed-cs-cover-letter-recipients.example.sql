-- Example staging seed for CS cover letter region emails (migration 099+).
-- Replace <region_id> with the target region UUID from: SELECT id, code, name FROM regions;

-- Primary emails -> cover letter To block (recipients_to)
-- Non-primary emails -> cover letter From block (cs_from_name)
INSERT INTO notification_recipient_master (
  region_id, country_id, role_code, recipient_type, category,
  email, name, display_order, is_primary, active
) VALUES
  ('<region_id>', NULL, NULL, 'to', 'cs_cover_letter', 'primary@example.com', NULL, 1, TRUE, TRUE),
  ('<region_id>', NULL, NULL, 'to', 'cs_cover_letter', 'secondary-from@example.com', NULL, 1, FALSE, TRUE)
ON CONFLICT DO NOTHING;

-- Optional Cc recipient (unchanged behavior)
-- INSERT INTO notification_recipient_master (
--   region_id, country_id, role_code, recipient_type, category,
--   email, name, display_order, is_primary, active
-- ) VALUES
--   ('<region_id>', NULL, NULL, 'cc', 'cs_cover_letter', 'cc@example.com', NULL, 1, TRUE, TRUE);
