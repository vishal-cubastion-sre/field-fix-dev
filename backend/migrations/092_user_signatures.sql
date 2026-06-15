-- User-level reusable signature profile
-- One active signature per user; previous become inactive (soft history).

CREATE TABLE IF NOT EXISTS user_signatures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL DEFAULT 'image/png',
  source VARCHAR(20) NOT NULL DEFAULT 'uploaded' CHECK (source IN ('drawn', 'uploaded')),
  drawn_data_url TEXT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_signatures_active
  ON user_signatures (user_id)
  WHERE active = TRUE;

CREATE INDEX IF NOT EXISTS idx_user_signatures_user
  ON user_signatures (user_id, created_at DESC);

CREATE OR REPLACE FUNCTION set_user_signatures_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_user_signatures_updated_at ON user_signatures;
CREATE TRIGGER trg_user_signatures_updated_at
  BEFORE UPDATE ON user_signatures
  FOR EACH ROW
  EXECUTE FUNCTION set_user_signatures_updated_at();

INSERT INTO schema_migrations (version)
SELECT '092_user_signatures'
WHERE NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '092_user_signatures');
