-- Register CS-HQ return-to-QM-creator endpoint for RBAC (avoids 403 when seed was not re-run).
INSERT INTO api_registry (method, path, module_key, required_access, is_active)
VALUES ('POST', '/api/field-fixes/:id/cshq-return-to-qm-creator', 'NEW_FIELD_FIX_FROM_CSHQ', 'FULL', TRUE)
ON CONFLICT (method, path) DO UPDATE SET
  module_key = EXCLUDED.module_key,
  required_access = EXCLUDED.required_access,
  is_active = EXCLUDED.is_active,
  updated_at = NOW();

INSERT INTO schema_migrations (version) VALUES ('058_cshq_return_to_qm_creator_api_registry')
ON CONFLICT (version) DO NOTHING;
