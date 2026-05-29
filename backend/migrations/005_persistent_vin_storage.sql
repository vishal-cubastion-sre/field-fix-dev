-- Create vins master table if not exists
CREATE TABLE IF NOT EXISTS vins (
  vin VARCHAR(50) PRIMARY KEY,
  model_name VARCHAR(100),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ensure field_fix_vins is robust
-- Note: We stick to VIN string as identifier for easy bulk inserts, but we can't easily change PK in a migration without dropping.
-- We'll just ensure it has the correct columns.

CREATE INDEX IF NOT EXISTS idx_vins_vin ON vins(vin);
CREATE INDEX IF NOT EXISTS idx_field_fix_vins_vin_lookup ON field_fix_vins(vin);
