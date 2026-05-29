-- Align field-fix `regions` (WSC / CS-HQ region-wise documents) with gd_regioncenter codes:
-- AME, APAC, EU, MEA, DOM, RIZON — same naming as Region_Vs_Country_Mapping / gd_regioncenter.
-- Preserves region UUIDs so field_fix_region_releases and wsc_sequences stay valid.

-- 1) Rename in place (legacy C10/C00/… → RC codes)
UPDATE regions SET code = 'AME', name = 'Americas', description = 'Americas (WSC / CS-HQ; legacy NAFTA/C10)', updated_at = NOW() WHERE code = 'C10';
UPDATE regions SET code = 'APAC', name = 'Asia Pacific', description = 'Asia Pacific (WSC / CS-HQ; legacy Others/C00)', updated_at = NOW() WHERE code = 'C00';
UPDATE regions SET code = 'EU', name = 'Europe', description = 'Europe (WSC / CS-HQ; legacy NZ/C11 row)', updated_at = NOW() WHERE code = 'C11';
UPDATE regions SET code = 'MEA', name = 'Middle East Africa', description = 'Middle East Africa (WSC / CS-HQ; legacy Malaysia/C12 row)', updated_at = NOW() WHERE code = 'C12';
UPDATE regions SET code = 'DOM', name = 'Domestic Market (Japan)', description = 'Domestic Market Japan (WSC / CS-HQ; legacy Taiwan/C13 row)', updated_at = NOW() WHERE code = 'C13';
UPDATE regions SET code = 'RIZON', name = 'RIZON', description = 'RIZON markets (WSC / CS-HQ; legacy Turkey/C14 row)', updated_at = NOW() WHERE code = 'C14';

-- 2) Point master-data countries at the correct macro region (by country code)
UPDATE countries c
SET region_id = r.region_id
FROM (SELECT id AS region_id FROM regions WHERE code = 'APAC' LIMIT 1) r
WHERE c.code IN ('NZ', 'MY', 'TW', 'IN', 'TH', 'ID', 'PH', 'VN', 'SG', 'BD');

UPDATE countries c
SET region_id = r.region_id
FROM (SELECT id AS region_id FROM regions WHERE code = 'EU' LIMIT 1) r
WHERE c.code = 'TR';

UPDATE countries c
SET region_id = r.region_id
FROM (SELECT id AS region_id FROM regions WHERE code = 'AME' LIMIT 1) r
WHERE c.code IN ('US', 'CA', 'MX');

-- Japan under DOM (for WSC picker / consistency)
INSERT INTO countries (region_id, code, name)
SELECT r.id, 'JP', 'Japan'
FROM regions r
WHERE r.code = 'DOM'
  AND NOT EXISTS (SELECT 1 FROM countries c WHERE c.code = 'JP')
ON CONFLICT (region_id, code) DO NOTHING;

-- 3) Rewrite stored WSC strings on field fixes (hyphen and legacy non-hyphen patterns).
-- Order: longer numeric prefixes first to avoid partial overlaps.
UPDATE field_fixes SET wsc_code = REPLACE(wsc_code, 'C14-', 'RIZON-'), updated_at = NOW() WHERE wsc_code LIKE '%C14-%';
UPDATE field_fixes SET wsc_code = REPLACE(wsc_code, 'C13-', 'DOM-'), updated_at = NOW() WHERE wsc_code LIKE '%C13-%';
UPDATE field_fixes SET wsc_code = REPLACE(wsc_code, 'C12-', 'MEA-'), updated_at = NOW() WHERE wsc_code LIKE '%C12-%';
UPDATE field_fixes SET wsc_code = REPLACE(wsc_code, 'C11-', 'EU-'), updated_at = NOW() WHERE wsc_code LIKE '%C11-%';
UPDATE field_fixes SET wsc_code = REPLACE(wsc_code, 'C10-', 'AME-'), updated_at = NOW() WHERE wsc_code LIKE '%C10-%';
UPDATE field_fixes SET wsc_code = REPLACE(wsc_code, 'C00-', 'APAC-'), updated_at = NOW() WHERE wsc_code LIKE '%C00-%';

UPDATE field_fixes SET wsc_code = REPLACE(wsc_code, 'C14', 'RIZON'), updated_at = NOW() WHERE wsc_code LIKE '%C14%';
UPDATE field_fixes SET wsc_code = REPLACE(wsc_code, 'C13', 'DOM'), updated_at = NOW() WHERE wsc_code LIKE '%C13%';
UPDATE field_fixes SET wsc_code = REPLACE(wsc_code, 'C12', 'MEA'), updated_at = NOW() WHERE wsc_code LIKE '%C12%';
UPDATE field_fixes SET wsc_code = REPLACE(wsc_code, 'C11', 'EU'), updated_at = NOW() WHERE wsc_code LIKE '%C11%';
UPDATE field_fixes SET wsc_code = REPLACE(wsc_code, 'C10', 'AME'), updated_at = NOW() WHERE wsc_code LIKE '%C10%';
UPDATE field_fixes SET wsc_code = REPLACE(wsc_code, 'C00', 'APAC'), updated_at = NOW() WHERE wsc_code LIKE '%C00%';

INSERT INTO schema_migrations (version) VALUES ('051_align_wsc_regions_with_rc_centers')
ON CONFLICT (version) DO NOTHING;
