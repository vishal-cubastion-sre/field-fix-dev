-- Planned budget tracking (not sent to Falcon)
ALTER TABLE field_fixes
ADD COLUMN IF NOT EXISTS planned_oem_parts_cost NUMERIC(12,2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS planned_labour_cost NUMERIC(12,2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS planned_services_cost NUMERIC(12,2) DEFAULT 0,
ADD COLUMN IF NOT EXISTS planned_non_oem_cost NUMERIC(12,2) DEFAULT 0;

