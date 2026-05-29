-- Migration: Create GD_COUNTRIES table

CREATE TABLE IF NOT EXISTS gd_countries (
  country_id SERIAL PRIMARY KEY,
  country_code VARCHAR(50) NOT NULL UNIQUE,
  country_name VARCHAR(100) NOT NULL,
  country_iso_id VARCHAR(10) NULL,
  is_active BOOLEAN DEFAULT TRUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  created_by INTEGER NOT NULL,
  updated_at TIMESTAMPTZ,
  updated_by INTEGER,
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (updated_by) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_gd_countries_country_code ON gd_countries(country_code);
CREATE INDEX IF NOT EXISTS idx_gd_countries_country_iso_id ON gd_countries(country_iso_id);
CREATE INDEX IF NOT EXISTS idx_gd_countries_is_active ON gd_countries(is_active);
CREATE INDEX IF NOT EXISTS idx_gd_countries_created_by ON gd_countries(created_by);
CREATE INDEX IF NOT EXISTS idx_gd_countries_updated_by ON gd_countries(updated_by);

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('029_create_gd_countries_table')
ON CONFLICT (version) DO NOTHING;

