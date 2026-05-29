-- Persist original VIN list Excel blob path/name for download (file was already uploaded; path was not stored).

ALTER TABLE notification_master
  ADD COLUMN IF NOT EXISTS vin_list_file_path VARCHAR(1000),
  ADD COLUMN IF NOT EXISTS vin_list_file_name VARCHAR(500);

INSERT INTO schema_migrations (version) VALUES ('044_add_vin_list_file_notification_master')
ON CONFLICT (version) DO NOTHING;
