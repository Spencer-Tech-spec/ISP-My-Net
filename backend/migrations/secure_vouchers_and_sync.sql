-- Safe to run more than once. Each ISP sees only its own vouchers and packages.
-- Super admin emails match frontend/src/utils/tenant.ts and backend/app/routers/platform_admin.py.
ALTER TABLE hotspot_vouchers
    ADD COLUMN IF NOT EXISTS synced_at  TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS isp_id     UUID;
ALTER TABLE hotspot_packages
    ADD COLUMN IF NOT EXISTS isp_id     UUID;

-- Give old rows their owner, taken from the router they belong to
UPDATE hotspot_vouchers v SET isp_id = r.isp_id FROM mikrotik_routers r
    WHERE v.isp_id IS NULL AND v.router_id = r.id;
UPDATE hotspot_packages p SET isp_id = r.isp_id FROM mikrotik_routers r
    WHERE p.isp_id IS NULL AND p.router_id = r.id;

-- True if the signed-in user owns or works for this ISP, or is the super admin
CREATE OR REPLACE FUNCTION public.can_manage_isp(target text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT lower(coalesce(auth.jwt() ->> 'email', '')) IN ('muneneoscar599@gmail.com', 'lordcommander334@gmail.com')
        OR EXISTS (SELECT 1 FROM isp_tenants t
                   WHERE t.id::text = target
                     AND (t.owner_id::text = auth.uid()::text
                          OR lower(t.owner_email) = lower(auth.jwt() ->> 'email')))
        OR EXISTS (SELECT 1 FROM isp_staff_roles s
                   WHERE s.isp_id::text = target
                     AND s.user_id::text = auth.uid()::text
                     AND s.is_active)
$$;

ALTER TABLE hotspot_vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE hotspot_packages ENABLE ROW LEVEL SECURITY;

-- Remove every older voucher rule, and every package rule that allows changes
DO $$
DECLARE p record;
BEGIN
    FOR p IN SELECT policyname, tablename FROM pg_policies
             WHERE schemaname = 'public'
               AND (tablename = 'hotspot_vouchers'
                    OR (tablename = 'hotspot_packages' AND cmd <> 'SELECT'))
    LOOP
        EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, p.tablename);
    END LOOP;
END $$;

CREATE POLICY "ISP staff manage own vouchers" ON hotspot_vouchers
    FOR ALL TO authenticated
    USING (public.can_manage_isp(isp_id::text))
    WITH CHECK (public.can_manage_isp(isp_id::text));

CREATE POLICY "ISP staff manage own packages" ON hotspot_packages
    FOR ALL TO authenticated
    USING (public.can_manage_isp(isp_id::text))
    WITH CHECK (public.can_manage_isp(isp_id::text));
