-- Migration: Create GD_REGIONCENTER table

CREATE TABLE IF NOT EXISTS gd_regioncenter (
  regioncenter_id SERIAL PRIMARY KEY,
  regioncenter_code VARCHAR(50) NOT NULL UNIQUE,
  regioncenter_name VARCHAR(100) NOT NULL,
  is_active BOOLEAN DEFAULT TRUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  created_by INTEGER NOT NULL,
  updated_at TIMESTAMPTZ,
  updated_by INTEGER,
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (updated_by) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_gd_regioncenter_regioncenter_code ON gd_regioncenter(regioncenter_code);
CREATE INDEX IF NOT EXISTS idx_gd_regioncenter_is_active ON gd_regioncenter(is_active);
CREATE INDEX IF NOT EXISTS idx_gd_regioncenter_created_by ON gd_regioncenter(created_by);
CREATE INDEX IF NOT EXISTS idx_gd_regioncenter_updated_by ON gd_regioncenter(updated_by);

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('028_create_gd_regioncenter_table')
ON CONFLICT (version) DO NOTHING;

