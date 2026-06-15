-- Extend field_fix_documents to support:
--   * versioning (active / superseded chain)
--   * WSC-bucket-scoped QM documents (per-bucket work orders & cover letters)
--   * template provenance
--
-- Also widens the unique constraint:
--   today: (field_fix_id, document_type) unique only for qm_document/region_document
--   after: a single active row per (field_fix_id, document_type, region_id, wsc_bucket_id)
--          for all generated types (cover_letter, work_order, vin_list, qm_document, region_document).
-- Append-only types (qm_additional / region_additional / other) remain unconstrained.

ALTER TABLE field_fix_documents
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;

ALTER TABLE field_fix_documents
  ADD COLUMN IF NOT EXISTS wsc_bucket_id UUID NULL REFERENCES wsc_market_buckets(id) ON DELETE SET NULL;

ALTER TABLE field_fix_documents
  ADD COLUMN IF NOT EXISTS template_master_id UUID NULL REFERENCES template_master(id) ON DELETE SET NULL;

ALTER TABLE field_fix_documents
  ADD COLUMN IF NOT EXISTS superseded_by UUID NULL REFERENCES field_fix_documents(id) ON DELETE SET NULL;

ALTER TABLE field_fix_documents
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'active';

-- Make sure status only accepts known values
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'field_fix_documents_status_check'
  ) THEN
    ALTER TABLE field_fix_documents
      ADD CONSTRAINT field_fix_documents_status_check
      CHECK (status IN ('active', 'superseded', 'deleted'));
  END IF;
END $$;

-- Replace legacy unique index with a broader one covering generated types per scope
DROP INDEX IF EXISTS idx_field_fix_documents_ff_type_qm_region;

CREATE UNIQUE INDEX IF NOT EXISTS uq_field_fix_documents_active_scope
  ON field_fix_documents (
    field_fix_id,
    document_type,
    COALESCE(region_id::text, ''),
    COALESCE(wsc_bucket_id::text, '')
  )
  WHERE status = 'active'
    AND document_type IN ('cover_letter', 'work_order', 'vin_list', 'qm_document', 'region_document');

CREATE INDEX IF NOT EXISTS idx_field_fix_documents_ff_status
  ON field_fix_documents (field_fix_id, status);

CREATE INDEX IF NOT EXISTS idx_field_fix_documents_wsc
  ON field_fix_documents (field_fix_id, wsc_bucket_id) WHERE wsc_bucket_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_field_fix_documents_template
  ON field_fix_documents (template_master_id) WHERE template_master_id IS NOT NULL;

-- Backfill: any existing rows are version 1 + active.
UPDATE field_fix_documents SET version = 1, status = 'active' WHERE status IS NULL;

INSERT INTO schema_migrations (version)
SELECT '095_field_fix_documents_extend'
WHERE NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '095_field_fix_documents_extend');
