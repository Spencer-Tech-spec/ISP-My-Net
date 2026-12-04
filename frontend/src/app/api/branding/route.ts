import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://asuxwdfunyfsymjhmexx.supabase.co";
const SERVICE_KEY =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFzdXh3ZGZ1bnlmc3ltamhtZXh4Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDM2NDQxMiwiZXhwIjoyMDg1OTQwNDEyfQ.2pRrcX7n_40pGrq6QTCtNA4_ThEs9YZQCgfsI3Zzqzk";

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
        support_phone: t.support_phone || t.phone || "",
        support_email: t.support_email || t.owner_email || "",
        require_terms: Boolean(t.require_terms),
        terms_text: t.terms_text || "By connecting, you agree to use this WiFi service responsibly.",
    };
}

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        const ispId = searchParams.get("isp_id");
        const routerId = searchParams.get("router_id");
        const supabase = getAdminClient();

        let targetIspId = ispId;
        if (!targetIspId && routerId) {
            const { data: rData } = await supabase
                .from("mikrotik_routers")
                .select("isp_id")
                .eq("id", routerId)
                .maybeSingle();
            if (rData?.isp_id) targetIspId = String(rData.isp_id);
        }

        if (!targetIspId) {
            return NextResponse.json({ branding: null });
        }

        const { data: tenant, error } = await supabase
            .from("isp_tenants")
            .select("*")
            .eq("id", targetIspId)
            .maybeSingle();

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        return NextResponse.json({ branding: mapTenantBranding(tenant) });
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Failed to load branding" }, { status: 500 });
    }
}

export async function POST(request: Request) {
    try {
        const body = await request.json();
        const {
            isp_id,
            network_name,
            brand_logo_url,
            brand_color,
            brand_font,
            support_phone,
            support_email,
            require_terms,
            terms_text,
        } = body;

        if (!isp_id) {
            return NextResponse.json({ error: "isp_id is required" }, { status: 400 });
        }

        const supabase = getAdminClient();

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
        if (require_terms !== undefined) fullPayload.require_terms = Boolean(require_terms);
        if (terms_text !== undefined) fullPayload.terms_text = terms_text;

        let { data, error } = await supabase
            .from("isp_tenants")
            .update(fullPayload)
            .eq("id", isp_id)
            .select()
            .maybeSingle();

        // Fallback if optional branding columns haven't been added to isp_tenants yet
        if (error && (error.code === "PGRST204" || error.message?.includes("column"))) {
            const corePayload: Record<string, any> = {};
            if (network_name !== undefined && network_name.trim()) corePayload.company_name = network_name.trim();
            if (support_phone !== undefined) corePayload.phone = support_phone;
            const fb = await supabase
                .from("isp_tenants")
                .update(corePayload)
                .eq("id", isp_id)
                .select()
                .maybeSingle();
            data = fb.data;
            error = fb.error;
            if (!error) {
                return NextResponse.json({
                    success: true,
                    partial: true,
                    message: "Saved network name & phone. Run add_isp_branding.sql in Supabase to persist logo, color & font.",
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

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        return NextResponse.json({
            success: true,
            message: "Brand settings saved and applied across your portal!",
            branding: mapTenantBranding(data),
        });
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Failed to save branding" }, { status: 500 });
    }
}
