-- D2S KPI blob ingestion audit (weekly FFP_KPI_Data_*.xlsx from Azure Blob)

CREATE TABLE IF NOT EXISTS d2s_kpi_ingestion_runs (
  id                  BIGSERIAL PRIMARY KEY,
  blob_path           TEXT NOT NULL,
  blob_last_modified  TIMESTAMPTZ NOT NULL,
  rows_inserted       INTEGER NOT NULL DEFAULT 0,
  status              VARCHAR(20) NOT NULL,
  error_message       TEXT,
  started_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at         TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_d2s_kpi_ingest_status
  ON d2s_kpi_ingestion_runs(status, finished_at DESC);

CREATE INDEX IF NOT EXISTS idx_d2s_kpi_ingest_blob
  ON d2s_kpi_ingestion_runs(blob_path, blob_last_modified DESC);

INSERT INTO schema_migrations (version) VALUES ('084_d2s_kpi_ingestion_runs')
ON CONFLICT (version) DO NOTHING;
