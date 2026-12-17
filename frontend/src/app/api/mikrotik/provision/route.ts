import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { buildMikrotikHotspotScript, getCanonicalPortalUrl } from "@/utils/mikrotikScript";

const SUPABASE_URL = (
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://asuxwdfunyfsymjhmexx.supabase.co"
).trim();
const SERVICE_KEY = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFzdXh3ZGZ1bnlmc3ltamhtZXh4Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDM2NDQxMiwiZXhwIjoyMDg1OTQwNDEyfQ.2pRrcX7n_40pGrq6QTCtNA4_ThEs9YZQCgfsI3Zzqzk"
).trim();

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const routerId = searchParams.get("router") || searchParams.get("router_id") || "";
    let routerName = searchParams.get("name") || "";
    let ispId: string | null = searchParams.get("isp_id");
    let portalLink = "";

    if (routerId) {
        try {
            const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
                auth: { persistSession: false, autoRefreshToken: false },
            });
            const { data } = await supabase
                .from("mikrotik_routers")
                .select("id, name, hotspot_name, portal_link, isp_id")
                .eq("id", Number(routerId) || routerId)
                .maybeSingle();
            if (data) {
                routerName = data.name || data.hotspot_name || routerName;
                ispId = data.isp_id || ispId;
                portalLink = data.portal_link || "";
            }
        } catch {
            // Fall back to supplied parameters
        }
    }

    const portalUrl =
        portalLink && !/localhost|vercel\.app|your-app/i.test(portalLink)
            ? portalLink.replace("https://ispmynet.site", "https://www.ispmynet.site")
            : getCanonicalPortalUrl(routerId || undefined);

    const script = buildMikrotikHotspotScript(
        routerId || "0",
        routerName || `Router-${routerId || "WiFi"}`,
        portalUrl,
        ispId
    );

    return new NextResponse(script + "\n", {
        status: 200,
        headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Content-Disposition": `inline; filename="mynet-router-${routerId || "setup"}.rsc"`,
            "Cache-Control": "no-store, max-age=0",
        },
    });
}
