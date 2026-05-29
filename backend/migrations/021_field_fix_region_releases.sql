-- CS-HQ region-wise release tracking: which regions have documents generated and when released to RC
-- RC users filter by region; this table drives "released to RC" per region

CREATE TABLE IF NOT EXISTS field_fix_region_releases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  field_fix_id UUID NOT NULL REFERENCES field_fixes(id) ON DELETE CASCADE,
  region_id UUID NOT NULL REFERENCES regions(id) ON DELETE CASCADE,
  documents_generated_at TIMESTAMPTZ,
  released_to_rc_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(field_fix_id, region_id)
);

CREATE INDEX IF NOT EXISTS idx_field_fix_region_releases_field_fix ON field_fix_region_releases(field_fix_id);
CREATE INDEX IF NOT EXISTS idx_field_fix_region_releases_region ON field_fix_region_releases(region_id);
CREATE INDEX IF NOT EXISTS idx_field_fix_region_releases_released ON field_fix_region_releases(region_id, released_to_rc_at) WHERE released_to_rc_at IS NOT NULL;

INSERT INTO schema_migrations (version) VALUES ('021_field_fix_region_releases')
ON CONFLICT (version) DO NOTHING;
