-- Add campaign_type to master_cft_data
ALTER TABLE master_cft_data ADD COLUMN IF NOT EXISTS campaign_type VARCHAR(50);
