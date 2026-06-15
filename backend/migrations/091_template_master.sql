-- Template Master — versioned, region-aware document templates
-- Replaces hard-coded filename registry in services/documentGeneration/templateRegistry.js.
-- Resolution priority (highest -> lowest):
--   (flow, document_type, region_id, campaign_type)
--   (flow, document_type, region_id, NULL)
--   (flow, document_type, NULL, campaign_type)
--   (flow, document_type, NULL, NULL)

CREATE TABLE IF NOT EXISTS template_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_key VARCHAR(120) NOT NULL,
  flow VARCHAR(10) NOT NULL CHECK (flow IN ('QM', 'CS')),
  document_type VARCHAR(30) NOT NULL CHECK (document_type IN ('cover_letter', 'work_order', 'vin_list')),
  region_id UUID NULL REFERENCES regions(id) ON DELETE SET NULL,
  wsc_bucket_id UUID NULL REFERENCES wsc_market_buckets(id) ON DELETE SET NULL,
  campaign_type VARCHAR(50) NULL,
  file_path TEXT NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  engine VARCHAR(10) NOT NULL DEFAULT 'docx' CHECK (engine IN ('docx', 'xlsx')),
  version INTEGER NOT NULL DEFAULT 1,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  placeholders JSONB DEFAULT '[]'::jsonb,
  description TEXT,
  created_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
  updated_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Exactly one active template per (flow, document_type, region_id, campaign_type)
-- COALESCE used so NULLs collapse for unique check.
CREATE UNIQUE INDEX IF NOT EXISTS uq_template_master_active_scope
  ON template_master (
    flow,
    document_type,
    COALESCE(region_id::text, ''),
    COALESCE(campaign_type, '')
  )
  WHERE active = TRUE;

CREATE INDEX IF NOT EXISTS idx_template_master_active
  ON template_master (active, flow, document_type);

CREATE INDEX IF NOT EXISTS idx_template_master_region
  ON template_master (region_id);

-- updated_at trigger
CREATE OR REPLACE FUNCTION set_template_master_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_template_master_updated_at ON template_master;
CREATE TRIGGER trg_template_master_updated_at
  BEFORE UPDATE ON template_master
  FOR EACH ROW
  EXECUTE FUNCTION set_template_master_updated_at();

INSERT INTO schema_migrations (version)
SELECT '091_template_master'
WHERE NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '091_template_master');
