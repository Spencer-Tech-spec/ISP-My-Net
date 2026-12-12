-- ============================================================================
-- MikroTik Offline SMS Alerts & Prepaid SMS Wallet Migration
-- Run in Supabase SQL Editor: https://supabase.com/dashboard
-- ============================================================================

-- 1. Add SMS wallet & alert settings columns to isp_tenants
ALTER TABLE isp_tenants ADD COLUMN IF NOT EXISTS sms_balance_kes NUMERIC(10, 2) DEFAULT 0.00;
ALTER TABLE isp_tenants ADD COLUMN IF NOT EXISTS sms_cost_per_msg NUMERIC(10, 2) DEFAULT 1.00;
ALTER TABLE isp_tenants ALTER COLUMN sms_cost_per_msg SET DEFAULT 1.00;
ALTER TABLE isp_tenants ADD COLUMN IF NOT EXISTS sms_alert_enabled BOOLEAN DEFAULT FALSE;
ALTER TABLE isp_tenants ADD COLUMN IF NOT EXISTS sms_alert_phones TEXT DEFAULT '';
ALTER TABLE isp_tenants ADD COLUMN IF NOT EXISTS sms_cooldown_minutes INTEGER DEFAULT 15;

-- 2. Add tenant ownership & alert tracking columns to mikrotik_routers
ALTER TABLE mikrotik_routers ADD COLUMN IF NOT EXISTS isp_id UUID REFERENCES isp_tenants(id) ON DELETE SET NULL;
ALTER TABLE mikrotik_routers ADD COLUMN IF NOT EXISTS last_alert_sent_at TIMESTAMPTZ;
ALTER TABLE mikrotik_routers ADD COLUMN IF NOT EXISTS last_known_status TEXT DEFAULT 'online';

-- 3. Create SMS logs table
CREATE TABLE IF NOT EXISTS sms_logs (
    id BIGSERIAL PRIMARY KEY,
    isp_id UUID REFERENCES isp_tenants(id) ON DELETE CASCADE,
    router_id BIGINT REFERENCES mikrotik_routers(id) ON DELETE SET NULL,
    phone TEXT NOT NULL,
    message TEXT NOT NULL,
    cost_kes NUMERIC(10, 2) DEFAULT 0.00,
    status TEXT NOT NULL DEFAULT 'sent', -- 'sent' | 'failed' | 'skipped_low_balance'
    provider_response TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Create SMS topups table (M-Pesa PayHero wallet top-ups)
CREATE TABLE IF NOT EXISTS sms_topups (
    id BIGSERIAL PRIMARY KEY,
    isp_id UUID REFERENCES isp_tenants(id) ON DELETE CASCADE,
    phone_number TEXT NOT NULL,
    amount_kes NUMERIC(10, 2) NOT NULL,
    checkout_request_id TEXT,
    mpesa_receipt_number TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING', -- 'PENDING' | 'COMPLETED' | 'FAILED'
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sms_logs_isp_id ON sms_logs(isp_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sms_topups_isp_id ON sms_topups(isp_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sms_topups_ref ON sms_topups(checkout_request_id);
