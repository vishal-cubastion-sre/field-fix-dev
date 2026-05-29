-- Migration: Create GD_REGION table

CREATE TABLE IF NOT EXISTS gd_region (
  region_id SERIAL PRIMARY KEY,
  region_code VARCHAR(50) NOT NULL UNIQUE,
  region_name VARCHAR(100) NOT NULL,
  is_active BOOLEAN DEFAULT TRUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  created_by INTEGER NOT NULL,
  updated_at TIMESTAMPTZ,
  updated_by INTEGER,
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (updated_by) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_gd_region_region_code ON gd_region(region_code);
CREATE INDEX IF NOT EXISTS idx_gd_region_is_active ON gd_region(is_active);
CREATE INDEX IF NOT EXISTS idx_gd_region_created_by ON gd_region(created_by);
CREATE INDEX IF NOT EXISTS idx_gd_region_updated_by ON gd_region(updated_by);

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('027_create_gd_region_table')
ON CONFLICT (version) DO NOTHING;

