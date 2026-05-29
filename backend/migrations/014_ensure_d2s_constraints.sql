-- Fix D2S Constraints missing from 013
-- The ingestion script relies on ON CONFLICT clauses which require unique constraints/indexes.

DO $$
BEGIN

  -- 1. material_descriptions: (description_en, hinmoku_code)
  -- Check if constraint exists, if not add it.
  -- Note: We clean up duplicates first just in case to avoid errors.
  
  -- Clean up duplicates for material_descriptions if any
  DELETE FROM material_descriptions a USING material_descriptions b
  WHERE a.id < b.id
    AND a.description_en = b.description_en
    AND a.hinmoku_code = b.hinmoku_code;

  -- Add constraint
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'material_descriptions_unique_desc_code'
  ) THEN
    -- Also check if a unique index exists with a different name but same columns?
    -- For simplicity, just try adding it. If an index exists, we might need to use it or drop it.
    -- But likely no index exists based on the error.
    ALTER TABLE material_descriptions 
    ADD CONSTRAINT material_descriptions_unique_desc_code UNIQUE (description_en, hinmoku_code);
  END IF;


  -- 2. seihin_codes: (vehicle_model_id)
  -- Clean duplicates
  DELETE FROM seihin_codes a USING seihin_codes b
  WHERE a.id < b.id
    AND a.vehicle_model_id = b.vehicle_model_id;

  -- Add constraint
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'seihin_codes_model_unique'
  ) THEN
    ALTER TABLE seihin_codes 
    ADD CONSTRAINT seihin_codes_model_unique UNIQUE (vehicle_model_id);
  END IF;


  -- 3. hanbai_codes: (vehicle_model_id)
  -- Clean duplicates
  DELETE FROM hanbai_codes a USING hanbai_codes b
  WHERE a.id < b.id
    AND a.vehicle_model_id = b.vehicle_model_id;

  -- Add constraint
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'hanbai_codes_model_unique'
  ) THEN
    ALTER TABLE hanbai_codes 
    ADD CONSTRAINT hanbai_codes_model_unique UNIQUE (vehicle_model_id);
  END IF;

END $$;
