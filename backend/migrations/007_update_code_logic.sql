-- Migration to update WSC and Kit Part Number generation logic as per new requirements

-- 1. Update Regions codes to match logic
UPDATE regions SET code = 'C10' WHERE name = 'NAFTA';
UPDATE regions SET code = 'C11' WHERE name = 'New Zealand';
UPDATE regions SET code = 'C12' WHERE name = 'Malaysia';
UPDATE regions SET code = 'C13' WHERE name = 'Taiwan';
UPDATE regions SET code = 'C14' WHERE name = 'Turkey';
-- Ensure Others exists or use C00
INSERT INTO regions (name, code) 
SELECT 'Others', 'C00' 
WHERE NOT EXISTS (SELECT 1 FROM regions WHERE name = 'Others')
ON CONFLICT (code) DO NOTHING;

-- 2. Update WSC generation function
CREATE OR REPLACE FUNCTION generate_wsc_code(p_region_id UUID)
RETURNS VARCHAR(20)
LANGUAGE plpgsql
AS $$
DECLARE
  v_region_code VARCHAR(10);
  v_next_sequence INTEGER;
  v_wsc_code VARCHAR(20);
BEGIN
  -- Get region code
  SELECT code INTO v_region_code FROM regions WHERE id = p_region_id;

  IF v_region_code IS NULL THEN
    RAISE EXCEPTION 'Invalid region ID';
  END IF;

  -- Update sequence
  UPDATE wsc_sequences
  SET current_sequence = current_sequence + 1, updated_at = NOW()
  WHERE region_id = p_region_id
  RETURNING current_sequence INTO v_next_sequence;

  IF v_next_sequence IS NULL THEN
    INSERT INTO wsc_sequences (region_id, current_sequence)
    VALUES (p_region_id, 1)
    RETURNING current_sequence INTO v_next_sequence;
  END IF;

  -- New logic: Code + 3-digit sequence (e.g., C00751)
  v_wsc_code := v_region_code || LPAD(v_next_sequence::TEXT, 3, '0');

  RETURN v_wsc_code;
END;
$$;

-- 3. Update Kit Part Number logic
-- Note: Logic says "next three digits is sequence", "next three alphanumeric starting A01", "last two EX".
-- Prefix based on model: LDT->LT, MDT->MT, HDT->HT, LDB->LB, MDB->MB, HDB->HB.

CREATE OR REPLACE FUNCTION generate_kit_part_number(p_model_id UUID)
RETURNS VARCHAR(50)
LANGUAGE plpgsql
AS $$
DECLARE
  v_model_name VARCHAR(100);
  v_model_prefix VARCHAR(10);
  v_next_sequence INTEGER;
  v_model_code VARCHAR(10);
  v_kit_part_number VARCHAR(50);
BEGIN
  SELECT name, model_code INTO v_model_name, v_model_code FROM vehicle_models WHERE id = p_model_id;

  IF v_model_name IS NULL THEN
    RAISE EXCEPTION 'Invalid model ID';
  END IF;

  -- Determine prefix
  v_model_prefix := CASE 
    WHEN v_model_name LIKE '%LDT%' THEN 'LT'
    WHEN v_model_name LIKE '%MDT%' THEN 'MT'
    WHEN v_model_name LIKE '%HDT%' THEN 'HT'
    WHEN v_model_name LIKE '%LDB%' THEN 'LB'
    WHEN v_model_name LIKE '%MDB%' THEN 'MB'
    WHEN v_model_name LIKE '%HDB%' THEN 'HB'
    ELSE LEFT(v_model_code, 2)
  END;

  UPDATE kit_part_sequences
  SET current_sequence = current_sequence + 1, updated_at = NOW()
  WHERE model_code = v_model_code
  RETURNING current_sequence INTO v_next_sequence;

  IF v_next_sequence IS NULL THEN
    INSERT INTO kit_part_sequences (model_code, current_sequence)
    VALUES (v_model_code, 1)
    RETURNING current_sequence INTO v_next_sequence;
  END IF;

  v_kit_part_number := v_model_prefix || LPAD(v_next_sequence::TEXT, 3, '0') || 'A01EX';

  RETURN v_kit_part_number;
END;
$$;
