/*
  Staging table for the legacy Falcon "FieldFixPortal_YYYYMMDD_N.csv" claim sync feed.

  Purpose
  -------
  The portal does not yet consume claim-level Falcon completions; the
  Dashboard demo pack ships a representative file (25_falcon_fieldfixportal_claim_sync.csv)
  so we can ingest the data verbatim today and ETL it into the runtime
  claim domain later once API contracts are finalised.

  Design notes
  ------------
  - Columns mirror the legacy CSV header names (PascalCase) so future ETL
    is a direct mapping rather than a translation exercise.
  - Conflict target is (vin, field_fix_code, claim_number) so re-imports
    safely upsert without duplicating rows.
  - source_file/ingested_at columns give us traceability when multiple
    daily files are loaded.
*/

CREATE TABLE IF NOT EXISTS falcon_fieldfixportal_claim_sync_stage (
  id                  BIGSERIAL PRIMARY KEY,
  distributor_code    VARCHAR(40),
  distributor_name    TEXT,
  vin                 VARCHAR(50) NOT NULL,
  field_fix_code      VARCHAR(50) NOT NULL,
  claim_number        VARCHAR(50) NOT NULL,
  overall_claim_status VARCHAR(40),
  source_file         VARCHAR(255),
  source              VARCHAR(40) NOT NULL DEFAULT 'demo_falcon',
  ingested_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_falcon_ffp_claim_sync_natural
    UNIQUE (vin, field_fix_code, claim_number)
);

CREATE INDEX IF NOT EXISTS idx_falcon_ffp_claim_sync_vin
  ON falcon_fieldfixportal_claim_sync_stage(vin);
CREATE INDEX IF NOT EXISTS idx_falcon_ffp_claim_sync_field_fix
  ON falcon_fieldfixportal_claim_sync_stage(field_fix_code);
CREATE INDEX IF NOT EXISTS idx_falcon_ffp_claim_sync_status
  ON falcon_fieldfixportal_claim_sync_stage(overall_claim_status);

INSERT INTO schema_migrations (version) VALUES ('075_falcon_fieldfixportal_claim_sync_stage')
ON CONFLICT (version) DO NOTHING;
