-- Migration: Create api_registry table

CREATE TABLE IF NOT EXISTS api_registry (
  id SERIAL PRIMARY KEY,
  method VARCHAR(10) NOT NULL CHECK (method IN ('GET', 'POST', 'PUT', 'DELETE', 'PATCH')),
  path VARCHAR(500) NOT NULL,
  module_key VARCHAR(100) NOT NULL,
  required_access VARCHAR(10) NOT NULL DEFAULT 'READ' CHECK (required_access IN ('READ', 'FULL')),
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(method, path),
  FOREIGN KEY (module_key) REFERENCES modules(key) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_api_registry_module_key ON api_registry(module_key);
CREATE INDEX IF NOT EXISTS idx_api_registry_is_active ON api_registry(is_active);

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('024_create_api_registry_table')
ON CONFLICT (version) DO NOTHING;

