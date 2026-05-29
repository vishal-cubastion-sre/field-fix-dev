/*
  # Fix Kit Part Number Generation and Add Completeness Validation

  1. Changes
    - Fix `generate_kit_part_number` function to use model_code directly
    - Add `is_complete` column to `master_cft_data` table for validation
    - Add trigger to auto-set `is_complete` based on required fields

  2. Security
    - No RLS changes needed (master_cft_data is a lookup table)

  3. Notes
    - The previous function looked for patterns like 'LDT', 'MDT' in model names
    - Actual model names are 'Light Truck', 'Medium Truck', etc.
    - Model codes (LT, MT, HT, LB, MB, HB) already contain the correct prefix
    - This fix uses model_code directly for cleaner, more reliable generation
*/

-- Fix Kit Part Number generation function
CREATE OR REPLACE FUNCTION generate_kit_part_number(p_model_id UUID)
RETURNS VARCHAR(50)
LANGUAGE plpgsql
AS $$
DECLARE
  v_model_code VARCHAR(10);
  v_next_sequence INTEGER;
  v_kit_part_number VARCHAR(50);
BEGIN
  -- Get model code directly (LT, MT, HT, LB, MB, HB)
  SELECT model_code INTO v_model_code FROM vehicle_models WHERE id = p_model_id;

  IF v_model_code IS NULL THEN
    RAISE EXCEPTION 'Invalid model ID';
  END IF;

  -- Update sequence for this model
  UPDATE kit_part_sequences
  SET current_sequence = current_sequence + 1, updated_at = NOW()
  WHERE model_code = v_model_code
  RETURNING current_sequence INTO v_next_sequence;

  IF v_next_sequence IS NULL THEN
    INSERT INTO kit_part_sequences (model_code, current_sequence)
    VALUES (v_model_code, 1)
    RETURNING current_sequence INTO v_next_sequence;
  END IF;

  -- Format: ModelCode + 3-digit sequence + A01 + EX
  -- Example: LT001A01EX, MT015A01EX, HB023A01EX
  v_kit_part_number := v_model_code || LPAD(v_next_sequence::TEXT, 3, '0') || 'A01EX';

  RETURN v_kit_part_number;
END;
$$;

-- Add is_complete column to master_cft_data
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'master_cft_data' AND column_name = 'is_complete'
  ) THEN
    ALTER TABLE master_cft_data ADD COLUMN is_complete BOOLEAN DEFAULT FALSE;
  END IF;
END $$;

-- Create function to check if master CFT record is complete
CREATE OR REPLACE FUNCTION check_master_cft_complete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- A record is complete if it has all three codes and required IDs
  NEW.is_complete := (
    NEW.wsc_code IS NOT NULL AND NEW.wsc_code != '' AND
    NEW.kit_part_number IS NOT NULL AND NEW.kit_part_number != '' AND
    NEW.mftbc_accounting_order IS NOT NULL AND NEW.mftbc_accounting_order != '' AND
    NEW.region_id IS NOT NULL AND
    NEW.vehicle_model_id IS NOT NULL
  );
  RETURN NEW;
END;
$$;

-- Create trigger to auto-update is_complete on insert/update
DROP TRIGGER IF EXISTS trigger_check_master_cft_complete ON master_cft_data;
CREATE TRIGGER trigger_check_master_cft_complete
  BEFORE INSERT OR UPDATE ON master_cft_data
  FOR EACH ROW
  EXECUTE FUNCTION check_master_cft_complete();

-- Update existing records to set is_complete
UPDATE master_cft_data
SET is_complete = (
  wsc_code IS NOT NULL AND wsc_code != '' AND
  kit_part_number IS NOT NULL AND kit_part_number != '' AND
  mftbc_accounting_order IS NOT NULL AND mftbc_accounting_order != '' AND
  region_id IS NOT NULL AND
  vehicle_model_id IS NOT NULL
)
WHERE is_complete IS DISTINCT FROM (
  wsc_code IS NOT NULL AND wsc_code != '' AND
  kit_part_number IS NOT NULL AND kit_part_number != '' AND
  mftbc_accounting_order IS NOT NULL AND mftbc_accounting_order != '' AND
  region_id IS NOT NULL AND
  vehicle_model_id IS NOT NULL
);

-- Record this migration
INSERT INTO schema_migrations (version) VALUES ('008_fix_kit_part_generation')
ON CONFLICT (version) DO NOTHING;
