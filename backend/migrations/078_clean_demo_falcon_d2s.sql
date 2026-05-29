/*
  Migration 078 — drop dummy FALCON / D2S data + legacy code-gen stubs.

  Removes rows that came from:
    - the CLI mock seeder  (source = 'mock')
    - the dashboard demo CSV pack  (source = 'demo_falcon' / 'demo_d2s')
    - phase 8 of the FFP 1.0 importer  (d2s_sync_status = 'legacy_not_synced')

  Table NAMES are preserved — only rows are deleted. The legacy
  migration tables (`falcon_claim_sync_legacy`, `legacy_*`, `field_*`)
  are NOT touched. Going forward, the Falcon / D2S feed tables are
  exclusively populated through the two new "FALCON CSV" / "D2S CSV"
  tabs in the Data Management Console.
*/

DELETE FROM falcon_work_orders
 WHERE source IN ('mock', 'demo_falcon');

DELETE FROM falcon_work_order_costs
 WHERE source IN ('mock', 'demo_falcon');

DELETE FROM falcon_fieldfixportal_claim_sync_stage
 WHERE source IN ('mock', 'demo_falcon');

DELETE FROM d2s_parts_allocations
 WHERE source IN ('mock', 'demo_d2s');

-- The FFP 1.0 importer's phase 8 used to create one minimal
-- `master_cft_data` row per migrated field fix with
-- `d2s_sync_status = 'legacy_not_synced'`. Those rows can never be
-- marked `is_complete = TRUE` because FFP 1.0 has no kit-part /
-- accounting-order / region / vehicle-model data to seed. Code
-- generation is now an FFP 2.0-only flow, so we drop those stubs.
DELETE FROM master_cft_data
 WHERE d2s_sync_status = 'legacy_not_synced';

INSERT INTO schema_migrations (version) VALUES ('078_clean_demo_falcon_d2s')
ON CONFLICT (version) DO NOTHING;
