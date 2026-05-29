-- Field Fix Portal (FFP 2.0) - MySQL Schema Draft (Manual-driven)
-- Engine: InnoDB, Charset: utf8mb4
-- NOTE: Store files in object storage (S3/etc) and keep metadata + URLs here.

SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- =========================
-- 1) Identity & Access
-- =========================

CREATE TABLE roles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  is_system TINYINT(1) NOT NULL DEFAULT 0,  -- default roles cannot be deleted
  reference_role_id BIGINT UNSIGNED NULL,   -- for "copy permissions from"
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_roles_name (name),
  KEY idx_roles_reference_role_id (reference_role_id),
  CONSTRAINT fk_roles_reference_role
    FOREIGN KEY (reference_role_id) REFERENCES roles(id)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE permissions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(150) NOT NULL,        -- e.g. FIELD_FIX_CREATE, USER_MANAGE, MASTER_EDIT, etc.
  description VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_permissions_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE role_permissions (
  role_id BIGINT UNSIGNED NOT NULL,
  permission_id BIGINT UNSIGNED NOT NULL,
  granted TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (role_id, permission_id),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  CONSTRAINT fk_rp_perm FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  iam_user_id VARCHAR(120) NOT NULL,      -- IAM User ID (manual indicates IAM login)
  email VARCHAR(190) NULL,
  display_name VARCHAR(190) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  last_login_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_users_iam_user_id (iam_user_id),
  KEY idx_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE user_roles (
  user_id BIGINT UNSIGNED NOT NULL,
  role_id BIGINT UNSIGNED NOT NULL,
  assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  assigned_by BIGINT UNSIGNED NULL,
  PRIMARY KEY (user_id, role_id),
  KEY idx_ur_role_id (role_id),
  KEY idx_ur_assigned_by (assigned_by),
  CONSTRAINT fk_ur_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ur_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_ur_assigned_by FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =========================
-- 2) Master Data (Master Model)
-- =========================

CREATE TABLE regions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  code VARCHAR(50) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_regions_name (name),
  UNIQUE KEY uk_regions_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE regional_centers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  region_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(150) NOT NULL,
  code VARCHAR(50) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_rc_name (name),
  UNIQUE KEY uk_rc_code (code),
  KEY idx_rc_region_id (region_id),
  CONSTRAINT fk_rc_region FOREIGN KEY (region_id) REFERENCES regions(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE countries (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  regional_center_id BIGINT UNSIGNED NULL,
  iso2 CHAR(2) NULL,
  iso3 CHAR(3) NULL,
  name VARCHAR(150) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_country_name (name),
  UNIQUE KEY uk_country_iso2 (iso2),
  UNIQUE KEY uk_country_iso3 (iso3),
  KEY idx_country_rc_id (regional_center_id),
  CONSTRAINT fk_country_rc FOREIGN KEY (regional_center_id) REFERENCES regional_centers(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE vehicle_models (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL, -- e.g., Truck, Bus (manual example)
  code VARCHAR(50) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_vehicle_models_name (name),
  UNIQUE KEY uk_vehicle_models_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE service_measure_types (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  code VARCHAR(50) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_sm_types_name (name),
  UNIQUE KEY uk_sm_types_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE aggregates (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  code VARCHAR(50) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_aggregates_name (name),
  UNIQUE KEY uk_aggregates_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE sub_aggregates (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  aggregate_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  code VARCHAR(50) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_subagg_unique (aggregate_id, name),
  KEY idx_subagg_aggregate_id (aggregate_id),
  CONSTRAINT fk_subagg_agg FOREIGN KEY (aggregate_id) REFERENCES aggregates(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE campaign_types (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL, -- service campaign / recall campaign, etc.
  code VARCHAR(50) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_campaign_types_name (name),
  UNIQUE KEY uk_campaign_types_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE severities (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  code VARCHAR(50) NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_severities_name (name),
  UNIQUE KEY uk_severities_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =========================
-- 3) Config Groups / Values
-- =========================

CREATE TABLE config_groups (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(150) NOT NULL,
  description VARCHAR(255) NULL,
  parent_group_id BIGINT UNSIGNED NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_cfg_group_name (name),
  KEY idx_cfg_parent (parent_group_id),
  CONSTRAINT fk_cfg_parent FOREIGN KEY (parent_group_id) REFERENCES config_groups(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE config_values (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  config_group_id BIGINT UNSIGNED NOT NULL,
  cfg_key VARCHAR(150) NOT NULL,
  cfg_value VARCHAR(500) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_cfg_values_unique (config_group_id, cfg_key, cfg_value),
  KEY idx_cfg_values_group (config_group_id),
  CONSTRAINT fk_cfg_values_group FOREIGN KEY (config_group_id) REFERENCES config_groups(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =========================
-- 4) Field Fix Core + Versioning
-- =========================

CREATE TABLE field_fixes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  ff_unique_key VARCHAR(80) NOT NULL, -- stable identifier for the "Field Fix" across versions
  created_by BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_ff_unique_key (ff_unique_key),
  KEY idx_ff_created_by (created_by),
  CONSTRAINT fk_ff_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE field_fix_versions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  field_fix_id BIGINT UNSIGNED NOT NULL,

  -- Versioning per manual: "Original", "Revision 1", "Revision 2"... etc.
  version_no INT NOT NULL DEFAULT 0,          -- 0 = original, 1..n revisions
  version_label VARCHAR(50) NOT NULL,         -- e.g. 'Original', 'Revision 1'
  is_active_version TINYINT(1) NOT NULL DEFAULT 1, -- older version may be archived once newer released

  -- Field Fix details (wizard step: Field Fix details)
  field_fix_name VARCHAR(255) NOT NULL,
  qm_code_number VARCHAR(120) NOT NULL,       -- "FF QM Code Number"
  campaign_type_id BIGINT UNSIGNED NOT NULL,
  severity_id BIGINT UNSIGNED NOT NULL,
  qm_release_date DATE NOT NULL,              -- date of release to market from QM
  target_date DATE NOT NULL,
  pqr_trp_number VARCHAR(120) NULL,
  labor_hours DECIMAL(6,2) NULL,
  vehicle_category_id BIGINT UNSIGNED NULL,   -- using vehicle_models as category
  aggregate_id BIGINT UNSIGNED NULL,
  sub_aggregate_id BIGINT UNSIGNED NULL,
  parts_not_applicable TINYINT(1) NOT NULL DEFAULT 0,

  -- counts used in dashboards/list
  vin_affected_count INT NOT NULL DEFAULT 0,

  -- workflow status (draft/saved, pending approval, returned, released to market, hold, archived, etc.)
  status ENUM(
    'DRAFT',                 -- saved field fix
    'PENDING_APPROVAL',       -- pending for approval
    'RETURNED',               -- returned to QM/CS
    'RELEASED_TO_MARKET',     -- released (approver -> region)
    'RC_PENDING',             -- in RC pending state
    'GD_PENDING',             -- in GD pending state
    'IN_PROGRESS',
    'COMPLETED',
    'HOLD',
    'ARCHIVED'
  ) NOT NULL DEFAULT 'DRAFT',

  status_updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status_updated_by BIGINT UNSIGNED NULL,

  -- remarks used on actions (freeze/archive/release/return/etc.)
  latest_remark TEXT NULL,

  created_by BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  UNIQUE KEY uk_ffv_unique_version (field_fix_id, version_no),
  KEY idx_ffv_field_fix_id (field_fix_id),
  KEY idx_ffv_name (field_fix_name),
  KEY idx_ffv_qm_code (qm_code_number),
  KEY idx_ffv_status (status),
  KEY idx_ffv_qm_release_date (qm_release_date),
  KEY idx_ffv_target_date (target_date),

  CONSTRAINT fk_ffv_ff FOREIGN KEY (field_fix_id) REFERENCES field_fixes(id) ON DELETE CASCADE,
  CONSTRAINT fk_ffv_campaign FOREIGN KEY (campaign_type_id) REFERENCES campaign_types(id) ON DELETE RESTRICT,
  CONSTRAINT fk_ffv_severity FOREIGN KEY (severity_id) REFERENCES severities(id) ON DELETE RESTRICT,
  CONSTRAINT fk_ffv_vehicle_cat FOREIGN KEY (vehicle_category_id) REFERENCES vehicle_models(id) ON DELETE SET NULL,
  CONSTRAINT fk_ffv_agg FOREIGN KEY (aggregate_id) REFERENCES aggregates(id) ON DELETE SET NULL,
  CONSTRAINT fk_ffv_subagg FOREIGN KEY (sub_aggregate_id) REFERENCES sub_aggregates(id) ON DELETE SET NULL,
  CONSTRAINT fk_ffv_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_ffv_status_updated_by FOREIGN KEY (status_updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE field_fix_status_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  field_fix_version_id BIGINT UNSIGNED NOT NULL,
  from_status VARCHAR(50) NULL,
  to_status VARCHAR(50) NOT NULL,
  remark TEXT NULL,
  changed_by BIGINT UNSIGNED NULL,
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ffsh_ffv (field_fix_version_id),
  KEY idx_ffsh_changed_at (changed_at),
  CONSTRAINT fk_ffsh_ffv FOREIGN KEY (field_fix_version_id) REFERENCES field_fix_versions(id) ON DELETE CASCADE,
  CONSTRAINT fk_ffsh_changed_by FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Countries / RCs involved in a Field Fix (used for region-center view and country view)
CREATE TABLE field_fix_version_countries (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  field_fix_version_id BIGINT UNSIGNED NOT NULL,
  country_id BIGINT UNSIGNED NOT NULL,
  regional_center_id BIGINT UNSIGNED NULL, -- redundancy for faster filtering if needed
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_ffv_country_unique (field_fix_version_id, country_id),
  KEY idx_ffv_country_country (country_id),
  KEY idx_ffv_country_rc (regional_center_id),
  CONSTRAINT fk_ffv_country_ffv FOREIGN KEY (field_fix_version_id) REFERENCES field_fix_versions(id) ON DELETE CASCADE,
  CONSTRAINT fk_ffv_country_country FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE RESTRICT,
  CONSTRAINT fk_ffv_country_rc FOREIGN KEY (regional_center_id) REFERENCES regional_centers(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =========================
-- 5) VINs + Progress
-- =========================

CREATE TABLE vins (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  vin VARCHAR(40) NOT NULL,
  vehicle_model_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_vins_vin (vin),
  KEY idx_vins_vehicle_model_id (vehicle_model_id),
  CONSTRAINT fk_vins_vehicle_model FOREIGN KEY (vehicle_model_id) REFERENCES vehicle_models(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE field_fix_vins (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  field_fix_version_id BIGINT UNSIGNED NOT NULL,
  country_id BIGINT UNSIGNED NULL,
  vin_id BIGINT UNSIGNED NOT NULL,

  wsc_code VARCHAR(80) NULL, -- used for re-release lookup and bulk update sheet
  vin_status ENUM('COMPLETED', 'NOT_COMPLETED') NOT NULL DEFAULT 'NOT_COMPLETED',
  completed_date DATE NULL,

  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  UNIQUE KEY uk_ffv_vin_unique (field_fix_version_id, vin_id),
  KEY idx_ffv_vin_country (country_id),
  KEY idx_ffv_vin_status (vin_status),
  KEY idx_ffv_vin_wsc (wsc_code),

  CONSTRAINT fk_ffv_vins_ffv FOREIGN KEY (field_fix_version_id) REFERENCES field_fix_versions(id) ON DELETE CASCADE,
  CONSTRAINT fk_ffv_vins_country FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE SET NULL,
  CONSTRAINT fk_ffv_vins_vin FOREIGN KEY (vin_id) REFERENCES vins(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Aggregates for dashboards / list columns (counts & derived metrics can be materialized here)
CREATE TABLE field_fix_country_metrics (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  field_fix_version_id BIGINT UNSIGNED NOT NULL,
  country_id BIGINT UNSIGNED NOT NULL,

  total_vins INT NOT NULL DEFAULT 0,
  vins_completed INT NOT NULL DEFAULT 0,
  vins_not_completed INT NOT NULL DEFAULT 0,

  claim_submitted_count INT NOT NULL DEFAULT 0,
  claim_submission_pct DECIMAL(6,2) NOT NULL DEFAULT 0.00,

  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_ffv_country_metrics (field_fix_version_id, country_id),
  KEY idx_ffv_country_metrics_country (country_id),
  CONSTRAINT fk_ffv_country_metrics_ffv FOREIGN KEY (field_fix_version_id) REFERENCES field_fix_versions(id) ON DELETE CASCADE,
  CONSTRAINT fk_ffv_country_metrics_country FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Bulk uploads and VIN list uploads (track files and results)
CREATE TABLE upload_jobs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  upload_type ENUM('VIN_LIST', 'VIN_PROGRESS_BULK', 'FALCON_FILE', 'REPORT_EXPORT') NOT NULL,
  status ENUM('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'PENDING',
  requested_by BIGINT UNSIGNED NOT NULL,
  requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP NULL,
  error_message TEXT NULL,
  meta_json JSON NULL,
  PRIMARY KEY (id),
  KEY idx_upload_jobs_type_status (upload_type, status),
  KEY idx_upload_jobs_requested_by (requested_by),
  CONSTRAINT fk_upload_jobs_requested_by FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =========================
-- 6) Parts + Alternatives + Progress
-- =========================

CREATE TABLE parts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  part_number VARCHAR(120) NOT NULL,
  description VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_parts_part_number (part_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE field_fix_parts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  field_fix_version_id BIGINT UNSIGNED NOT NULL,
  part_id BIGINT UNSIGNED NOT NULL,
  quantity_per_vin INT NOT NULL DEFAULT 1,
  order_type ENUM('FOC', 'BILLABLE') NOT NULL,
  source_of_supply VARCHAR(190) NULL,
  is_primary_part TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_ffv_part_unique (field_fix_version_id, part_id, is_primary_part),
  KEY idx_ff_parts_ffv (field_fix_version_id),
  KEY idx_ff_parts_part (part_id),
  CONSTRAINT fk_ff_parts_ffv FOREIGN KEY (field_fix_version_id) REFERENCES field_fix_versions(id) ON DELETE CASCADE,
  CONSTRAINT fk_ff_parts_part FOREIGN KEY (part_id) REFERENCES parts(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Alternative parts linked to a primary part row
CREATE TABLE field_fix_part_alternatives (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  field_fix_part_id BIGINT UNSIGNED NOT NULL,
  alternative_part_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_ff_part_alt_unique (field_fix_part_id, alternative_part_id),
  CONSTRAINT fk_ff_part_alt_ffpart FOREIGN KEY (field_fix_part_id) REFERENCES field_fix_parts(id) ON DELETE CASCADE,
  CONSTRAINT fk_ff_part_alt_part FOREIGN KEY (alternative_part_id) REFERENCES parts(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Parts progress update: kits ordered, PO, receipt date, receipt quantity
CREATE TABLE field_fix_part_receipts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  field_fix_version_id BIGINT UNSIGNED NOT NULL,
  country_id BIGINT UNSIGNED NULL,

  kits_ordered INT NOT NULL DEFAULT 0,
  po_number VARCHAR(120) NOT NULL,
  receipt_date DATE NOT NULL,
  receipt_quantity INT NOT NULL DEFAULT 0,

  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  KEY idx_ff_part_receipts_ffv (field_fix_version_id),
  KEY idx_ff_part_receipts_country (country_id),
  KEY idx_ff_part_receipts_po (po_number),
  CONSTRAINT fk_ff_part_receipts_ffv FOREIGN KEY (field_fix_version_id) REFERENCES field_fix_versions(id) ON DELETE CASCADE,
  CONSTRAINT fk_ff_part_receipts_country FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE SET NULL,
  CONSTRAINT fk_ff_part_receipts_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =========================
-- 7) Documents (QM doc, Region doc, RC additional doc, VIN uploads, etc.)
-- =========================

CREATE TABLE documents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  field_fix_version_id BIGINT UNSIGNED NULL,
  country_id BIGINT UNSIGNED NULL,

  doc_type ENUM(
    'QM_DOCUMENT',
    'REGION_DOCUMENT',
    'RC_ADDITIONAL_DOCUMENT',
    'VIN_LIST_UPLOAD',
    'VIN_FAILED_RECORDS',
    'VIN_PROGRESS_BULK_UPLOAD',
    'FALCON_UPLOAD',
    'HELP_MANUAL',
    'REPORT_OUTPUT',
    'LEGAL_FILING_SUPPORT'
  ) NOT NULL,

  file_name VARCHAR(255) NOT NULL,
  content_type VARCHAR(120) NULL,
  file_size_bytes BIGINT UNSIGNED NULL,

  storage_url VARCHAR(1024) NOT NULL, -- pointer to object storage
  checksum_sha256 CHAR(64) NULL,

  uploaded_by BIGINT UNSIGNED NULL,
  uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  meta_json JSON NULL,

  PRIMARY KEY (id),
  KEY idx_docs_ffv (field_fix_version_id),
  KEY idx_docs_country (country_id),
  KEY idx_docs_type (doc_type),
  CONSTRAINT fk_docs_ffv FOREIGN KEY (field_fix_version_id) REFERENCES field_fix_versions(id) ON DELETE CASCADE,
  CONSTRAINT fk_docs_country FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE SET NULL,
  CONSTRAINT fk_docs_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =========================
-- 8) Workflow Actions (Approve/Return/Freeze/Archive/Re-release)
-- =========================

CREATE TABLE field_fix_actions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  field_fix_version_id BIGINT UNSIGNED NOT NULL,
  action_type ENUM('SAVE', 'SUBMIT_FOR_APPROVAL', 'APPROVE', 'RETURN', 'RELEASE_TO_MARKET', 'FREEZE_HOLD', 'ARCHIVE', 'RE_RELEASE') NOT NULL,
  remark TEXT NULL,
  performed_by BIGINT UNSIGNED NULL,
  performed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  meta_json JSON NULL,
  PRIMARY KEY (id),
  KEY idx_ff_actions_ffv (field_fix_version_id),
  KEY idx_ff_actions_type (action_type),
  KEY idx_ff_actions_performed_at (performed_at),
  CONSTRAINT fk_ff_actions_ffv FOREIGN KEY (field_fix_version_id) REFERENCES field_fix_versions(id) ON DELETE CASCADE,
  CONSTRAINT fk_ff_actions_user FOREIGN KEY (performed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =========================
-- 9) Notifications
-- =========================

CREATE TABLE notifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  notification_type ENUM(
    'FIELD_FIX_RELEASED',
    'FIELD_FIX_RETURNED',
    'FIELD_FIX_APPROVED',
    'FIELD_FIX_ON_HOLD',
    'FIELD_FIX_ARCHIVED',
    'NEW_VERSION_AVAILABLE',
    'HELP_MANUAL_UPLOADED',
    'FALCON_UPDATE_FAILED',
    'REPORT_READY'
  ) NOT NULL,
  title VARCHAR(190) NOT NULL,
  message TEXT NULL,
  field_fix_version_id BIGINT UNSIGNED NULL,
  related_document_id BIGINT UNSIGNED NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  read_at TIMESTAMP NULL,
  PRIMARY KEY (id),
  KEY idx_notifications_user (user_id, is_read, created_at),
  KEY idx_notifications_ffv (field_fix_version_id),
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_notifications_ffv FOREIGN KEY (field_fix_version_id) REFERENCES field_fix_versions(id) ON DELETE SET NULL,
  CONSTRAINT fk_notifications_doc FOREIGN KEY (related_document_id) REFERENCES documents(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =========================
-- 10) Help Manuals (Admin upload targeted to roles)
-- =========================

CREATE TABLE help_manuals (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  title VARCHAR(255) NOT NULL,
  description TEXT NULL,
  document_id BIGINT UNSIGNED NOT NULL, -- documents.doc_type = HELP_MANUAL
  uploaded_by BIGINT UNSIGNED NULL,
  uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  KEY idx_help_manual_doc (document_id),
  CONSTRAINT fk_help_manual_doc FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE RESTRICT,
  CONSTRAINT fk_help_manual_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE help_manual_role_targets (
  help_manual_id BIGINT UNSIGNED NOT NULL,
  role_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (help_manual_id, role_id),
  CONSTRAINT fk_hmrt_manual FOREIGN KEY (help_manual_id) REFERENCES help_manuals(id) ON DELETE CASCADE,
  CONSTRAINT fk_hmrt_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =========================
-- 11) Reports Gallery (Raw Data Extraction)
-- =========================

CREATE TABLE report_requests (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  report_type ENUM('RAW_DATA_EXTRACTION') NOT NULL,
  requested_by BIGINT UNSIGNED NOT NULL,
  requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status ENUM('PENDING', 'PROCESSING', 'READY', 'FAILED') NOT NULL DEFAULT 'PENDING',

  -- Filters from manual: from/to period, FF name, status, WSC code, RC, country
  from_period DATE NULL,
  to_period DATE NULL,
  field_fix_name_filter VARCHAR(255) NULL,
  field_fix_status_filter VARCHAR(50) NULL,
  wsc_code_filter VARCHAR(80) NULL,
  regional_center_id BIGINT UNSIGNED NULL,
  country_id BIGINT UNSIGNED NULL,

  output_document_id BIGINT UNSIGNED NULL, -- documents.doc_type = REPORT_OUTPUT
  generated_at TIMESTAMP NULL,
  error_message TEXT NULL,

  PRIMARY KEY (id),
  KEY idx_reports_status (status, requested_at),
  KEY idx_reports_requested_by (requested_by),
  KEY idx_reports_filters_rc (regional_center_id),
  KEY idx_reports_filters_country (country_id),
  CONSTRAINT fk_reports_requested_by FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_reports_rc FOREIGN KEY (regional_center_id) REFERENCES regional_centers(id) ON DELETE SET NULL,
  CONSTRAINT fk_reports_country FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE SET NULL,
  CONSTRAINT fk_reports_output_doc FOREIGN KEY (output_document_id) REFERENCES documents(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =========================
-- 12) Falcon Updates (Claim submission %)
-- =========================

CREATE TABLE falcon_imports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  upload_job_id BIGINT UNSIGNED NOT NULL,
  source_file_document_id BIGINT UNSIGNED NOT NULL, -- documents.doc_type = FALCON_UPLOAD
  status ENUM('PROCESSING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'PROCESSING',
  processed_at TIMESTAMP NULL,
  error_message TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_falcon_import_job (upload_job_id),
  CONSTRAINT fk_falcon_import_job FOREIGN KEY (upload_job_id) REFERENCES upload_jobs(id) ON DELETE CASCADE,
  CONSTRAINT fk_falcon_import_doc FOREIGN KEY (source_file_document_id) REFERENCES documents(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE falcon_claim_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  falcon_import_id BIGINT UNSIGNED NOT NULL,
  field_fix_version_id BIGINT UNSIGNED NULL,
  vin VARCHAR(40) NOT NULL,
  wsc_code VARCHAR(80) NULL,
  country_id BIGINT UNSIGNED NULL,
  claim_submitted TINYINT(1) NOT NULL DEFAULT 0,
  claim_date DATE NULL,
  raw_json JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_falcon_claims_import (falcon_import_id),
  KEY idx_falcon_claims_vin (vin),
  KEY idx_falcon_claims_wsc (wsc_code),
  CONSTRAINT fk_falcon_claims_import FOREIGN KEY (falcon_import_id) REFERENCES falcon_imports(id) ON DELETE CASCADE,
  CONSTRAINT fk_falcon_claims_ffv FOREIGN KEY (field_fix_version_id) REFERENCES field_fix_versions(id) ON DELETE SET NULL,
  CONSTRAINT fk_falcon_claims_country FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =========================
-- 13) Country Mapping (Mapping menu)
-- =========================

CREATE TABLE country_mappings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  source_system VARCHAR(80) NOT NULL,     -- e.g. Falcon, legacy, etc.
  source_country_code VARCHAR(80) NOT NULL,
  country_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_country_mapping (source_system, source_country_code),
  KEY idx_country_mapping_country (country_id),
  CONSTRAINT fk_country_mapping_country FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =========================
-- 14) API Log (Admin menu)
-- =========================

CREATE TABLE api_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id VARCHAR(80) NULL,
  actor_user_id BIGINT UNSIGNED NULL,
  method VARCHAR(10) NOT NULL,
  path VARCHAR(500) NOT NULL,
  status_code INT NOT NULL,
  request_ip VARCHAR(80) NULL,
  latency_ms INT NULL,
  request_body MEDIUMTEXT NULL,
  response_body MEDIUMTEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_api_logs_created_at (created_at),
  KEY idx_api_logs_actor (actor_user_id),
  KEY idx_api_logs_path (path(191)),
  CONSTRAINT fk_api_logs_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =========================
-- 15) Data Migration Tracking (FFP1.0 -> FFP2.0)
-- =========================

CREATE TABLE data_migration_runs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  mode ENUM('UNIQUE_ID', 'MAX_ROWS', 'DELETE_UNIQUE_ID') NOT NULL,
  input_value VARCHAR(120) NULL, -- unique id or max rows number
  table_name VARCHAR(150) NULL,
  requested_by BIGINT UNSIGNED NULL,
  requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status ENUM('PENDING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'PENDING',
  result_message TEXT NULL,
  PRIMARY KEY (id),
  KEY idx_migration_runs_status (status, requested_at),
  CONSTRAINT fk_migration_runs_user FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =========================
-- 16) Optional: Audit Trail (beyond API logs)
-- =========================

CREATE TABLE audit_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor_user_id BIGINT UNSIGNED NULL,
  entity_type VARCHAR(80) NOT NULL,   -- 'FIELD_FIX_VERSION', 'USER', etc.
  entity_id BIGINT UNSIGNED NULL,
  event_type VARCHAR(80) NOT NULL,    -- 'CREATE', 'UPDATE', 'DELETE', 'IMPORT', etc.
  event_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  old_values JSON NULL,
  new_values JSON NULL,
  PRIMARY KEY (id),
  KEY idx_audit_events_actor (actor_user_id),
  KEY idx_audit_events_entity (entity_type, entity_id),
  KEY idx_audit_events_time (event_at),
  CONSTRAINT fk_audit_events_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
