-- Migration 015: Relax vehicle_models constraints for D2S imports
-- The category column uses a Sequelize ENUM type (enum_vehicle_models_category).
-- ALTER TYPE ADD VALUE cannot run inside a transaction/DO block, so we replace the
-- enum-typed column with a plain VARCHAR to avoid future enum headaches.

ALTER TABLE vehicle_models ALTER COLUMN category TYPE VARCHAR(50) USING category::text;

-- Drop the old enum type if nothing else references it
DROP TYPE IF EXISTS enum_vehicle_models_category;

-- Widen model_code from 10 to 100
ALTER TABLE vehicle_models ALTER COLUMN model_code TYPE VARCHAR(100);

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('015_relax_vehicle_models')
ON CONFLICT (version) DO NOTHING;
