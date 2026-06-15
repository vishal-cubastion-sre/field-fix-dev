-- Allow CS Approver signature on field fixes (CS regional cover letter body image).

ALTER TABLE field_fix_signatures DROP CONSTRAINT IF EXISTS field_fix_signatures_slot_check;
ALTER TABLE field_fix_signatures ADD CONSTRAINT field_fix_signatures_slot_check
  CHECK (slot IN ('QMM_L3', 'QMM_L4', 'PST_L4', 'FA_STAFF', 'CS_APPROVER'));

INSERT INTO schema_migrations (version)
SELECT '100_cs_approver_signature_slot'
WHERE NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '100_cs_approver_signature_slot');
