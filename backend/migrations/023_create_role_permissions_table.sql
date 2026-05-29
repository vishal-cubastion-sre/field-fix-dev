-- Migration: Create role_permissions table

CREATE TABLE IF NOT EXISTS role_permissions (
  id SERIAL PRIMARY KEY,
  role_id INTEGER NOT NULL,
  module_key VARCHAR(100) NOT NULL,
  access VARCHAR(10) NOT NULL DEFAULT 'NONE' CHECK (access IN ('FULL', 'READ', 'NONE')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(role_id, module_key),
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  FOREIGN KEY (module_key) REFERENCES modules(key) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_role_permissions_role_id ON role_permissions(role_id);
CREATE INDEX IF NOT EXISTS idx_role_permissions_module_key ON role_permissions(module_key);

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('023_create_role_permissions_table')
ON CONFLICT (version) DO NOTHING;

