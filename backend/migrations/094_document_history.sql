-- Document history / audit trail for every generated, regenerated, replaced, or uploaded artifact.
-- Insert-only; never updated. document_id is nullable so we can log deletes after row removal.

CREATE TABLE IF NOT EXISTS document_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NULL REFERENCES field_fix_documents(id) ON DELETE SET NULL,
  field_fix_id UUID NOT NULL REFERENCES field_fixes(id) ON DELETE CASCADE,
  document_type VARCHAR(30) NOT NULL,
  action VARCHAR(20) NOT NULL CHECK (action IN (
    'generated', 'regenerated', 'uploaded', 'replaced',
    'superseded', 'deleted', 'viewed', 'downloaded'
  )),
  actor_user_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
  actor_role VARCHAR(60) NULL,
  scope_region_id UUID NULL REFERENCES regions(id) ON DELETE SET NULL,
  scope_wsc_bucket_id UUID NULL REFERENCES wsc_market_buckets(id) ON DELETE SET NULL,
  template_master_id UUID NULL REFERENCES template_master(id) ON DELETE SET NULL,
  version INTEGER NULL,
  remarks TEXT NULL,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_document_history_doc
  ON document_history (document_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_document_history_ff
  ON document_history (field_fix_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_document_history_action
  ON document_history (action, created_at DESC);

INSERT INTO schema_migrations (version)
SELECT '094_document_history'
WHERE NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '094_document_history');
