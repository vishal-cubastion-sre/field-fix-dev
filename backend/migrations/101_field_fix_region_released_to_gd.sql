-- Per-region RO -> GD release tracking on field_fix_region_releases

ALTER TABLE field_fix_region_releases
  ADD COLUMN IF NOT EXISTS released_to_gd_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS released_to_gd_by TEXT;

CREATE INDEX IF NOT EXISTS idx_field_fix_region_releases_released_gd
  ON field_fix_region_releases (region_id, released_to_gd_at)
  WHERE released_to_gd_at IS NOT NULL;

-- Backfill: mark regions whose VIN countries intersect gd_release_countries as released to GD.
UPDATE field_fix_region_releases frr
SET
  released_to_gd_at = COALESCE(frr.released_to_gd_at, NOW()),
  released_to_gd_by = COALESCE(frr.released_to_gd_by, 'migration_backfill'),
  updated_at = NOW()
FROM field_fixes ff
WHERE frr.field_fix_id = ff.id
  AND ff.gd_release_countries IS NOT NULL
  AND cardinality(ff.gd_release_countries) > 0
  AND frr.released_to_gd_at IS NULL
  AND EXISTS (
    SELECT 1
    FROM field_fix_vins fv
    LEFT JOIN vins vm ON UPPER(TRIM(vm.vin)) = UPPER(TRIM(fv.vin))
    LEFT JOIN countries c ON c.id = COALESCE(fv.country_id, vm.country_id)
    WHERE fv.field_fix_id = ff.id
      AND COALESCE(fv.vin_region_id, c.region_id) = frr.region_id
      AND LOWER(TRIM(COALESCE(c.name, NULLIF(TRIM(fv.country_name_raw), '')))) = ANY (
        SELECT LOWER(TRIM(gd_country))
        FROM unnest(ff.gd_release_countries) AS gd_country
        WHERE TRIM(gd_country) <> ''
      )
  );

INSERT INTO schema_migrations (version) VALUES ('101_field_fix_region_released_to_gd')
ON CONFLICT (version) DO NOTHING;
