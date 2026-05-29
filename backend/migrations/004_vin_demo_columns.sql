-- Migration to add demo columns to field_fix_vins
ALTER TABLE field_fix_vins 
ADD COLUMN IF NOT EXISTS assigned_date DATE,
ADD COLUMN IF NOT EXISTS target_date DATE,
ADD COLUMN IF NOT EXISTS labor_hours NUMERIC(5,2),
ADD COLUMN IF NOT EXISTS filing_required BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS filing_date DATE;
