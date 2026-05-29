-- Migration: D2S parts allocations / shipments / dealer stock per kit / sold-to.
--
-- Persists the FFP API #2 sample (one row per Material x Customer):
-- "Possible Order Quantity", "Orders Created Qty", "Allocated Quantity",
-- "Total Shipment Qty", "Recall Quantity", "Dealer Stock Quantity".
-- Joined with sold_to_country_map to slice by country.

CREATE TABLE IF NOT EXISTS d2s_parts_allocations (
  id                  BIGSERIAL PRIMARY KEY,
  cl                  VARCHAR(8),
  sold_to_code        VARCHAR(20) NOT NULL,
  customer_name       TEXT,
  kit_part_number     VARCHAR(80) NOT NULL,
  possible_order_qty  INTEGER NOT NULL DEFAULT 0,
  orders_created_qty  INTEGER NOT NULL DEFAULT 0,
  allocated_qty       INTEGER NOT NULL DEFAULT 0,
  total_shipment_qty  INTEGER NOT NULL DEFAULT 0,
  recall_qty          INTEGER NOT NULL DEFAULT 0,
  dealer_stock_qty    INTEGER NOT NULL DEFAULT 0,
  changed_on          DATE,
  changed_by          VARCHAR(40),
  ingested_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source              VARCHAR(20) NOT NULL DEFAULT 'mock'
);

CREATE INDEX        IF NOT EXISTS idx_d2s_alloc_kit       ON d2s_parts_allocations(kit_part_number);
CREATE INDEX        IF NOT EXISTS idx_d2s_alloc_sold_to   ON d2s_parts_allocations(sold_to_code);
CREATE UNIQUE INDEX IF NOT EXISTS uq_d2s_alloc_kit_soldto ON d2s_parts_allocations(kit_part_number, sold_to_code);
