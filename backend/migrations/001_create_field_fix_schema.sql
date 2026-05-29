/*
  Field Fix Portal 2.0 Database Schema Migration

  This migration creates the complete database schema for the Field Fix Portal 2.0.

  Tables Created:
  - regions: Market regions for WSC code generation
  - countries: Countries within regions
  - vehicle_models: Vehicle model categories (HDT, MDT, LDT, HDB, MDB, LDB)
  - aggregates: Vehicle aggregates/systems
  - sub_aggregates: Sub-components of aggregates
  - user_roles: User role definitions
  - users: Application users
  - wsc_sequences: WSC code sequence tracking per region
  - kit_part_sequences: Kit part number sequence tracking
  - field_fixes: Main field fix records
  - field_fix_parts: Parts associated with field fixes
  - field_fix_vins: VINs affected by field fixes
  - field_fix_documents: Documents attached to field fixes
  - approval_workflow: Approval history and status
*/

-- Create regions table for WSC code generation
CREATE TABLE IF NOT EXISTS regions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(10) UNIQUE NOT NULL,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create countries table
CREATE TABLE IF NOT EXISTS countries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id UUID REFERENCES regions(id) ON DELETE CASCADE,
  code VARCHAR(10) NOT NULL,
  name VARCHAR(100) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(region_id, code)
);

-- Create vehicle_models table
CREATE TABLE IF NOT EXISTS vehicle_models (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category VARCHAR(20) NOT NULL CHECK (category IN ('Truck', 'Bus')),
  model_code VARCHAR(10) UNIQUE NOT NULL,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create aggregates table
CREATE TABLE IF NOT EXISTS aggregates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) UNIQUE NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create sub_aggregates table
CREATE TABLE IF NOT EXISTS sub_aggregates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregate_id UUID REFERENCES aggregates(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(aggregate_id, name)
);

-- Create user_roles table
CREATE TABLE IF NOT EXISTS user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(50) UNIQUE NOT NULL,
  description TEXT,
  permissions JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create users table
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255),
  role_id UUID REFERENCES user_roles(id),
  region_id UUID REFERENCES regions(id),
  display_name VARCHAR(100),
  employee_id VARCHAR(50),
  is_active BOOLEAN DEFAULT TRUE,
  last_login TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create wsc_sequences table for tracking WSC code sequences per region
CREATE TABLE IF NOT EXISTS wsc_sequences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id UUID REFERENCES regions(id) ON DELETE CASCADE UNIQUE,
  current_sequence INTEGER DEFAULT 0 NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create kit_part_sequences table for tracking kit part number sequences
CREATE TABLE IF NOT EXISTS kit_part_sequences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_code VARCHAR(10) UNIQUE NOT NULL,
  current_sequence INTEGER DEFAULT 0 NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create field_fixes table
CREATE TABLE IF NOT EXISTS field_fixes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  wsc_code VARCHAR(20) UNIQUE,
  kit_part_number VARCHAR(50),
  mftbc_accounting_order VARCHAR(50),
  campaign_type VARCHAR(50) NOT NULL CHECK (campaign_type IN ('Service', 'Recall', 'Fix Before Registration')),
  severity VARCHAR(20) NOT NULL CHECK (severity IN ('High', 'Medium', 'Low')),
  status VARCHAR(30) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_qm_l4', 'pending_cshq', 'pending_rc', 'pending_gd', 'released', 'hold', 'archived', 'returned')),
  region_id UUID REFERENCES regions(id),
  country_id UUID REFERENCES countries(id),
  vehicle_model_id UUID REFERENCES vehicle_models(id),
  aggregate_id UUID REFERENCES aggregates(id),
  sub_aggregate_id UUID REFERENCES sub_aggregates(id),
  pqr_trp_number VARCHAR(50),
  qm_release_date DATE,
  target_end_date DATE,
  labor_hours NUMERIC(5, 2) DEFAULT 0,
  total_vins INTEGER DEFAULT 0,
  completed_vins INTEGER DEFAULT 0,
  parts_not_applicable BOOLEAN DEFAULT FALSE,
  version VARCHAR(50) DEFAULT 'Original',
  remarks TEXT,
  created_by UUID REFERENCES users(id),
  updated_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create field_fix_parts table
CREATE TABLE IF NOT EXISTS field_fix_parts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  field_fix_id UUID REFERENCES field_fixes(id) ON DELETE CASCADE,
  part_number VARCHAR(50) NOT NULL,
  description TEXT,
  quantity_per_vin INTEGER DEFAULT 1,
  order_type VARCHAR(20) NOT NULL DEFAULT 'FOC' CHECK (order_type IN ('FOC', 'Billable')),
  is_alternative BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create field_fix_vins table
CREATE TABLE IF NOT EXISTS field_fix_vins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  field_fix_id UUID REFERENCES field_fixes(id) ON DELETE CASCADE,
  vin VARCHAR(50) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'not_applicable')),
  completion_date TIMESTAMPTZ,
  dealer_code VARCHAR(20),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(field_fix_id, vin)
);

-- Create field_fix_documents table
CREATE TABLE IF NOT EXISTS field_fix_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  field_fix_id UUID REFERENCES field_fixes(id) ON DELETE CASCADE,
  document_type VARCHAR(50) NOT NULL CHECK (document_type IN ('cover_letter', 'work_order', 'vin_list', 'qm_document', 'region_document', 'other')),
  file_name VARCHAR(255) NOT NULL,
  file_path VARCHAR(500) NOT NULL,
  file_size INTEGER,
  mime_type VARCHAR(100),
  is_auto_generated BOOLEAN DEFAULT FALSE,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create approval_workflow table
CREATE TABLE IF NOT EXISTS approval_workflow (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  field_fix_id UUID REFERENCES field_fixes(id) ON DELETE CASCADE,
  step INTEGER NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('QM_USER', 'QM_L4', 'CSHQ', 'RC', 'GD')),
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'returned', 'skipped')),
  approver_id UUID REFERENCES users(id),
  comments TEXT,
  action_date TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_field_fixes_status ON field_fixes(status);
CREATE INDEX IF NOT EXISTS idx_field_fixes_campaign_type ON field_fixes(campaign_type);
CREATE INDEX IF NOT EXISTS idx_field_fixes_region_id ON field_fixes(region_id);
CREATE INDEX IF NOT EXISTS idx_field_fixes_created_by ON field_fixes(created_by);
CREATE INDEX IF NOT EXISTS idx_field_fix_vins_field_fix_id ON field_fix_vins(field_fix_id);
CREATE INDEX IF NOT EXISTS idx_field_fix_vins_vin ON field_fix_vins(vin);
CREATE INDEX IF NOT EXISTS idx_field_fix_parts_field_fix_id ON field_fix_parts(field_fix_id);
CREATE INDEX IF NOT EXISTS idx_approval_workflow_field_fix_id ON approval_workflow(field_fix_id);
CREATE INDEX IF NOT EXISTS idx_field_fix_documents_field_fix_id ON field_fix_documents(field_fix_id);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_countries_region_id ON countries(region_id);
CREATE INDEX IF NOT EXISTS idx_sub_aggregates_aggregate_id ON sub_aggregates(aggregate_id);

-- Insert initial data for regions (based on BRD)
INSERT INTO regions (code, name, description) VALUES
  ('C10', 'NAFTA', 'North American Free Trade Agreement region'),
  ('C11', 'NZ', 'New Zealand'),
  ('C12', 'Malaysia', 'Malaysia'),
  ('C13', 'Taiwan', 'Taiwan'),
  ('C14', 'Turkey', 'Turkey'),
  ('C00', 'Others', 'Other regions')
ON CONFLICT (code) DO NOTHING;

-- Insert initial data for vehicle models (segment = first 2 digits of seihin code)
INSERT INTO vehicle_models (category, model_code, name, description) VALUES
  ('Truck', 'HDT', 'HDT', 'Heavy Duty Truck'),
  ('Truck', 'MDT', 'MDT', 'Medium Duty Truck'),
  ('Truck', 'LDT', 'LDT', 'Light Duty Truck'),
  ('Bus', 'HDB', 'HDB', 'Heavy Duty Bus'),
  ('Bus', 'MDB', 'MDB', 'Medium Duty Bus'),
  ('Bus', 'LDB', 'LDB', 'Light Duty Bus')
ON CONFLICT (model_code) DO NOTHING;

-- Insert initial data for user roles
INSERT INTO user_roles (name, description, permissions) VALUES
  ('QM_MFTBC', 'QM MFTBC User - Field Fix Creator', '{"create": true, "edit": true, "view": true, "approve": false}'),
  ('QM_L4', 'QM L4 Approver', '{"create": false, "edit": false, "view": true, "approve": true}'),
  ('CSHQ', 'CS-HQ User', '{"create": false, "edit": true, "view": true, "approve": true}'),
  ('RC_MPC', 'RC/MPC User', '{"create": false, "edit": false, "view": true, "approve": true}'),
  ('GD_ADMIN', 'GD Admin', '{"create": false, "edit": true, "view": true, "approve": true}'),
  ('ADMIN', 'Super Admin', '{"create": true, "edit": true, "view": true, "approve": true, "admin": true}'),
  ('VIEWER', 'Field Fix Viewer', '{"create": false, "edit": false, "view": true, "approve": false}')
ON CONFLICT (name) DO NOTHING;

-- Insert initial data for common aggregates
INSERT INTO aggregates (name, description) VALUES
  ('Engine', 'Engine system components'),
  ('Transmission', 'Transmission system components'),
  ('Brake System', 'Braking system components'),
  ('Steering', 'Steering system components'),
  ('Electrical', 'Electrical system components'),
  ('Suspension', 'Suspension system components'),
  ('Exhaust', 'Exhaust system components'),
  ('Fuel System', 'Fuel system components'),
  ('Cooling System', 'Cooling system components'),
  ('Body', 'Body and chassis components')
ON CONFLICT (name) DO NOTHING;

-- Initialize WSC sequences for each region
INSERT INTO wsc_sequences (region_id, current_sequence)
SELECT id, 0 FROM regions
ON CONFLICT (region_id) DO NOTHING;

-- Initialize kit part sequences for each model code
INSERT INTO kit_part_sequences (model_code, current_sequence)
SELECT model_code, 0 FROM vehicle_models
ON CONFLICT (model_code) DO NOTHING;

-- Create function to generate WSC code
CREATE OR REPLACE FUNCTION generate_wsc_code(p_region_id UUID)
RETURNS VARCHAR(20)
LANGUAGE plpgsql
AS $$
DECLARE
  v_region_code VARCHAR(10);
  v_next_sequence INTEGER;
  v_wsc_code VARCHAR(20);
BEGIN
  SELECT code INTO v_region_code FROM regions WHERE id = p_region_id;

  IF v_region_code IS NULL THEN
    RAISE EXCEPTION 'Invalid region ID';
  END IF;

  UPDATE wsc_sequences
  SET current_sequence = current_sequence + 1, updated_at = NOW()
  WHERE region_id = p_region_id
  RETURNING current_sequence INTO v_next_sequence;

  IF v_next_sequence IS NULL THEN
    INSERT INTO wsc_sequences (region_id, current_sequence)
    VALUES (p_region_id, 1)
    RETURNING current_sequence INTO v_next_sequence;
  END IF;

  v_wsc_code := v_region_code || '-' || LPAD(v_next_sequence::TEXT, 3, '0');

  RETURN v_wsc_code;
END;
$$;

-- Create function to generate kit part number
CREATE OR REPLACE FUNCTION generate_kit_part_number(p_model_code VARCHAR(10))
RETURNS VARCHAR(50)
LANGUAGE plpgsql
AS $$
DECLARE
  v_next_sequence INTEGER;
  v_kit_part_number VARCHAR(50);
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vehicle_models WHERE model_code = p_model_code) THEN
    RAISE EXCEPTION 'Invalid model code';
  END IF;

  UPDATE kit_part_sequences
  SET current_sequence = current_sequence + 1, updated_at = NOW()
  WHERE model_code = p_model_code
  RETURNING current_sequence INTO v_next_sequence;

  IF v_next_sequence IS NULL THEN
    INSERT INTO kit_part_sequences (model_code, current_sequence)
    VALUES (p_model_code, 1)
    RETURNING current_sequence INTO v_next_sequence;
  END IF;

  v_kit_part_number := p_model_code || LPAD(v_next_sequence::TEXT, 3, '0') || 'A01EX';

  RETURN v_kit_part_number;
END;
$$;

-- Create function to calculate target end date based on campaign type
CREATE OR REPLACE FUNCTION calculate_target_end_date(p_release_date DATE, p_campaign_type VARCHAR(50))
RETURNS DATE
LANGUAGE plpgsql
AS $$
BEGIN
  IF p_campaign_type = 'Recall' THEN
    RETURN p_release_date + INTERVAL '1 year';
  ELSE
    RETURN p_release_date + INTERVAL '3 years';
  END IF;
END;
$$;

-- Create migrations tracking table
CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(50) PRIMARY KEY,
  applied_at TIMESTAMPTZ DEFAULT NOW()
);

-- Record this migration
INSERT INTO schema_migrations (version) VALUES ('001_create_field_fix_schema')
ON CONFLICT (version) DO NOTHING;
