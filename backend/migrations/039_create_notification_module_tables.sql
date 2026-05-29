-- Migration: Create notification module tables
-- Supports cascading notification flow: QM -> CS -> RC -> GD

-- 1. NOTIFICATION_MASTER - Main notification record
CREATE TABLE IF NOT EXISTS notification_master (
  notification_id SERIAL PRIMARY KEY,
  notification_type VARCHAR(50) NOT NULL,
  cft_number VARCHAR(100),
  cft_team VARCHAR(255),
  title VARCHAR(500) NOT NULL,
  failure_description TEXT,
  region VARCHAR(255),
  countries JSONB DEFAULT '[]',
  priority VARCHAR(20) NOT NULL DEFAULT 'medium',
  release_date DATE,
  expiry_date DATE,
  vin_count INTEGER DEFAULT 0,
  status VARCHAR(30) NOT NULL DEFAULT 'draft',
  pending_with VARCHAR(20) NOT NULL DEFAULT 'QM',
  created_by INTEGER REFERENCES users(id),
  created_date TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notification_master_status ON notification_master(status);
CREATE INDEX IF NOT EXISTS idx_notification_master_pending_with ON notification_master(pending_with);
CREATE INDEX IF NOT EXISTS idx_notification_master_created_by ON notification_master(created_by);
CREATE INDEX IF NOT EXISTS idx_notification_master_type ON notification_master(notification_type);

-- 2. NOTIFICATION_VINS - VINs attached to campaign notifications
CREATE TABLE IF NOT EXISTS notification_vins (
  vin_id SERIAL PRIMARY KEY,
  notification_id INTEGER NOT NULL REFERENCES notification_master(notification_id) ON DELETE CASCADE,
  vehicle_type VARCHAR(100),
  vin VARCHAR(50) NOT NULL,
  engine_type VARCHAR(100),
  engine_no VARCHAR(100),
  production_date DATE
);

CREATE INDEX IF NOT EXISTS idx_notification_vins_notification_id ON notification_vins(notification_id);

-- 3. NOTIFICATION_DOCUMENTS - Documents attached to notifications
CREATE TABLE IF NOT EXISTS notification_documents (
  document_id SERIAL PRIMARY KEY,
  notification_id INTEGER NOT NULL REFERENCES notification_master(notification_id) ON DELETE CASCADE,
  file_name VARCHAR(500) NOT NULL,
  file_path VARCHAR(1000) NOT NULL,
  uploaded_by INTEGER REFERENCES users(id),
  uploaded_date TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notification_documents_notification_id ON notification_documents(notification_id);

-- 4. USER_NOTIFICATIONS - Per-user delivery records
CREATE TABLE IF NOT EXISTS user_notifications (
  id SERIAL PRIMARY KEY,
  notification_id INTEGER NOT NULL REFERENCES notification_master(notification_id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_status BOOLEAN DEFAULT FALSE,
  received_date TIMESTAMPTZ DEFAULT NOW(),
  read_date TIMESTAMPTZ,
  notification_level VARCHAR(10) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_notifications_user_id ON user_notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_user_notifications_notification_id ON user_notifications(notification_id);
CREATE INDEX IF NOT EXISTS idx_user_notifications_read_status ON user_notifications(read_status);
CREATE INDEX IF NOT EXISTS idx_user_notifications_user_read ON user_notifications(user_id, read_status);

-- 5. NOTIFICATION_RELEASES - Tracks each cascade step (QM->CS->RC->GD)
CREATE TABLE IF NOT EXISTS notification_releases (
  id SERIAL PRIMARY KEY,
  notification_id INTEGER NOT NULL REFERENCES notification_master(notification_id) ON DELETE CASCADE,
  released_by INTEGER NOT NULL REFERENCES users(id),
  from_role VARCHAR(10) NOT NULL,
  to_role VARCHAR(10) NOT NULL,
  target_regions JSONB,
  target_countries JSONB,
  release_date TIMESTAMPTZ DEFAULT NOW(),
  remarks TEXT
);

CREATE INDEX IF NOT EXISTS idx_notification_releases_notification_id ON notification_releases(notification_id);

-- 6. BROADCAST_TARGET - Defines target audience for broadcast notifications
CREATE TABLE IF NOT EXISTS broadcast_target (
  id SERIAL PRIMARY KEY,
  notification_id INTEGER NOT NULL REFERENCES notification_master(notification_id) ON DELETE CASCADE,
  role VARCHAR(50),
  region VARCHAR(255),
  country VARCHAR(255)
);

CREATE INDEX IF NOT EXISTS idx_broadcast_target_notification_id ON broadcast_target(notification_id);

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('039_create_notification_module_tables')
ON CONFLICT (version) DO NOTHING;
