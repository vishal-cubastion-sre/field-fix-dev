/*
  Record Falcon sync / resync / VIN validation in field_fix_approval_history.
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
  CHECK (
    action IN (
      'approved',
      'returned',
      'released',
      'falcon_synced',
      'falcon_resynced',
      'falcon_vin_validated'
    )
  );
