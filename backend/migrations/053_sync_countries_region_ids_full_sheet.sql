-- Align master `countries.region_id` with Region_Vs_Country_Mapping (same as user-management seeder).
-- 051 only updated a small subset (e.g. US/CA/MX, APAC list, TR→EU). Germany, UK, and most EU rows
-- were never in 002 sample data or kept a stale UUID — CS-HQ then had no `effective_region_id` for those VINs.

-- --- AME ---
UPDATE countries c
SET region_id = r.id, updated_at = NOW()
FROM regions r
WHERE r.code = 'AME'
  AND UPPER(TRIM(c.code)) IN (
    'AI', 'AG', 'AW', 'BS', 'BB', 'BZ', 'BM', 'BO', 'VG', 'CA', 'CL', 'CO', 'CR', 'CU', 'DM', 'DO',
    'EC', 'SV', 'KY', 'GD', 'GT', 'GY', 'HT', 'HN', 'JM', 'MX', 'MS', 'NI', 'PA', 'PY', 'PE', 'PR',
    'KN', 'LC', 'VC', 'SR', 'TT', 'TC', 'US', 'UY', 'VE', 'MTEA', 'MFTA'
  );

-- --- APAC ---
UPDATE countries c
SET region_id = r.id, updated_at = NOW()
FROM regions r
WHERE r.code = 'APAC'
  AND UPPER(TRIM(c.code)) IN (
    'AU', 'BD', 'BT', 'BN', 'KH', 'CN', 'TL', 'FJ', 'HK', 'ID', 'LA', 'MO', 'MY', 'MN', 'MM', 'NZ',
    'PG', 'PH', 'WS', 'SG', 'LK', 'MV', 'TW', 'TH', 'VU', 'VN'
  );

-- --- DOM ---
UPDATE countries c
SET region_id = r.id, updated_at = NOW()
FROM regions r
WHERE r.code = 'DOM'
  AND UPPER(TRIM(c.code)) = 'JP';

-- --- EU (includes Germany DE, United Kingdom GB per business mapping) ---
UPDATE countries c
SET region_id = r.id, updated_at = NOW()
FROM regions r
WHERE r.code = 'EU'
  AND UPPER(TRIM(c.code)) IN (
    'AL', 'AD', 'AM', 'AT', 'AZ', 'BE', 'BA', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'GE',
    'DE', 'GI', 'GR', 'HU', 'IE', 'IL', 'IT', 'KZ', 'XK', 'LV', 'LI', 'LT', 'LU', 'MT', 'MC', 'ME',
    'NL', 'MK', 'NO', 'PL', 'PT', 'RO', 'RU', 'SM', 'RS', 'SK', 'SI', 'ES', 'SE', 'CH', 'TR', 'GB',
    'VA'
  );

-- --- MEA ---
UPDATE countries c
SET region_id = r.id, updated_at = NOW()
FROM regions r
WHERE r.code = 'MEA'
  AND UPPER(TRIM(c.code)) IN (
    'DZ', 'AO', 'BH', 'BJ', 'BW', 'CM', 'TD', 'CG', 'CI', 'CD', 'DJ', 'EG', 'ER', 'ET', 'GA', 'GH',
    'GN', 'IR', 'IQ', 'JO', 'KE', 'KW', 'LB', 'LS', 'LR', 'MG', 'MW', 'ML', 'MU', 'MA', 'MZ', 'NA',
    'NE', 'NG', 'OM', 'PK', 'QA', 'RW', 'ST', 'SA', 'SN', 'SC', 'SL', 'ZA', 'SS', 'SD', 'SZ', 'TZ',
    'TG', 'AE', 'UG', 'YE', 'ZM', 'ZW'
  );

-- --- RIZON ---
UPDATE countries c
SET region_id = r.id, updated_at = NOW()
FROM regions r
WHERE r.code = 'RIZON'
  AND UPPER(TRIM(c.code)) IN ('RZN_CA', 'RZN_US');

-- Insert Germany & UK (and any other EU row from sheet) if missing from `countries` entirely
INSERT INTO countries (region_id, code, name)
SELECT eu.id, v.code, v.name
FROM (SELECT id FROM regions WHERE code = 'EU' LIMIT 1) eu
CROSS JOIN (
  VALUES
    ('AL', 'Albania'),
    ('AD', 'Andorra'),
    ('AM', 'Armenia'),
    ('AT', 'Austria'),
    ('AZ', 'Azerbaijan'),
    ('BE', 'Belgium'),
    ('BA', 'Bosnia & Herzegovina'),
    ('BG', 'Bulgaria'),
    ('HR', 'Croatia'),
    ('CY', 'Cyprus'),
    ('CZ', 'Czech Republic'),
    ('DK', 'Denmark'),
    ('EE', 'Estonia'),
    ('FI', 'Finland'),
    ('FR', 'France'),
    ('GE', 'Georgia'),
    ('DE', 'Germany'),
    ('GI', 'Gibraltar'),
    ('GR', 'Greece'),
    ('HU', 'Hungary'),
    ('IE', 'Ireland'),
    ('IL', 'Israel'),
    ('IT', 'Italy'),
    ('KZ', 'Kazakhstan'),
    ('XK', 'Kosovo'),
    ('LV', 'Latvia'),
    ('LI', 'Liechtenstein'),
    ('LT', 'Lithuania'),
    ('LU', 'Luxembourg'),
    ('MT', 'Malta'),
    ('MC', 'Monaco'),
    ('ME', 'Montenegro'),
    ('NL', 'Netherlands'),
    ('MK', 'North Macedonia'),
    ('NO', 'Norway'),
    ('PL', 'Poland'),
    ('PT', 'Portugal'),
    ('RO', 'Romania'),
    ('RU', 'Russia (Whitespot)'),
    ('SM', 'San Marino'),
    ('RS', 'Serbia'),
    ('SK', 'Slovakia (Slovak Republic)'),
    ('SI', 'Slovenia'),
    ('ES', 'Spain'),
    ('SE', 'Sweden'),
    ('CH', 'Switzerland'),
    ('TR', 'Turkey'),
    ('GB', 'United Kingdom'),
    ('VA', 'Vatican')
) AS v(code, name)
WHERE NOT EXISTS (
  SELECT 1 FROM countries c WHERE UPPER(TRIM(c.code)) = UPPER(TRIM(v.code))
);

INSERT INTO schema_migrations (version) VALUES ('053_sync_countries_region_ids_full_sheet');
