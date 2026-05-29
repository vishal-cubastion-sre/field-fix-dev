-- Migration: Create user_countries junction table
-- This table stores the many-to-many relationship between users and countries

CREATE TABLE IF NOT EXISTS user_countries (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  country VARCHAR(100) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, country),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_user_countries_user_id ON user_countries(user_id);
CREATE INDEX IF NOT EXISTS idx_user_countries_country ON user_countries(country);

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('025_create_user_countries_table')
ON CONFLICT (version) DO NOTHING;

