/*
  # Extend field_fix_approval_history.action enum to include 'released'

  Adds a new action value `released` so that release transitions
  (CS-HQ -> RC, RC -> GD, final Released) can be recorded with precise
  timestamps via FieldFixModel.insertApprovalHistory(...).

  Prior values: 'approved', 'returned'
  New value:    'released'

  This is required by the full-pipeline Approval Status timeline that
  shows every stage of the field fix lifecycle with its exact date.
*/

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'field_fix_approval_history_action_check'
      AND table_name = 'field_fix_approval_history'
  ) THEN
    ALTER TABLE field_fix_approval_history
      DROP CONSTRAINT field_fix_approval_history_action_check;
  END IF;
END $$;

ALTER TABLE field_fix_approval_history
  ADD CONSTRAINT field_fix_approval_history_action_check
  CHECK (action IN ('approved', 'returned', 'released'));
