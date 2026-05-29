-- Migration: Create GD_MODEL table

CREATE TABLE IF NOT EXISTS gd_model (
  model_id SERIAL PRIMARY KEY,
  model_code VARCHAR(50) NOT NULL UNIQUE,
  model_name VARCHAR(100) NOT NULL,
  is_active BOOLEAN DEFAULT TRUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  created_by INTEGER NOT NULL,
  updated_at TIMESTAMPTZ,
  updated_by INTEGER,
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (updated_by) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_gd_model_model_code ON gd_model(model_code);
CREATE INDEX IF NOT EXISTS idx_gd_model_is_active ON gd_model(is_active);
CREATE INDEX IF NOT EXISTS idx_gd_model_created_by ON gd_model(created_by);
CREATE INDEX IF NOT EXISTS idx_gd_model_updated_by ON gd_model(updated_by);

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('030_create_gd_model_table')
ON CONFLICT (version) DO NOTHING;

