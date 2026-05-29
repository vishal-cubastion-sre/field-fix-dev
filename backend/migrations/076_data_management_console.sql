/*
  Migration 076 — Data Management Console tables.

  Creates:
    - data_change_audit       : append-only audit trail for every
                                mutation the console performs.
    - demo_seed_records       : ledger of rows inserted by the demo
                                pack importer so we can roll back
                                a demo batch safely.
    - migration_mappings      : source → target mapping definitions
                                (CSV staging today, optional legacy
                                DB later).
    - migration_mapping_fields: per-column transform rules.
    - migration_runs          : one row per dry-run or execute attempt.
    - migration_run_errors    : per-row validation errors for a run.
    - migration_staging_records: sample of transformed rows for a
                                forensic UI view.

  All tables are scoped to the public schema and idempotent
  (CREATE TABLE IF NOT EXISTS), so re-running migrations on a
  partially-applied DB is safe.
*/

CREATE TABLE IF NOT EXISTS data_change_audit (
  id              BIGSERIAL PRIMARY KEY,
  user_id         INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action          VARCHAR(64) NOT NULL,
  target_table    VARCHAR(128) NOT NULL,
  target_pk       VARCHAR(255),
  before_data     JSONB,
  after_data      JSONB,
  metadata        JSONB,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_data_change_audit_table_created
  ON data_change_audit(target_table, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_data_change_audit_user_created
  ON data_change_audit(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS demo_seed_records (
  id              BIGSERIAL PRIMARY KEY,
  batch_id        UUID NOT NULL,
  target_table    VARCHAR(128) NOT NULL,
  target_pk       VARCHAR(255) NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_demo_seed_records_table
  ON demo_seed_records(target_table);
CREATE INDEX IF NOT EXISTS idx_demo_seed_records_batch
  ON demo_seed_records(batch_id);

CREATE TABLE IF NOT EXISTS migration_mappings (
  id              BIGSERIAL PRIMARY KEY,
  name            VARCHAR(255) NOT NULL,
  description     TEXT,
  source_type     VARCHAR(32)  NOT NULL,
  source_ref      VARCHAR(255),
  target_table    VARCHAR(128) NOT NULL,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_migration_mappings_name UNIQUE (name)
);

CREATE INDEX IF NOT EXISTS idx_migration_mappings_target
  ON migration_mappings(target_table);

CREATE TABLE IF NOT EXISTS migration_mapping_fields (
  id              BIGSERIAL PRIMARY KEY,
  mapping_id      BIGINT NOT NULL REFERENCES migration_mappings(id) ON DELETE CASCADE,
  source_field    VARCHAR(255),
  target_field    VARCHAR(255) NOT NULL,
  transform_type  VARCHAR(32) NOT NULL DEFAULT 'direct',
  transform_config JSONB,
  is_required     BOOLEAN NOT NULL DEFAULT FALSE,
  default_value   TEXT,
  lookup_table    VARCHAR(128),
  lookup_key      VARCHAR(128),
  lookup_value    VARCHAR(128),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_migration_mapping_fields_mapping
  ON migration_mapping_fields(mapping_id);

CREATE TABLE IF NOT EXISTS migration_runs (
  id                BIGSERIAL PRIMARY KEY,
  mapping_id        BIGINT NOT NULL REFERENCES migration_mappings(id) ON DELETE CASCADE,
  started_by        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  started_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at       TIMESTAMPTZ,
  status            VARCHAR(32) NOT NULL DEFAULT 'pending',
  dry_run           BOOLEAN NOT NULL DEFAULT TRUE,
  total_source_rows INTEGER,
  rows_valid        INTEGER,
  rows_error        INTEGER,
  rows_inserted     INTEGER
);

CREATE INDEX IF NOT EXISTS idx_migration_runs_mapping_started
  ON migration_runs(mapping_id, started_at DESC);

CREATE TABLE IF NOT EXISTS migration_run_errors (
  id          BIGSERIAL PRIMARY KEY,
  run_id      BIGINT NOT NULL REFERENCES migration_runs(id) ON DELETE CASCADE,
  row_index   INTEGER,
  error_data  JSONB NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_migration_run_errors_run
  ON migration_run_errors(run_id);

CREATE TABLE IF NOT EXISTS migration_staging_records (
  id                BIGSERIAL PRIMARY KEY,
  run_id            BIGINT NOT NULL REFERENCES migration_runs(id) ON DELETE CASCADE,
  row_index         INTEGER,
  source_data       JSONB,
  transformed_data  JSONB,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_migration_staging_records_run
  ON migration_staging_records(run_id);

INSERT INTO schema_migrations (version) VALUES ('076_data_management_console')
ON CONFLICT (version) DO NOTHING;
