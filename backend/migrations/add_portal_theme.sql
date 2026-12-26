-- Packages-page design chosen by each ISP (validated in the app before use)
ALTER TABLE isp_tenants ADD COLUMN IF NOT EXISTS portal_theme JSONB;
