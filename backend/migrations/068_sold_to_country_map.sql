-- Migration: Sold-to (D2S customer code) -> Country mapping.
--
-- Per the dashboard formulae spec: "VIN Country from Inventory ... D2S
-- Sold to code mapping available in Falcon".  This table stores that
-- mapping so per-country aggregations on the Budget Monitoring and Parts
-- Details dashboards can be computed deterministically.

CREATE TABLE IF NOT EXISTS sold_to_country_map (
  sold_to_code VARCHAR(20) PRIMARY KEY,
  country_id   UUID REFERENCES countries(id) ON DELETE SET NULL,
  country_code VARCHAR(10),
  country_name VARCHAR(100),
  source       VARCHAR(20) NOT NULL DEFAULT 'd2s',
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sold_to_country_map_country
  ON sold_to_country_map(country_id);
