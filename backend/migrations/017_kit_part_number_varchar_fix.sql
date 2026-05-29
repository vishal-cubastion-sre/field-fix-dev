-- Fix: generate_kit_part_number was failing with "value too long for type character varying(10)"
-- because vehicle_models.model_code was widened to VARCHAR(100) but the function variable
-- and kit_part_sequences.model_code are still VARCHAR(10). Use first 10 chars of model_code.

DROP FUNCTION IF EXISTS generate_kit_part_number(UUID);

CREATE OR REPLACE FUNCTION generate_kit_part_number(p_model_id UUID)
RETURNS VARCHAR(50)
LANGUAGE plpgsql
AS $$
DECLARE
  v_model_code VARCHAR(10);
  v_next_sequence INTEGER;
  v_kit_part_number VARCHAR(50);
BEGIN
  -- Use first 10 chars of model_code so it fits VARCHAR(10) and kit_part_sequences key
  SELECT SUBSTRING(model_code FROM 1 FOR 10) INTO v_model_code
  FROM vehicle_models WHERE id = p_model_id;

  IF v_model_code IS NULL OR v_model_code = '' THEN
    RAISE EXCEPTION 'Invalid model ID or empty model_code';
  END IF;

  -- Update sequence for this model (key is 10-char model_code prefix)
  UPDATE kit_part_sequences
  SET current_sequence = current_sequence + 1, updated_at = NOW()
  WHERE kit_part_sequences.model_code = v_model_code
  RETURNING current_sequence INTO v_next_sequence;

  IF v_next_sequence IS NULL THEN
    INSERT INTO kit_part_sequences (model_code, current_sequence)
    VALUES (v_model_code, 1)
    ON CONFLICT (model_code) DO UPDATE SET current_sequence = kit_part_sequences.current_sequence + 1, updated_at = NOW()
    RETURNING current_sequence INTO v_next_sequence;
  END IF;

  -- Format: ModelCode (max 10) + 3-digit sequence + A01EX
  v_kit_part_number := v_model_code || LPAD(v_next_sequence::TEXT, 3, '0') || 'A01EX';

  RETURN v_kit_part_number;
END;
$$;

INSERT INTO schema_migrations (version) VALUES ('017_kit_part_number_varchar_fix')
ON CONFLICT (version) DO NOTHING;
