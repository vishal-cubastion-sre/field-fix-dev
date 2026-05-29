-- Migration: Falcon work order cost buckets (Part / Labor / Non-OE / Services).
--
-- Per the Excel comment on cell J32: each work order ships a single
-- cost set with four amounts in JPY.  Stored separately from
-- falcon_work_orders because a work order has many VIN rows but a
-- single cost set.

CREATE TABLE IF NOT EXISTS falcon_work_order_costs (
  work_order_number  VARCHAR(40) PRIMARY KEY,
  cost_part_jpy      NUMERIC(14,2) NOT NULL DEFAULT 0,
  cost_labor_jpy     NUMERIC(14,2) NOT NULL DEFAULT 0,
  cost_non_oe_jpy    NUMERIC(14,2) NOT NULL DEFAULT 0,
  cost_services_jpy  NUMERIC(14,2) NOT NULL DEFAULT 0,
  ingested_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source             VARCHAR(20) NOT NULL DEFAULT 'mock'
);
