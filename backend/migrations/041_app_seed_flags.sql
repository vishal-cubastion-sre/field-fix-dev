-- One-time seed checkpoints (see seeders/user-management/seedFlags.js)
CREATE TABLE IF NOT EXISTS app_seed_flags (
  flag_key TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
