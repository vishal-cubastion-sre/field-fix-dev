-- Increase precision for numeric fields to prevent overflow
ALTER TABLE field_fixes ALTER COLUMN labor_hours TYPE NUMERIC(10, 2);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'field_fix_vins' AND column_name = 'labor_hours') THEN
        ALTER TABLE field_fix_vins ALTER COLUMN labor_hours TYPE NUMERIC(10, 2);
    END IF;
END $$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'field_fix_procedures' AND column_name = 'labor_time') THEN
        ALTER TABLE field_fix_procedures ALTER COLUMN labor_time TYPE NUMERIC(10, 2);
    END IF;
END $$;
