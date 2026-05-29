-- Ensure the six segment vehicle models exist (repairs DBs where D2S or legacy data removed them).
INSERT INTO vehicle_models (category, model_code, name, description) VALUES
  ('Truck', 'HDT', 'HDT', 'Heavy Duty Truck'),
  ('Truck', 'MDT', 'MDT', 'Medium Duty Truck'),
  ('Truck', 'LDT', 'LDT', 'Light Duty Truck'),
  ('Bus', 'HDB', 'HDB', 'Heavy Duty Bus'),
  ('Bus', 'MDB', 'MDB', 'Medium Duty Bus'),
  ('Bus', 'LDB', 'LDB', 'Light Duty Bus')
ON CONFLICT (model_code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category;

INSERT INTO kit_part_sequences (model_code, current_sequence)
SELECT vm.model_code, 0
FROM vehicle_models vm
WHERE vm.model_code IN ('HDT', 'MDT', 'LDT', 'HDB', 'MDB', 'LDB')
ON CONFLICT (model_code) DO NOTHING;

INSERT INTO schema_migrations (version) VALUES ('061_ensure_canonical_vehicle_models')
ON CONFLICT (version) DO NOTHING;
