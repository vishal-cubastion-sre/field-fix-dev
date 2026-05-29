-- Migration: Create user_gd_codes junction table
-- This table stores the many-to-many relationship between users and GD codes

CREATE TABLE IF NOT EXISTS user_gd_codes (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  gd_code VARCHAR(50) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, gd_code),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_user_gd_codes_user_id ON user_gd_codes(user_id);
CREATE INDEX IF NOT EXISTS idx_user_gd_codes_gd_code ON user_gd_codes(gd_code);

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('026_create_user_gd_codes_table')
ON CONFLICT (version) DO NOTHING;

