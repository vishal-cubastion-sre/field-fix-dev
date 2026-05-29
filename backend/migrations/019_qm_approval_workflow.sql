-- Migration 019: QM Approval workflow statuses + approval history table
-- NOTE: This migration is superseded by 020_create_approval_history_table which
-- handles the status constraint correctly (enum-safe) and creates the same table.
-- Kept as a no-op to record the version and prevent re-execution.

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('019_qm_approval_workflow')
ON CONFLICT (version) DO NOTHING;
