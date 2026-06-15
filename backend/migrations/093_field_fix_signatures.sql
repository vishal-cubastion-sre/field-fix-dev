-- Per-Field-Fix signature application (QM only)
-- Captures which signature (profile copy or per-action override) was applied
-- to each QM approval slot on a specific field fix.

CREATE TABLE IF NOT EXISTS field_fix_signatures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  field_fix_id UUID NOT NULL REFERENCES field_fixes(id) ON DELETE CASCADE,
  slot VARCHAR(20) NOT NULL CHECK (slot IN ('QMM_L3', 'QMM_L4', 'PST_L4', 'FA_STAFF')),
  signed_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  source VARCHAR(20) NOT NULL CHECK (source IN ('profile', 'drawn', 'uploaded')),
  file_path TEXT NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL DEFAULT 'image/png',
  signature_hash VARCHAR(64) NULL,
  signed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (field_fix_id, slot)
);

CREATE INDEX IF NOT EXISTS idx_field_fix_signatures_ff
  ON field_fix_signatures (field_fix_id);

CREATE INDEX IF NOT EXISTS idx_field_fix_signatures_user
  ON field_fix_signatures (signed_by_user_id, signed_at DESC);

INSERT INTO schema_migrations (version)
SELECT '093_field_fix_signatures'
WHERE NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '093_field_fix_signatures');
