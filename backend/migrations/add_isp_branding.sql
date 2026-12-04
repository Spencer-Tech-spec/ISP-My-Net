-- Add independent ISP self-service branding columns to isp_tenants
ALTER TABLE isp_tenants
    ADD COLUMN IF NOT EXISTS brand_logo_url TEXT,
    ADD COLUMN IF NOT EXISTS brand_color TEXT DEFAULT '#7C3AED',
    ADD COLUMN IF NOT EXISTS brand_font TEXT DEFAULT 'Plus Jakarta Sans',
    ADD COLUMN IF NOT EXISTS support_phone TEXT,
    ADD COLUMN IF NOT EXISTS support_email TEXT,
    ADD COLUMN IF NOT EXISTS require_terms BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS terms_text TEXT;
