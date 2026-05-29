-- Migration: Create COUNTRY_RC_MAPPING table

CREATE TABLE IF NOT EXISTS country_rc_mapping (
  id SERIAL PRIMARY KEY,
  rc_id INTEGER NOT NULL,
  country_id INTEGER NOT NULL,
  is_active BOOLEAN DEFAULT TRUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  created_by INTEGER NOT NULL,
  updated_at TIMESTAMPTZ,
  updated_by INTEGER,
  CONSTRAINT uq_country_rc_mapping UNIQUE (rc_id, country_id),
  CONSTRAINT fk_country_rc_mapping_rc FOREIGN KEY (rc_id) REFERENCES gd_regioncenter(regioncenter_id),
  CONSTRAINT fk_country_rc_mapping_country FOREIGN KEY (country_id) REFERENCES gd_countries(country_id),
  CONSTRAINT fk_country_rc_mapping_created_by FOREIGN KEY (created_by) REFERENCES users(id),
  CONSTRAINT fk_country_rc_mapping_updated_by FOREIGN KEY (updated_by) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_country_rc_mapping_rc_id ON country_rc_mapping(rc_id);
CREATE INDEX IF NOT EXISTS idx_country_rc_mapping_country_id ON country_rc_mapping(country_id);
CREATE INDEX IF NOT EXISTS idx_country_rc_mapping_is_active ON country_rc_mapping(is_active);

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('037_create_country_rc_mapping_table')
ON CONFLICT (version) DO NOTHING;

