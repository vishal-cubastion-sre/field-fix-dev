-- Migration: Create GD_AGGREGATE table

CREATE TABLE IF NOT EXISTS gd_aggregate (
  aggregate_id SERIAL PRIMARY KEY,
  aggregate_code VARCHAR(50) NOT NULL UNIQUE,
  aggregate_name VARCHAR(100) NOT NULL,
  is_active BOOLEAN DEFAULT TRUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  created_by INTEGER NOT NULL,
  updated_at TIMESTAMPTZ,
  updated_by INTEGER,
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (updated_by) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_gd_aggregate_aggregate_code ON gd_aggregate(aggregate_code);
CREATE INDEX IF NOT EXISTS idx_gd_aggregate_is_active ON gd_aggregate(is_active);
CREATE INDEX IF NOT EXISTS idx_gd_aggregate_created_by ON gd_aggregate(created_by);
CREATE INDEX IF NOT EXISTS idx_gd_aggregate_updated_by ON gd_aggregate(updated_by);

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('032_create_gd_aggregate_table')
ON CONFLICT (version) DO NOTHING;

