import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sanitizeTheme } from "@/lib/portalTheme";
import { getSignedInUser, isSuperAdmin } from "@/lib/server";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://asuxwdfunyfsymjhmexx.supabase.co";
const SERVICE_KEY =
    process.env.SUPABASE_SERVICE_ROLE_KEY || "";

function getAdminClient() {
    return createClient(SUPABASE_URL, SERVICE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
    });
}

function mapTenantBranding(t: any) {
    if (!t) return null;
    return {
        isp_id: t.id,
        network_name: t.company_name || "MyNet ISP",
        brand_logo_url: t.brand_logo_url || "",
        brand_color: t.brand_color || "#7C3AED",
        brand_font: t.brand_font || "Plus Jakarta Sans",
        portal_theme: t.portal_theme ?? null,
        support_phone: t.support_phone || t.phone || "",
        support_email: t.support_email || t.owner_email || "",
        require_terms: Boolean(t.require_terms),
        terms_text: t.terms_text || "By connecting, you agree to use this WiFi service responsibly.",
    };
}

async function resolveTenantRecord(
    supabase: ReturnType<typeof getAdminClient>,
    opts: { ispId?: string | null; ownerId?: string | null; ownerEmail?: string | null; routerId?: string | null }
) {
    let targetIspId = opts.ispId || null;

    if (!targetIspId && opts.routerId) {
        const { data: rData } = await supabase
            .from("mikrotik_routers")
            .select("isp_id")
            .eq("id", opts.routerId)
            .maybeSingle();
        if (rData?.isp_id) targetIspId = String(rData.isp_id);
    }

    if (targetIspId) {
        const { data: byId } = await supabase
            .from("isp_tenants")
            .select("*")
            .eq("id", targetIspId)
            .maybeSingle();
        if (byId) return byId;

        const { data: byOwnerAsId } = await supabase
            .from("isp_tenants")
            .select("*")
            .eq("owner_id", targetIspId)
            .limit(1)
            .maybeSingle();
        if (byOwnerAsId) return byOwnerAsId;
    }

    if (opts.ownerId) {
        const { data: byOwner } = await supabase
            .from("isp_tenants")
            .select("*")
            .eq("owner_id", opts.ownerId)
            .limit(1)
            .maybeSingle();
        if (byOwner) return byOwner;
    }

    if (opts.ownerEmail) {
        const { data: byEmail } = await supabase
            .from("isp_tenants")
            .select("*")
            .ilike("owner_email", opts.ownerEmail)
            .limit(1)
            .maybeSingle();
        if (byEmail) return byEmail;
    }

    return null;
}

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        const listTenants = searchParams.get("list") === "true";
        const ispId = searchParams.get("isp_id");
        const ownerId = searchParams.get("owner_id");
        const ownerEmail = searchParams.get("email");
        const routerId = searchParams.get("router_id");
        const supabase = getAdminClient();

        if (listTenants) {
            const caller = await getSignedInUser(request);
            if (!caller || !isSuperAdmin(caller)) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
            const { data: tenants, error } = await supabase
                .from("isp_tenants")
                .select("id, company_name, owner_email")
                .order("created_at", { ascending: true });
            if (error) {
                return NextResponse.json({ error: error.message }, { status: 500 });
            }
            return NextResponse.json({ tenants: tenants || [] });
        }

        const tenant = await resolveTenantRecord(supabase, {
            ispId,
            ownerId,
            ownerEmail,
            routerId,
        });

        return NextResponse.json({ branding: mapTenantBranding(tenant) });
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Failed to load branding" }, { status: 500 });
    }
}

export async function POST(request: Request) {
    try {
        const caller = await getSignedInUser(request);
        if (!caller) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
        const body = await request.json();
        const {
            isp_id,
            owner_id: _ignoredOwnerId,
            owner_email: _ignoredOwnerEmail,
            network_name,
            brand_logo_url,
            brand_color,
            brand_font,
            portal_theme,
            support_phone,
            support_email,
            require_terms,
            terms_text,
        } = body;

        const supabase = getAdminClient();
        // Identity always comes from the verified session, never from the request body
        const owner_id: string = caller.id;
        const owner_email: string = caller.email || "";

        const existingTenant = await resolveTenantRecord(supabase, {
            ispId: isp_id,
            ownerId: owner_id,
            ownerEmail: owner_email,
        });

        if (
            existingTenant &&
            !isSuperAdmin(caller) &&
            existingTenant.owner_id !== caller.id &&
            (existingTenant.owner_email || "").toLowerCase() !== owner_email.toLowerCase()
        ) {
            return NextResponse.json({ error: "You can only change your own network's branding." }, { status: 403 });
        }

        const fullPayload: Record<string, any> = {};
        if (network_name !== undefined && network_name.trim()) fullPayload.company_name = network_name.trim();
        if (support_phone !== undefined) {
            fullPayload.phone = support_phone;
            fullPayload.support_phone = support_phone;
        }
        if (support_email !== undefined) fullPayload.support_email = support_email;
        if (brand_logo_url !== undefined) fullPayload.brand_logo_url = brand_logo_url;
        if (brand_color !== undefined) fullPayload.brand_color = brand_color;
        if (brand_font !== undefined) fullPayload.brand_font = brand_font;
        if (portal_theme !== undefined) fullPayload.portal_theme = sanitizeTheme(portal_theme);
        if (require_terms !== undefined) fullPayload.require_terms = Boolean(require_terms);
        if (terms_text !== undefined) fullPayload.terms_text = terms_text;

        const corePayload: Record<string, any> = {};
        if (network_name !== undefined && network_name.trim()) corePayload.company_name = network_name.trim();
        if (support_phone !== undefined) corePayload.phone = support_phone;

        let data: any = null;
        let error: any = null;

        if (existingTenant) {
            const res = await supabase
                .from("isp_tenants")
                .update(fullPayload)
                .eq("id", existingTenant.id)
                .select()
                .maybeSingle();
            data = res.data;
            error = res.error;

            if (error && (error.code === "PGRST204" || error.message?.includes("column"))) {
                const fb = await supabase
                    .from("isp_tenants")
                    .update(corePayload)
                    .eq("id", existingTenant.id)
                    .select()
                    .maybeSingle();
                data = fb.data;
                error = fb.error;
                if (!error && data) {
                    return NextResponse.json({
                        success: true,
                        partial: true,
                        message: "Saved network name & phone. Optional style columns need add_isp_branding.sql.",
                        branding: {
                            ...mapTenantBranding(data),
                            brand_logo_url,
                            brand_color,
                            brand_font,
                            support_email,
                            require_terms,
                            terms_text,
                        },
                    });
                }
            }
        } else {
            if (!owner_id && !owner_email && !isp_id) {
                return NextResponse.json({ error: "No workspace identifier supplied." }, { status: 400 });
            }

            const insertPayload: Record<string, any> = {
                company_name: network_name?.trim() || "MyNet ISP",
                owner_id: owner_id || isp_id || undefined,
                owner_email: owner_email || support_email || "admin@ispmynet.site",
                phone: support_phone || "",
                subscription_status: "active",
                revenue_percentage: 3.0,
                sms_cost_per_msg: 1.0,
                ...fullPayload,
            };

            const res = await supabase
                .from("isp_tenants")
                .insert(insertPayload)
                .select()
                .maybeSingle();
            data = res.data;
            error = res.error;

            if (error && (error.code === "PGRST204" || error.message?.includes("column"))) {
                const fb = await supabase
                    .from("isp_tenants")
                    .insert({
                        company_name: insertPayload.company_name,
                        owner_id: insertPayload.owner_id,
                        owner_email: insertPayload.owner_email,
                        phone: insertPayload.phone,
                    })
                    .select()
                    .maybeSingle();
                data = fb.data;
                error = fb.error;
                if (!error && data) {
                    return NextResponse.json({
                        success: true,
                        partial: true,
                        message: "Captive portal design saved immediately (free)!",
                        branding: {
                            ...mapTenantBranding(data),
                            brand_logo_url,
                            brand_color,
                            brand_font,
                            support_email,
                            require_terms,
                            terms_text,
                        },
                    });
                }
            }
        }

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        return NextResponse.json({
            success: true,
            message: "Captive portal design saved and applied immediately (100% free)!",
            branding: mapTenantBranding(data),
        });
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Failed to save branding" }, { status: 500 });
    }
}
