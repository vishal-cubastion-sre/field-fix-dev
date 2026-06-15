-- Soft-disable flag for WSC market buckets so the new admin UI can deactivate
-- a bucket without losing historical references.

ALTER TABLE wsc_market_buckets
  ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE wsc_market_buckets
  ADD COLUMN IF NOT EXISTS description TEXT NULL;

UPDATE wsc_market_buckets SET active = TRUE WHERE active IS NULL;

CREATE INDEX IF NOT EXISTS idx_wsc_market_buckets_active
  ON wsc_market_buckets (active, sort_order);

INSERT INTO schema_migrations (version)
SELECT '097_wsc_bucket_active_flag'
WHERE NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '097_wsc_bucket_active_flag');
