-- Point countries still on legacy BRD region rows (C00, C10, …) at canonical WSC regions (APAC, AME, …).
-- Idempotent; safe when 051 renamed rows in place (no-op) or when legacy rows coexist (common in dev DBs).

-- Remap legacy region FKs (run repair_country_region_mapping.js for dedupe + full sheet upsert).

UPDATE countries c
SET region_id = r_canon.id, updated_at = NOW()
FROM regions r_legacy
JOIN regions r_canon ON (
  (r_legacy.code = 'C00' AND r_canon.code = 'APAC')
  OR (r_legacy.code = 'C10' AND r_canon.code = 'AME')
  OR (r_legacy.code = 'C11' AND r_canon.code = 'EU')
  OR (r_legacy.code = 'C12' AND r_canon.code = 'MEA')
  OR (r_legacy.code = 'C13' AND r_canon.code = 'DOM')
  OR (r_legacy.code = 'C14' AND r_canon.code = 'RIZON')
)
WHERE c.region_id = r_legacy.id;

INSERT INTO schema_migrations (version) VALUES ('087_repair_legacy_country_region_ids')
ON CONFLICT (version) DO NOTHING;
