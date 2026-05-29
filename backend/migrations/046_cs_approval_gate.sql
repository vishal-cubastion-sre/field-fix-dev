-- CS HQ → CS Approver gate before per-region Release to RC
-- Adds pending_cs_approval status and cs_approver_signed_off flag.

ALTER TABLE field_fixes
  ADD COLUMN IF NOT EXISTS cs_approver_signed_off BOOLEAN NOT NULL DEFAULT false;

-- Grandfather existing records so current RC workflows keep working
UPDATE field_fixes SET cs_approver_signed_off = true WHERE cs_approver_signed_off = false;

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
    'pending_cshq', 'pending_cs_approval', 'pending_rc', 'pending_gd',
    'released', 'hold', 'archived', 'returned', 'returned_to_creator'
  ]::text[]));
