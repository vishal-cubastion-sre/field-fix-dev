-- BRD §1.6 / §1.10: WSC strings are six market buckets (C10–C14, C00) + 3-digit sequence per bucket.
-- CS/RC operational regions (AME, APAC, EU, …) stay on `regions`; WSC prefixes are decoupled.

-- 1) Market buckets (BRD naming)
CREATE TABLE IF NOT EXISTS wsc_market_buckets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(4) NOT NULL UNIQUE CHECK (code IN ('C10', 'C11', 'C12', 'C13', 'C14', 'C00')),
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

INSERT INTO wsc_market_buckets (code, name, sort_order) VALUES
  ('C10', 'NAFTA', 10),
  ('C11', 'New Zealand', 11),
  ('C12', 'Malaysia', 12),
  ('C13', 'Taiwan', 13),
  ('C14', 'Turkey', 14),
  ('C00', 'Other countries', 100)
ON CONFLICT (code) DO NOTHING;

-- 2) One rolling sequence per bucket (replaces using regions.code for WSC prefix)
CREATE TABLE IF NOT EXISTS wsc_bucket_sequences (
  wsc_market_bucket_id UUID PRIMARY KEY REFERENCES wsc_market_buckets(id) ON DELETE CASCADE,
  current_sequence INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO wsc_bucket_sequences (wsc_market_bucket_id, current_sequence, updated_at)
SELECT b.id, COALESCE(ws.current_sequence, 0), NOW()
FROM wsc_market_buckets b
JOIN regions r ON (
  (b.code = 'C10' AND r.code = 'AME') OR
  (b.code = 'C00' AND r.code = 'APAC') OR
  (b.code = 'C11' AND r.code = 'EU') OR
  (b.code = 'C12' AND r.code = 'MEA') OR
  (b.code = 'C13' AND r.code = 'DOM') OR
  (b.code = 'C14' AND r.code = 'RIZON')
)
LEFT JOIN wsc_sequences ws ON ws.region_id = r.id
ON CONFLICT (wsc_market_bucket_id) DO UPDATE SET
  current_sequence = GREATEST(wsc_bucket_sequences.current_sequence, EXCLUDED.current_sequence),
  updated_at = NOW();

-- Ensure every bucket has a sequence row
INSERT INTO wsc_bucket_sequences (wsc_market_bucket_id, current_sequence)
SELECT id, 0 FROM wsc_market_buckets b
WHERE NOT EXISTS (
  SELECT 1 FROM wsc_bucket_sequences s WHERE s.wsc_market_bucket_id = b.id
);

-- 3) Countries: which BRD bucket applies (independent of CS region_id)
ALTER TABLE countries ADD COLUMN IF NOT EXISTS wsc_market_bucket_id UUID REFERENCES wsc_market_buckets(id);

UPDATE countries c
SET wsc_market_bucket_id = b.id
FROM wsc_market_buckets b
WHERE b.code = 'C10' AND c.code IN ('US', 'CA', 'MX');

UPDATE countries c
SET wsc_market_bucket_id = b.id
FROM wsc_market_buckets b
WHERE b.code = 'C11' AND c.code = 'NZ';

UPDATE countries c
SET wsc_market_bucket_id = b.id
FROM wsc_market_buckets b
WHERE b.code = 'C12' AND c.code = 'MY';

UPDATE countries c
SET wsc_market_bucket_id = b.id
FROM wsc_market_buckets b
WHERE b.code = 'C13' AND c.code = 'TW';

UPDATE countries c
SET wsc_market_bucket_id = b.id
FROM wsc_market_buckets b
WHERE b.code = 'C14' AND c.code = 'TR';

UPDATE countries c
SET wsc_market_bucket_id = b.id
FROM wsc_market_buckets b
WHERE b.code = 'C00' AND c.wsc_market_bucket_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_countries_wsc_market_bucket_id ON countries(wsc_market_bucket_id);

-- 4) Core generator: bucket code + 3 digits (e.g. C00751, C10752)
CREATE OR REPLACE FUNCTION generate_wsc_code_for_bucket(p_wsc_market_bucket_id UUID)
RETURNS VARCHAR(20)
LANGUAGE plpgsql
AS $$
DECLARE
  v_bucket_code VARCHAR(4);
  v_next_sequence INTEGER;
  v_wsc_code VARCHAR(20);
BEGIN
  SELECT code INTO v_bucket_code FROM wsc_market_buckets WHERE id = p_wsc_market_bucket_id;

  IF v_bucket_code IS NULL THEN
    RAISE EXCEPTION 'Invalid WSC market bucket ID';
  END IF;

  UPDATE wsc_bucket_sequences
  SET current_sequence = current_sequence + 1, updated_at = NOW()
  WHERE wsc_market_bucket_id = p_wsc_market_bucket_id
  RETURNING current_sequence INTO v_next_sequence;

  IF v_next_sequence IS NULL THEN
    INSERT INTO wsc_bucket_sequences (wsc_market_bucket_id, current_sequence)
    VALUES (p_wsc_market_bucket_id, 1)
    RETURNING current_sequence INTO v_next_sequence;
  END IF;

  v_wsc_code := v_bucket_code || LPAD(v_next_sequence::TEXT, 3, '0');
  RETURN v_wsc_code;
END;
$$;

CREATE OR REPLACE FUNCTION generate_wsc_code_for_country(p_country_id UUID)
RETURNS VARCHAR(20)
LANGUAGE plpgsql
AS $$
DECLARE
  v_bucket_id UUID;
BEGIN
  SELECT wsc_market_bucket_id INTO v_bucket_id FROM countries WHERE id = p_country_id;

  IF v_bucket_id IS NULL THEN
    RAISE EXCEPTION 'Country has no WSC market bucket';
  END IF;

  RETURN generate_wsc_code_for_bucket(v_bucket_id);
END;
$$;

-- Legacy API: region-only callers — use first mapped country in that CS region (deterministic by country code)
CREATE OR REPLACE FUNCTION generate_wsc_code(p_region_id UUID)
RETURNS VARCHAR(20)
LANGUAGE plpgsql
AS $$
DECLARE
  v_country_id UUID;
BEGIN
  SELECT c.id INTO v_country_id
  FROM countries c
  WHERE c.region_id = p_region_id
    AND c.wsc_market_bucket_id IS NOT NULL
  ORDER BY c.code
  LIMIT 1;

  IF v_country_id IS NULL THEN
    RAISE EXCEPTION 'No country with WSC bucket for region; pass country_id to generate_wsc_code_for_country';
  END IF;

  RETURN generate_wsc_code_for_country(v_country_id);
END;
$$;

INSERT INTO schema_migrations (version) VALUES ('054_wsc_market_buckets')
ON CONFLICT (version) DO NOTHING;
