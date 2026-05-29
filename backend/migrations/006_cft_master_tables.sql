-- Migration to create Master CFT data tables for pre-generation of codes and parts
CREATE TABLE IF NOT EXISTS master_cft_data (
  cft_number VARCHAR(50) PRIMARY KEY,
  wsc_code VARCHAR(20),
  kit_part_number VARCHAR(50),
  mftbc_accounting_order VARCHAR(50),
  region_id UUID REFERENCES regions(id),
  vehicle_model_id UUID REFERENCES vehicle_models(id),
  segment_code VARCHAR(20),
  countries TEXT,
  parts_json JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for searching CFT number
CREATE INDEX IF NOT EXISTS idx_master_cft_number ON master_cft_data(cft_number);
