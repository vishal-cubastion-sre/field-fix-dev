-- Per-handoff document manifests: CS selects docs per region for RC; RC cascades subset to GD.

CREATE TABLE IF NOT EXISTS field_fix_document_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  field_fix_id UUID NOT NULL REFERENCES field_fixes(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES field_fix_documents(id) ON DELETE CASCADE,
  region_id UUID NULL REFERENCES regions(id) ON DELETE CASCADE,
  from_role VARCHAR(10) NOT NULL CHECK (from_role IN ('CS', 'RC')),
  to_role VARCHAR(10) NOT NULL CHECK (to_role IN ('RC', 'GD')),
  batch_id UUID NOT NULL DEFAULT gen_random_uuid(),
  shared_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
  shared_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ff_doc_shares_ff_region_to
  ON field_fix_document_shares (field_fix_id, region_id, to_role);

CREATE INDEX IF NOT EXISTS idx_ff_doc_shares_document
  ON field_fix_document_shares (document_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_ff_doc_shares_active_target
  ON field_fix_document_shares (field_fix_id, document_id, to_role, COALESCE(region_id::text, ''));

INSERT INTO schema_migrations (version)
SELECT '098_field_fix_document_shares'
WHERE NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '098_field_fix_document_shares');
