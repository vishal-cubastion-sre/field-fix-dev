-- Ensure field_fix_procedures exists (fixes "relation does not exist" when 016 was not applied)
CREATE TABLE IF NOT EXISTS field_fix_procedures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    field_fix_id UUID NOT NULL REFERENCES field_fixes(id) ON DELETE CASCADE,
    step_number INTEGER NOT NULL,
    description TEXT NOT NULL,
    labor_time NUMERIC(5,2) DEFAULT 0,
    part_number VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_field_fix_procedures_field_fix_id ON field_fix_procedures(field_fix_id);
