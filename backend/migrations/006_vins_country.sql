-- Add country mapping to VIN master for validation/segregation
ALTER TABLE vins
ADD COLUMN IF NOT EXISTS country_id UUID REFERENCES countries(id);

CREATE INDEX IF NOT EXISTS idx_vins_country_id ON vins(country_id);

