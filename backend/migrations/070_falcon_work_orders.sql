-- Migration: Falcon work orders (one row per work_order x VIN).
--
-- Per the dashboard formulae spec: "Data received from Falcon... Data
-- will be on work order level... CFT number can be derived from Work
-- order number based on the relations".  We denormalize cft_number at
-- ingest time, derived via kit_part_number -> master_cft_data (parent
-- kit OR any child kit in parts_json).  country_id comes from the
-- VIN's sold-to via sold_to_country_map.

CREATE TABLE IF NOT EXISTS falcon_work_orders (
  work_order_number  VARCHAR(40) NOT NULL,
  vin                VARCHAR(50) NOT NULL,
  kit_part_number    VARCHAR(80),
  cft_number         VARCHAR(50),
  sold_to_code       VARCHAR(20),
  country_id         UUID REFERENCES countries(id) ON DELETE SET NULL,
  completion_date    DATE,
  data_received_date DATE,
  status             VARCHAR(20),
  ingested_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source             VARCHAR(20) NOT NULL DEFAULT 'mock',
  PRIMARY KEY (work_order_number, vin)
);

CREATE INDEX IF NOT EXISTS idx_fwo_kit        ON falcon_work_orders(kit_part_number);
CREATE INDEX IF NOT EXISTS idx_fwo_cft        ON falcon_work_orders(cft_number);
CREATE INDEX IF NOT EXISTS idx_fwo_completion ON falcon_work_orders(completion_date);
CREATE INDEX IF NOT EXISTS idx_fwo_status     ON falcon_work_orders(status);
