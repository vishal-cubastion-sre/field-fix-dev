/*
  # Create field_fix_approval_history table and update field_fixes status

  1. New Tables
    - `field_fix_approval_history`
      - `id` (uuid, primary key)
      - `field_fix_id` (uuid, FK to field_fixes)
      - `step` (integer) - approval step number (1=FA Staff, 2=PST L4, 3=QM L4, 4=QM L3)
      - `role` (varchar) - role label
      - `action` (varchar) - approved or returned
      - `remarks` (text, nullable)
      - `acted_by` (varchar, nullable) - name of person who acted
      - `acted_at` (timestamptz) - when the action was taken
      - `created_at` (timestamptz)

  2. Changes
    - Add `returned_to_creator` to field_fixes status CHECK constraint

  3. Security
    - Enable RLS on `field_fix_approval_history`
    - No policies yet (backend uses service connection)
*/

CREATE TABLE IF NOT EXISTS field_fix_approval_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  field_fix_id uuid REFERENCES field_fixes(id) ON DELETE CASCADE,
  step integer NOT NULL,
  role varchar(100) NOT NULL,
  action varchar(20) NOT NULL CHECK (action IN ('approved', 'returned')),
  remarks text,
  acted_by varchar(255),
  acted_at timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now()
);

ALTER TABLE field_fix_approval_history ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'field_fixes_status_check'
    AND table_name = 'field_fixes'
  ) THEN
    ALTER TABLE field_fixes DROP CONSTRAINT field_fixes_status_check;
  END IF;
END $$;

ALTER TABLE field_fixes ADD CONSTRAINT field_fixes_status_check
  CHECK (status::text = ANY (ARRAY[
    'draft', 'pending_fa_staff', 'pending_pst_l4', 'pending_qm_l4', 'pending_qm_l3',
    'pending_cshq', 'pending_rc', 'pending_gd',
    'released', 'hold', 'archived', 'returned', 'returned_to_creator'
  ]::text[]));

CREATE INDEX IF NOT EXISTS idx_approval_history_field_fix_id ON field_fix_approval_history(field_fix_id);
CREATE INDEX IF NOT EXISTS idx_approval_history_step ON field_fix_approval_history(step);
