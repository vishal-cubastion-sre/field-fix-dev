/*
  Migration 077 — FFP 1.0 → FFP 2.0 legacy import support tables.

  Adds the tables the FFP 1.0 Importer (Data Management Console) needs
  in order to:
    1) Track each import as a long-running, resumable job that the UI
       can poll for phase-by-phase progress.
    2) Preserve the old IDs / statuses / WSC codes / Falcon claim data
       that have no equivalent in FFP 2.0 core tables (so nothing is
       silently lost during the migration).
    3) Resolve country names from the old dump (which uses inconsistent
       spellings like IVORY COAST / COTE DIVIORE / U.A.E.) into the
       canonical FFP 2.0 `countries` UUIDs.

  Every table here is idempotent on `CREATE TABLE IF NOT EXISTS`, so the
  same migration is safe to re-run on partially-applied environments.

  Design choices
  --------------
  - `legacy_migration_runs`        — one row per upload; the UI polls
                                     this by id and renders the 15-step
                                     timeline from `phases` (JSONB).
  - `legacy_migration_run_errors`  — per-row errors keyed to a phase,
                                     mirrors the existing
                                     `migration_run_errors` shape so
                                     the same UI patterns apply.
  - `legacy_migration_xref`        — canonical old-id → new-id mapping
                                     for every entity we migrate. The
                                     UNIQUE constraint guarantees that
                                     re-uploading the same dump is an
                                     UPSERT, never a duplicate.
  - `legacy_field_fix_metadata`    — every old SERVICE_MEASURE column
                                     that does not have a FFP 2.0 home
                                     (SM_FOR, DASHBOARD_STATUS, …).
  - `legacy_vin_metadata`          — same idea, per VIN row.
  - `falcon_claim_sync_legacy`     — verbatim FFP 1.0 Falcon claim feed,
                                     joined to FFP 2.0 field_fix_vins
                                     during streaming for status sync.
  - `legacy_country_alias`         — pre-seeded with the manual aliases
                                     listed in the migration plan plus
                                     the canonical FFP 2.0 country name
                                     mapped to itself; admin-editable
                                     via the existing Table browser.
  - `legacy_parts_progress`        — preserved verbatim because the old
                                     SM_PARTS_PROGRESS table has no FFP
                                     2.0 equivalent.
*/

-- ---------- Run tracking ----------

CREATE TABLE IF NOT EXISTS legacy_migration_runs (
  id                  BIGSERIAL PRIMARY KEY,
  started_by          INTEGER REFERENCES users(id) ON DELETE SET NULL,
  started_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at         TIMESTAMPTZ,
  status              VARCHAR(32) NOT NULL DEFAULT 'pending',
                        -- pending | running | success | partial_failure | failed | cancelled
  current_phase       VARCHAR(64),
  cancel_requested    BOOLEAN NOT NULL DEFAULT FALSE,
  ffp_dump_filename   VARCHAR(255),
  ffp_dump_size       BIGINT,
  dump12_filename     VARCHAR(255),
  dump12_size         BIGINT,
  workdir             TEXT,
  phases              JSONB NOT NULL DEFAULT '[]'::jsonb,
                        -- [ { key, label, status, processed, total, started_at, finished_at,
                        --     errors, summary } ... ]
  validation_report   JSONB,
  error_message       TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_legacy_migration_runs_started
  ON legacy_migration_runs(started_at DESC);
CREATE INDEX IF NOT EXISTS idx_legacy_migration_runs_status
  ON legacy_migration_runs(status, started_at DESC);

CREATE TABLE IF NOT EXISTS legacy_migration_run_errors (
  id          BIGSERIAL PRIMARY KEY,
  run_id      BIGINT NOT NULL REFERENCES legacy_migration_runs(id) ON DELETE CASCADE,
  phase       VARCHAR(64) NOT NULL,
  source_table VARCHAR(64),
  source_pk   TEXT,
  row_index   INTEGER,
  error_code  VARCHAR(64),
  error_data  JSONB NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_legacy_migration_run_errors_run
  ON legacy_migration_run_errors(run_id, phase);

-- ---------- Old → new cross-reference ----------

CREATE TABLE IF NOT EXISTS legacy_migration_xref (
  id                  BIGSERIAL PRIMARY KEY,
  source_system       VARCHAR(32) NOT NULL DEFAULT 'FFP_1_0',
  source_table        VARCHAR(64) NOT NULL,
  source_pk           TEXT NOT NULL,
  target_table        VARCHAR(64) NOT NULL,
  target_pk           TEXT NOT NULL,
  legacy_business_key TEXT,
  extra               JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_legacy_migration_xref UNIQUE (source_table, source_pk, target_table)
);

CREATE INDEX IF NOT EXISTS idx_legacy_migration_xref_target
  ON legacy_migration_xref(target_table, target_pk);
CREATE INDEX IF NOT EXISTS idx_legacy_migration_xref_business_key
  ON legacy_migration_xref(source_table, legacy_business_key);

-- ---------- Legacy metadata side tables ----------

CREATE TABLE IF NOT EXISTS legacy_field_fix_metadata (
  field_fix_id            UUID PRIMARY KEY REFERENCES field_fixes(id) ON DELETE CASCADE,
  legacy_service_id       TEXT,
  legacy_unique_id        TEXT,
  legacy_sm_ref_no        TEXT,
  legacy_qm_doc_no        TEXT,
  legacy_status           TEXT,
  legacy_pending_status   TEXT,
  legacy_dashboard_status TEXT,
  legacy_sm_status        TEXT,
  legacy_sm_for           TEXT,
  legacy_category_id      TEXT,
  legacy_parent_sm_id     TEXT,
  legacy_child_sm_status  TEXT,
  legacy_group_id         TEXT,
  legacy_archived_flag    BOOLEAN,
  legacy_archived_date    TIMESTAMPTZ,
  legacy_first_claim_date DATE,
  legacy_completion_pct   NUMERIC(8, 4),
  legacy_raw              JSONB NOT NULL DEFAULT '{}'::jsonb,
  migrated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_legacy_field_fix_metadata_sm_ref
  ON legacy_field_fix_metadata(legacy_sm_ref_no);
CREATE INDEX IF NOT EXISTS idx_legacy_field_fix_metadata_service_id
  ON legacy_field_fix_metadata(legacy_service_id);

CREATE TABLE IF NOT EXISTS legacy_vin_metadata (
  field_fix_vin_id      UUID PRIMARY KEY REFERENCES field_fix_vins(id) ON DELETE CASCADE,
  legacy_vin_id         TEXT,
  legacy_vin_detail_id  TEXT,
  legacy_service_id     TEXT,
  legacy_unique_id      TEXT,
  legacy_region_id      TEXT,
  legacy_regioncenter_id TEXT,
  legacy_country_id     TEXT,
  legacy_wsc_code       TEXT,
  legacy_gd_id          TEXT,
  legacy_gd_code        TEXT,
  legacy_rc_id          TEXT,
  legacy_vin_status     TEXT,
  legacy_status         TEXT,
  legacy_falcon_status  TEXT,
  legacy_claim_status   TEXT,
  legacy_claim_number   TEXT,
  legacy_e_number       TEXT,
  legacy_engine_model   TEXT,
  legacy_kd_lot         TEXT,
  legacy_from_date      DATE,
  legacy_to_date        DATE,
  legacy_raw            JSONB NOT NULL DEFAULT '{}'::jsonb,
  migrated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_legacy_vin_metadata_vin_id
  ON legacy_vin_metadata(legacy_vin_id);
CREATE INDEX IF NOT EXISTS idx_legacy_vin_metadata_service_id
  ON legacy_vin_metadata(legacy_service_id);
CREATE INDEX IF NOT EXISTS idx_legacy_vin_metadata_claim_number
  ON legacy_vin_metadata(legacy_claim_number);

-- ---------- Falcon claim sync (preserved verbatim) ----------

CREATE TABLE IF NOT EXISTS falcon_claim_sync_legacy (
  id                         BIGSERIAL PRIMARY KEY,
  legacy_falcon_id           TEXT,
  dist_code                  TEXT,
  dist_name                  TEXT,
  vin                        TEXT,
  chassis_number             TEXT,
  ff_code                    TEXT,
  claim_number               TEXT,
  claim_status               TEXT,
  created_date               DATE,
  excell_id                  TEXT,
  file_name                  TEXT,
  file_id                    TEXT,
  mark_as_delete             TEXT,
  matched_field_fix_id       UUID REFERENCES field_fixes(id) ON DELETE SET NULL,
  matched_field_fix_vin_id   UUID REFERENCES field_fix_vins(id) ON DELETE SET NULL,
  raw_data                   JSONB NOT NULL DEFAULT '{}'::jsonb,
  migrated_run_id            BIGINT REFERENCES legacy_migration_runs(id) ON DELETE SET NULL,
  migrated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_falcon_claim_sync_legacy_natural
    UNIQUE (vin, ff_code, claim_number)
);

CREATE INDEX IF NOT EXISTS idx_falcon_claim_sync_legacy_vin
  ON falcon_claim_sync_legacy(vin);
CREATE INDEX IF NOT EXISTS idx_falcon_claim_sync_legacy_ff_code
  ON falcon_claim_sync_legacy(ff_code);
CREATE INDEX IF NOT EXISTS idx_falcon_claim_sync_legacy_match
  ON falcon_claim_sync_legacy(matched_field_fix_vin_id);

-- ---------- Country alias table (admin-editable) ----------

CREATE TABLE IF NOT EXISTS legacy_country_alias (
  legacy_name   TEXT PRIMARY KEY,
  country_id    UUID REFERENCES countries(id) ON DELETE SET NULL,
  country_code  VARCHAR(10),
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Pre-seed canonical FFP 2.0 country names to themselves so direct
-- matches resolve without a manual entry. We resolve country_id at
-- lookup time (in JS) so this seed stays decoupled from the actual
-- countries data; it is purely an upper-case key index.
INSERT INTO legacy_country_alias (legacy_name, country_code, notes) VALUES
  ('IVORY COAST',         'CI', 'FFP 1.0 spelling for Cote d''Ivoire'),
  ('COTE DIVIORE',        'CI', 'FFP 1.0 typo for Cote d''Ivoire'),
  ('COTE D''IVOIRE',      'CI', 'Canonical normalized spelling'),
  ('RUSSIAN FEDERATION',  'RU', 'FFP 1.0 long-form for Russia (Whitespot)'),
  ('BRUNEI DARUSSALAM',   'BN', 'FFP 1.0 long-form for Brunei'),
  ('UAE',                 'AE', 'FFP 1.0 short-form for U.A.E.'),
  ('U.A.E.',              'AE', 'Canonical FFP 2.0 country_code AE'),
  ('U.A.E',               'AE', 'Variant spelling for U.A.E.'),
  ('DOMINICAN REP',       'DO', 'FFP 1.0 short-form for Dominican Republic'),
  ('TRINIDAD',            'TT', 'FFP 1.0 short-form for Trinidad and Tobago'),
  ('ST.LUCIA',            'LC', 'FFP 1.0 short-form for Saint Lucia'),
  ('ST. LUCIA',           'LC', 'FFP 1.0 short-form for Saint Lucia (spaced)'),
  ('CONGO',               'CG', 'FFP 1.0 short-form for Republic of Congo'),
  ('DRC CONGO',           'CD', 'FFP 1.0 short-form for Democratic Republic of Congo'),
  ('DRC',                 'CD', 'Variant spelling for Democratic Republic of Congo'),
  ('LESOTO',              'LS', 'FFP 1.0 typo for Lesotho'),
  ('SAINT KITTS & NEVIS', 'KN', 'Variant spelling for Saint Kitts & Nevis'),
  ('NEWZEALAND',          'NZ', 'FFP 1.0 spelling for New Zealand'),
  ('U.S.A',               'US', 'FFP 1.0 short-form for USA'),
  ('U.S.A.',              'US', 'FFP 1.0 short-form for USA'),
  ('U.S.A MFTA',          'US', 'FFP 1.0 MFTA-business-unit suffix; mapped to US'),
  ('U.S.A RIZON',         'US', 'FFP 1.0 RIZON-business-unit suffix; mapped to US'),
  ('VEV CANADA',          'CA', 'FFP 1.0 VEV-business-unit suffix; mapped to CA'),
  ('NEPAL',               NULL, 'No matching FFP 2.0 country seed; review and link manually'),
  ('MICRONESIA',          NULL, 'No matching FFP 2.0 country seed; review and link manually'),
  ('EUROPE',              NULL, 'Region label appearing as a country in FFP 1.0; skip during VIN resolution')
ON CONFLICT (legacy_name) DO NOTHING;

-- ---------- Legacy SM_PARTS_PROGRESS (preserved verbatim, ~2 rows) ----------

CREATE TABLE IF NOT EXISTS legacy_parts_progress (
  id              BIGSERIAL PRIMARY KEY,
  legacy_pk       TEXT,
  legacy_unique_id TEXT,
  legacy_service_id TEXT,
  kit_number      TEXT,
  order_number    TEXT,
  receipt_date    DATE,
  part_recipt     TEXT,
  view_status     TEXT,
  raw_data        JSONB NOT NULL DEFAULT '{}'::jsonb,
  migrated_run_id BIGINT REFERENCES legacy_migration_runs(id) ON DELETE SET NULL,
  migrated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_legacy_parts_progress_service
  ON legacy_parts_progress(legacy_service_id);

INSERT INTO schema_migrations (version) VALUES ('077_ffp1_legacy_tables')
ON CONFLICT (version) DO NOTHING;
