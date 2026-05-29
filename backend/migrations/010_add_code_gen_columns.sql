/*
  # Add Code Generation Columns

  1. New Columns
    - `country_ids` (JSONB) - Array of selected country IDs
    - `region_ids` (JSONB) - Array of mapped region IDs
    - `wsc_codes` (JSONB) - Array of generated WSC codes
    - `d2s_sync_status` (VARCHAR) - D2S sync status
    - `d2s_synced_at` (TIMESTAMPTZ) - When synced to D2S
    - `d2s_error_message` (TEXT) - Error message if sync failed

  2. Changes
    - Adds new columns to master_cft_data for multi-country support
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'master_cft_data' AND column_name = 'country_ids'
  ) THEN
    ALTER TABLE master_cft_data ADD COLUMN country_ids JSONB DEFAULT '[]';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'master_cft_data' AND column_name = 'region_ids'
  ) THEN
    ALTER TABLE master_cft_data ADD COLUMN region_ids JSONB DEFAULT '[]';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'master_cft_data' AND column_name = 'wsc_codes'
  ) THEN
    ALTER TABLE master_cft_data ADD COLUMN wsc_codes JSONB DEFAULT '[]';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'master_cft_data' AND column_name = 'd2s_sync_status'
  ) THEN
    ALTER TABLE master_cft_data ADD COLUMN d2s_sync_status VARCHAR(20) DEFAULT 'pending';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'master_cft_data' AND column_name = 'd2s_synced_at'
  ) THEN
    ALTER TABLE master_cft_data ADD COLUMN d2s_synced_at TIMESTAMPTZ;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'master_cft_data' AND column_name = 'd2s_error_message'
  ) THEN
    ALTER TABLE master_cft_data ADD COLUMN d2s_error_message TEXT;
  END IF;
END $$;
