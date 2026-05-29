-- Migration: Create GD_SUBAGGREGATE table

CREATE TABLE IF NOT EXISTS gd_subaggregate (
  subaggregate_id SERIAL PRIMARY KEY,
  subaggregate_code VARCHAR(50) NOT NULL UNIQUE,
  subaggregate_name VARCHAR(100) NOT NULL,
  aggregate_id INTEGER NULL,
  is_active BOOLEAN DEFAULT TRUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  created_by INTEGER NOT NULL,
  updated_at TIMESTAMPTZ,
  updated_by INTEGER,
  FOREIGN KEY (aggregate_id) REFERENCES gd_aggregate(aggregate_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (updated_by) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_gd_subaggregate_subaggregate_code ON gd_subaggregate(subaggregate_code);
CREATE INDEX IF NOT EXISTS idx_gd_subaggregate_aggregate_id ON gd_subaggregate(aggregate_id);
CREATE INDEX IF NOT EXISTS idx_gd_subaggregate_is_active ON gd_subaggregate(is_active);
CREATE INDEX IF NOT EXISTS idx_gd_subaggregate_created_by ON gd_subaggregate(created_by);
CREATE INDEX IF NOT EXISTS idx_gd_subaggregate_updated_by ON gd_subaggregate(updated_by);

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('033_create_gd_subaggregate_table')
ON CONFLICT (version) DO NOTHING;

