-- Migration: Create user_regions junction table
-- This table stores the many-to-many relationship between users and regions

CREATE TABLE IF NOT EXISTS user_regions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  region VARCHAR(100) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, region),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_user_regions_user_id ON user_regions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_regions_region ON user_regions(region);

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('036_create_user_regions_table')
ON CONFLICT (version) DO NOTHING;

