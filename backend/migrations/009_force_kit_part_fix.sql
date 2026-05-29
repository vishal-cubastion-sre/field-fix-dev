-- Drop the old incorrect function signature to avoid ambiguity/overloading issues
DROP FUNCTION IF EXISTS generate_kit_part_number(VARCHAR);
DROP FUNCTION IF EXISTS generate_kit_part_number(VARCHAR(10));

-- Ensure the correct function exists (taking UUID)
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

  -- Format: ModelCode + 3-digit sequence + A01EX
  -- Example: LT001A01EX
  v_kit_part_number := v_model_code || LPAD(v_next_sequence::TEXT, 3, '0') || 'A01EX';

  RETURN v_kit_part_number;
END;
$$;

-- Record this migration
INSERT INTO schema_migrations (version) VALUES ('009_force_kit_part_fix')
ON CONFLICT (version) DO NOTHING;
