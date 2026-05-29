-- Align vehicle_models with 3-letter codes; seihin_code first 2 chars = segment (22,24,26,32,34,33)

-- 1) Kit part sequences: rename legacy 2-letter model_code keys
UPDATE kit_part_sequences SET model_code = 'HDT' WHERE model_code = 'HT';
UPDATE kit_part_sequences SET model_code = 'MDT' WHERE model_code = 'MT';
UPDATE kit_part_sequences SET model_code = 'LDT' WHERE model_code = 'LT';
UPDATE kit_part_sequences SET model_code = 'HDB' WHERE model_code = 'HB';
UPDATE kit_part_sequences SET model_code = 'MDB' WHERE model_code = 'MB';
UPDATE kit_part_sequences SET model_code = 'LDB' WHERE model_code = 'LB';

-- 2) vehicle_models: same rename (preserves id / FKs)
UPDATE vehicle_models SET model_code = 'HDT', name = 'HDT', description = 'Heavy Duty Truck' WHERE model_code = 'HT';
UPDATE vehicle_models SET model_code = 'MDT', name = 'MDT', description = 'Medium Duty Truck' WHERE model_code = 'MT';
UPDATE vehicle_models SET model_code = 'LDT', name = 'LDT', description = 'Light Duty Truck' WHERE model_code = 'LT';
UPDATE vehicle_models SET model_code = 'HDB', name = 'HDB', description = 'Heavy Duty Bus' WHERE model_code = 'HB';
UPDATE vehicle_models SET model_code = 'MDB', name = 'MDB', description = 'Medium Duty Bus' WHERE model_code = 'MB';
UPDATE vehicle_models SET model_code = 'LDB', name = 'LDB', description = 'Light Duty Bus' WHERE model_code = 'LB';

-- 3) Seihin codes: segment prefix + stable suffix (UI uses first 2 chars as segment_code)
INSERT INTO seihin_codes (vehicle_model_id, seihin_code)
SELECT vm.id, v.seihin
FROM vehicle_models vm
JOIN (VALUES
  ('HDT', '22100001'),
  ('MDT', '24100001'),
  ('LDT', '26100001'),
  ('HDB', '32100001'),
  ('MDB', '34100001'),
  ('LDB', '33100001')
) AS v(code, seihin) ON vm.model_code = v.code
ON CONFLICT (vehicle_model_id) DO UPDATE SET seihin_code = EXCLUDED.seihin_code;

-- 4) Hanbai codes: parallel series (distinct from seihin but same segment prefix)
INSERT INTO hanbai_codes (vehicle_model_id, hanbai_code)
SELECT vm.id, v.hanbai
FROM vehicle_models vm
JOIN (VALUES
  ('HDT', '22110001'),
  ('MDT', '24110001'),
  ('LDT', '26110001'),
  ('HDB', '32110001'),
  ('MDB', '34110001'),
  ('LDB', '33110001')
) AS v(code, hanbai) ON vm.model_code = v.code
ON CONFLICT (vehicle_model_id) DO UPDATE SET hanbai_code = EXCLUDED.hanbai_code;

INSERT INTO schema_migrations (version) VALUES ('059_vehicle_models_segment_codes')
ON CONFLICT (version) DO NOTHING;
