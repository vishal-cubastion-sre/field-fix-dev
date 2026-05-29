-- Migration: Create GD_SMTYPE table

CREATE TABLE IF NOT EXISTS gd_smtype (
  smtype_id SERIAL PRIMARY KEY,
  smtype_code VARCHAR(50) NOT NULL UNIQUE,
  smtype_name VARCHAR(100) NOT NULL,
  is_active BOOLEAN DEFAULT TRUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  created_by INTEGER NOT NULL,
  updated_at TIMESTAMPTZ,
  updated_by INTEGER,
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (updated_by) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_gd_smtype_smtype_code ON gd_smtype(smtype_code);
CREATE INDEX IF NOT EXISTS idx_gd_smtype_is_active ON gd_smtype(is_active);
CREATE INDEX IF NOT EXISTS idx_gd_smtype_created_by ON gd_smtype(created_by);
CREATE INDEX IF NOT EXISTS idx_gd_smtype_updated_by ON gd_smtype(updated_by);

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('031_create_gd_smtype_table')
ON CONFLICT (version) DO NOTHING;

