/*
  Immutable field-fix version snapshots for Version History (view old versions + diffs).
*/

CREATE TABLE IF NOT EXISTS field_fix_version_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  field_fix_id UUID NOT NULL REFERENCES field_fixes(id) ON DELETE CASCADE,
  version_label VARCHAR(16) NOT NULL,
  snapshot_json JSONB NOT NULL,
  created_by VARCHAR(255),
  derived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT field_fix_version_snapshots_ff_version_uniq UNIQUE (field_fix_id, version_label)
);

CREATE INDEX IF NOT EXISTS idx_field_fix_version_snapshots_ff_created
  ON field_fix_version_snapshots (field_fix_id, created_at);

INSERT INTO schema_migrations (version) VALUES ('086_field_fix_version_snapshots')
ON CONFLICT (version) DO NOTHING;
