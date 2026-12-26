-- Per-customer router logins + closing public access to vouchers
ALTER TABLE hotspot_vouchers
    ADD COLUMN IF NOT EXISTS synced_at  TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ;

-- Voucher codes are router passwords: the public must never be able to read or write them
DROP POLICY IF EXISTS "Public can view their own vouchers" ON hotspot_vouchers;
DROP POLICY IF EXISTS "Admins can manage vouchers" ON hotspot_vouchers;
CREATE POLICY "Signed-in staff manage vouchers" ON hotspot_vouchers
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Packages stay publicly readable (customers need them) but only signed-in staff can change them
DROP POLICY IF EXISTS "Admins can manage packages" ON hotspot_packages;
CREATE POLICY "Signed-in staff manage packages" ON hotspot_packages
    FOR ALL TO authenticated USING (true) WITH CHECK (true);
