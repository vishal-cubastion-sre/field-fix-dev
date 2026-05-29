-- Migration: Replace existing user schema with comprehensive RBAC schema
-- This migration drops the existing simple users and user_roles tables
-- and creates the new RBAC-based schema

-- Drop existing user-related tables if they exist (backup first if needed)
-- Note: We need to handle field_fixes table carefully - update foreign keys instead of dropping
DROP TABLE IF EXISTS users CASCADE;
DROP TABLE IF EXISTS user_roles CASCADE;

-- Create roles table (RBAC)
CREATE TABLE IF NOT EXISTS roles (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  code VARCHAR(100) NOT NULL UNIQUE,
  description TEXT,
  is_system_role BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_roles_code ON roles(code);

-- Create modules table
CREATE TABLE IF NOT EXISTS modules (
  id SERIAL PRIMARY KEY,
  key VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  parent_key VARCHAR(100) NULL,
  "order" INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  FOREIGN KEY (parent_key) REFERENCES modules(key) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_modules_key ON modules(key);
CREATE INDEX IF NOT EXISTS idx_modules_parent_key ON modules(parent_key);
CREATE INDEX IF NOT EXISTS idx_modules_is_active ON modules(is_active);

-- Create users table (comprehensive RBAC version)
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  language VARCHAR(10) DEFAULT 'en',
  sso_id VARCHAR(255) NULL,
  mobile VARCHAR(20) NULL,
  address TEXT NULL,
  region VARCHAR(100) NULL,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_is_active ON users(is_active);
CREATE INDEX IF NOT EXISTS idx_users_sso_id ON users(sso_id);
CREATE INDEX IF NOT EXISTS idx_users_region ON users(region);

-- Create user_roles junction table (many-to-many)
CREATE TABLE IF NOT EXISTS user_roles (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  role_id INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, role_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_role_id ON user_roles(role_id);

-- Update field_fixes table to use INTEGER for user references instead of UUID
-- First, drop existing foreign key constraints if they exist
DO $$
BEGIN
  -- Drop foreign key constraint on created_by if it exists
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints 
    WHERE constraint_name = 'field_fixes_created_by_fkey'
  ) THEN
    ALTER TABLE field_fixes DROP CONSTRAINT field_fixes_created_by_fkey;
  END IF;
  
  -- Drop foreign key constraint on updated_by if it exists
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints 
    WHERE constraint_name = 'field_fixes_updated_by_fkey'
  ) THEN
    ALTER TABLE field_fixes DROP CONSTRAINT field_fixes_updated_by_fkey;
  END IF;
END $$;

-- Alter created_by and updated_by columns to INTEGER if they are UUID
DO $$
BEGIN
  -- Check if created_by is UUID type and convert
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'field_fixes' AND column_name = 'created_by' AND data_type = 'uuid'
  ) THEN
    -- Convert UUID to INTEGER (this will lose data, but new schema uses INTEGER)
    ALTER TABLE field_fixes ALTER COLUMN created_by TYPE INTEGER USING NULL;
  ELSIF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'field_fixes' AND column_name = 'created_by'
  ) THEN
    ALTER TABLE field_fixes ADD COLUMN created_by INTEGER;
  END IF;
  
  -- Check if updated_by is UUID type and convert
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'field_fixes' AND column_name = 'updated_by' AND data_type = 'uuid'
  ) THEN
    ALTER TABLE field_fixes ALTER COLUMN updated_by TYPE INTEGER USING NULL;
  ELSIF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'field_fixes' AND column_name = 'updated_by'
  ) THEN
    ALTER TABLE field_fixes ADD COLUMN updated_by INTEGER;
  END IF;
END $$;

-- Add foreign key constraints to new users table
ALTER TABLE field_fixes 
  ADD CONSTRAINT field_fixes_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id),
  ADD CONSTRAINT field_fixes_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES users(id);

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('022_replace_user_schema')
ON CONFLICT (version) DO NOTHING;

