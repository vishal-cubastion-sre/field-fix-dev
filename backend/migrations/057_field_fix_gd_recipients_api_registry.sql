-- Register RC field fix "GD recipients" endpoint for RBAC (avoids 403 when seed was not re-run).
INSERT INTO api_registry (method, path, module_key, required_access, is_active)
VALUES ('GET', '/api/field-fixes/:id/gd-recipients', 'CREATE_NEW_FIELD_FIX', 'READ', TRUE)
ON CONFLICT (method, path) DO UPDATE SET
  module_key = EXCLUDED.module_key,
  required_access = EXCLUDED.required_access,
  is_active = EXCLUDED.is_active,
  updated_at = NOW();

INSERT INTO schema_migrations (version) VALUES ('057_field_fix_gd_recipients_api_registry')
ON CONFLICT (version) DO NOTHING;
