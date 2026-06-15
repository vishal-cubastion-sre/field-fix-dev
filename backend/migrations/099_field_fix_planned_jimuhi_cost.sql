-- Optional Jimuhi (administrative cost) budget line; sent to Falcon services[] as JIMUHI.
ALTER TABLE field_fixes
ADD COLUMN IF NOT EXISTS planned_jimuhi_cost NUMERIC(12,2);
