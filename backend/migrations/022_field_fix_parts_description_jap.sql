-- Add Japanese description for kit/child parts on field fixes.
ALTER TABLE field_fix_parts
ADD COLUMN IF NOT EXISTS description_jap TEXT;

