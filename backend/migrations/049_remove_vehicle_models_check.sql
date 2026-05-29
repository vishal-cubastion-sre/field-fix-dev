-- Migration 049: Remove check constraint from vehicle_models category
-- Previous migrations 001 and 015 didn't fully remove the 'Truck'/'Bus' restriction.

DO $$
BEGIN
    -- This constraint was created in migration 001
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vehicle_models_category_check') THEN
        ALTER TABLE vehicle_models DROP CONSTRAINT vehicle_models_category_check;
    END IF;
    
    -- Also drop any other possible category constraint names that might have been created by Sequelize or manually
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vehicle_models_category_check1') THEN
        ALTER TABLE vehicle_models DROP CONSTRAINT vehicle_models_category_check1;
    END IF;
END $$;

-- Record migration
INSERT INTO schema_migrations (version) VALUES ('049_remove_vehicle_models_check')
ON CONFLICT (version) DO NOTHING;
