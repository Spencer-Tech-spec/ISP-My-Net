-- Optional columns for storing each ISP's direct payout / settlement details
ALTER TABLE isp_tenants
    ADD COLUMN IF NOT EXISTS settlement_type TEXT DEFAULT 'paybill',
    ADD COLUMN IF NOT EXISTS settlement_shortcode TEXT,
    ADD COLUMN IF NOT EXISTS settlement_account TEXT,
    ADD COLUMN IF NOT EXISTS settlement_name TEXT;
