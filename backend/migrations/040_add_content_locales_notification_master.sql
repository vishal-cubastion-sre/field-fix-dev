-- Add per-locale rich HTML for campaign notifications (en, de, es, it, fr)

ALTER TABLE notification_master
  ADD COLUMN IF NOT EXISTS content_locales JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_notification_master_content_locales
  ON notification_master USING gin (content_locales);

INSERT INTO schema_migrations (version) VALUES ('040_add_content_locales_notification_master')
ON CONFLICT (version) DO NOTHING;
