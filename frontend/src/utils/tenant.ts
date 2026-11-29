import { SupabaseClient } from "@supabase/supabase-js";

export const SUPER_ADMIN_EMAILS = [
    "muneneoscar599@gmail.com",
    "lordcommander334@gmail.com",
];

export interface ClientTenantContext {
    user: any | null;
    isSuperAdmin: boolean;
    ispId: string | null;
}

export async function getClientTenantContext(
    supabase: SupabaseClient
): Promise<ClientTenantContext> {
    const { data: userData } = await supabase.auth
        .getUser()
        .catch(() => ({ data: { user: null } }));
    const user = userData?.user || null;
    const email = user?.email || "";
    const isSuperAdmin = SUPER_ADMIN_EMAILS.includes(email);

    if (isSuperAdmin || !user) {
        return { user, isSuperAdmin, ispId: null };
    }

    let ispId: string | null = user.user_metadata?.isp_id || null;

    if (!ispId) {
        try {
            const { data: tenantByOwner } = await supabase
                .from("isp_tenants")
                .select("id")
                .eq("owner_id", user.id)
                .limit(1);
            if (tenantByOwner && tenantByOwner.length > 0) {
                ispId = tenantByOwner[0].id;
            } else if (email) {
                const { data: tenantByEmail } = await supabase
                    .from("isp_tenants")
                    .select("id")
                    .ilike("owner_email", email)
                    .limit(1);
                if (tenantByEmail && tenantByEmail.length > 0) {
                    ispId = tenantByEmail[0].id;
                }
            }
        } catch {
            // fallback below
        }
    }

    // Never return null ispId for a non-superadmin so queries never leak global rows
    return { user, isSuperAdmin, ispId: ispId || user.id };
}
