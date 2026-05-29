-- D2S Integration Tables

-- Material Descriptions (Hinmoku)
CREATE TABLE IF NOT EXISTS material_descriptions (
  id SERIAL PRIMARY KEY,
  description_en TEXT NOT NULL,
  description_ja TEXT NOT NULL,
  hinmoku_code VARCHAR(50) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT material_descriptions_unique_desc_code UNIQUE (description_en, hinmoku_code)
);

-- Seihin Codes
CREATE TABLE IF NOT EXISTS seihin_codes (
  id SERIAL PRIMARY KEY,
  vehicle_model_id UUID REFERENCES vehicle_models(id) ON DELETE CASCADE,
  seihin_code VARCHAR(50) NOT NULL,
  additional_metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT seihin_codes_model_unique UNIQUE (vehicle_model_id)
);

-- Hanbai Codes
CREATE TABLE IF NOT EXISTS hanbai_codes (
  id SERIAL PRIMARY KEY,
  vehicle_model_id UUID REFERENCES vehicle_models(id) ON DELETE CASCADE,
  hanbai_code VARCHAR(50) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT hanbai_codes_model_unique UNIQUE (vehicle_model_id)
);

-- Add D2S fields to master_cft_data
DO $$
BEGIN
  -- Plant (Default 5758)
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'master_cft_data' AND column_name = 'plant') THEN
    ALTER TABLE master_cft_data ADD COLUMN plant VARCHAR(20) DEFAULT '5758';
  END IF;

  -- Valid From Date
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'master_cft_data' AND column_name = 'valid_from_date') THEN
    ALTER TABLE master_cft_data ADD COLUMN valid_from_date TIMESTAMPTZ;
  END IF;

  -- Country of Origin
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'master_cft_data' AND column_name = 'country_of_origin') THEN
    ALTER TABLE master_cft_data ADD COLUMN country_of_origin VARCHAR(10);
  END IF;

  -- Distribution Channel (Default FE)
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'master_cft_data' AND column_name = 'distribution_channel') THEN
    ALTER TABLE master_cft_data ADD COLUMN distribution_channel VARCHAR(20) DEFAULT 'FE';
  END IF;

  -- BOM Usage (Child Part BOM, Default 3)
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'master_cft_data' AND column_name = 'bom_usage') THEN
    ALTER TABLE master_cft_data ADD COLUMN bom_usage VARCHAR(10) DEFAULT '3';
  END IF;

  -- PSA Code (Child Part BOM, Default PSA_R_KITS)
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'master_cft_data' AND column_name = 'psa_code') THEN
    ALTER TABLE master_cft_data ADD COLUMN psa_code VARCHAR(20) DEFAULT 'PSA_R_KITS';
  END IF;

  -- Calculated Codes
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'master_cft_data' AND column_name = 'seihin_code') THEN
    ALTER TABLE master_cft_data ADD COLUMN seihin_code VARCHAR(50);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'master_cft_data' AND column_name = 'hanbai_code') THEN
    ALTER TABLE master_cft_data ADD COLUMN hanbai_code VARCHAR(50);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'master_cft_data' AND column_name = 'hinmoku_code') THEN
    ALTER TABLE master_cft_data ADD COLUMN hinmoku_code VARCHAR(50);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'master_cft_data' AND column_name = 'yuken_code') THEN
    ALTER TABLE master_cft_data ADD COLUMN yuken_code VARCHAR(20) DEFAULT '00';
  END IF;
  
  -- Reference to Material Description
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'master_cft_data' AND column_name = 'material_description_id') THEN
    ALTER TABLE master_cft_data ADD COLUMN material_description_id INTEGER REFERENCES material_descriptions(id);
  END IF;

  -- Sync Status
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'master_cft_data' AND column_name = 'd2s_sync_status') THEN
    ALTER TABLE master_cft_data ADD COLUMN d2s_sync_status VARCHAR(20);
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'master_cft_data' AND column_name = 'd2s_synced_at') THEN
    ALTER TABLE master_cft_data ADD COLUMN d2s_synced_at TIMESTAMPTZ;
  END IF;

END $$;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_material_desc_en ON material_descriptions(description_en);
CREATE INDEX IF NOT EXISTS idx_seihin_vm ON seihin_codes(vehicle_model_id);
CREATE INDEX IF NOT EXISTS idx_hanbai_vm ON hanbai_codes(vehicle_model_id);
