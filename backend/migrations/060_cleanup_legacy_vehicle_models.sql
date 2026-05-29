-- Remove vehicle_models created by older D2S imports (Excel "Description" rows).
-- Seihin/hanbai rows for those IDs cascade away. Skip rows still referenced by field_fixes or master CFT.

DELETE FROM vehicle_models vm
WHERE vm.model_code NOT IN ('HDT', 'MDT', 'LDT', 'HDB', 'MDB', 'LDB')
  AND NOT EXISTS (SELECT 1 FROM field_fixes ff WHERE ff.vehicle_model_id = vm.id)
  AND NOT EXISTS (SELECT 1 FROM master_cft_data m WHERE m.vehicle_model_id = vm.id);

INSERT INTO schema_migrations (version) VALUES ('060_cleanup_legacy_vehicle_models')
ON CONFLICT (version) DO NOTHING;
