-- Configurable recipient master for CS cover letters & notification cascades.
-- Replaces hard-coded recipient logic. The existing gd_release_external_emails
-- TEXT[] array on field_fixes stays as the ad-hoc per-FF override.

CREATE TABLE IF NOT EXISTS notification_recipient_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id UUID NULL REFERENCES regions(id) ON DELETE CASCADE,
  country_id UUID NULL REFERENCES countries(id) ON DELETE CASCADE,
  role_code VARCHAR(60) NULL,
  recipient_type VARCHAR(10) NOT NULL DEFAULT 'to' CHECK (recipient_type IN ('to', 'cc', 'bcc')),
  category VARCHAR(60) NOT NULL DEFAULT 'cs_cover_letter'
    CHECK (category IN (
      'cs_cover_letter',
      'rc_market_manager',
      'rc_managers',
      'cfd_signoff',
      'release_to_rc',
      'release_to_gd',
      'reminder'
    )),
  email VARCHAR(255) NOT NULL,
  name VARCHAR(255) NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
  updated_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- One active row per (region, country, category, email)
CREATE UNIQUE INDEX IF NOT EXISTS uq_notification_recipient_master_active
  ON notification_recipient_master (
    COALESCE(region_id::text, ''),
    COALESCE(country_id::text, ''),
    category,
    LOWER(email)
  )
  WHERE active = TRUE;

CREATE INDEX IF NOT EXISTS idx_notification_recipient_master_region
  ON notification_recipient_master (region_id, category, active);

CREATE INDEX IF NOT EXISTS idx_notification_recipient_master_country
  ON notification_recipient_master (country_id, category, active);

CREATE OR REPLACE FUNCTION set_notification_recipient_master_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_notification_recipient_master_updated_at ON notification_recipient_master;
CREATE TRIGGER trg_notification_recipient_master_updated_at
  BEFORE UPDATE ON notification_recipient_master
  FOR EACH ROW
  EXECUTE FUNCTION set_notification_recipient_master_updated_at();

INSERT INTO schema_migrations (version)
SELECT '096_notification_recipient_master'
WHERE NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '096_notification_recipient_master');
