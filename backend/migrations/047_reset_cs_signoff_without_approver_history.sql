-- Fix migration 046: it set cs_approver_signed_off = true for ALL rows, which skipped the CS approver gate.
-- Reset to false only when there is no CS Approver approval in history.

UPDATE field_fixes ff
SET cs_approver_signed_off = false
WHERE ff.status IN ('pending_cshq', 'pending_cs_approval')
  AND NOT EXISTS (
    SELECT 1
    FROM field_fix_approval_history h
    WHERE h.field_fix_id = ff.id
      AND h.role = 'CS APPROVER'
      AND h.action = 'approved'
  );
