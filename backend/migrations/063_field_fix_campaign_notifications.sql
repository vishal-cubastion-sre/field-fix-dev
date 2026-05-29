-- Field Fix–linked campaign notifications + RC→GD external emails

ALTER TABLE notification_master
  ADD COLUMN IF NOT EXISTS field_fix_id UUID REFERENCES field_fixes(id) ON DELETE SET NULL;

ALTER TABLE notification_master
  ADD COLUMN IF NOT EXISTS notification_origin VARCHAR(32) NOT NULL DEFAULT 'standalone';

CREATE INDEX IF NOT EXISTS idx_notification_master_field_fix_id ON notification_master(field_fix_id);
CREATE INDEX IF NOT EXISTS idx_notification_master_origin ON notification_master(notification_origin);

ALTER TABLE notification_releases
  ADD COLUMN IF NOT EXISTS external_emails JSONB;

INSERT INTO schema_migrations (version) VALUES ('063_field_fix_campaign_notifications')
ON CONFLICT (version) DO NOTHING;
