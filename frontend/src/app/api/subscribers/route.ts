import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://asuxwdfunyfsymjhmexx.supabase.co";
const SERVICE_KEY =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFzdXh3ZGZ1bnlmc3ltamhtZXh4Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDM2NDQxMiwiZXhwIjoyMDg1OTQwNDEyfQ.2pRrcX7n_40pGrq6QTCtNA4_ThEs9YZQCgfsI3Zzqzk";

function getAdminClient() {
    return createClient(SUPABASE_URL, SERVICE_KEY, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
        },
    });
}

// GET — List registered ISPs (for Super Admin) or end-user subscribers (for ISP Owners)
export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        const mode = searchParams.get("mode");
        const ispId = searchParams.get("isp_id");
        const supabase = getAdminClient();

        if (mode === "superadmin") {
            const { data: tenants, error } = await supabase
                .from("isp_tenants")
                .select("*")
                .order("created_at", { ascending: false });

            if (error) {
                return NextResponse.json({ error: error.message }, { status: 500 });
            }

            const mappedIsps = (tenants || []).map((t: any) => ({
                id: t.id,
                full_name: t.company_name || t.owner_name || "Unnamed ISP",
                email: t.owner_email || "N/A",
                phone: t.phone || "N/A",
                plan: t.plan_id || "revenue_share_3",
                status: t.subscription_status || "active",
                created_at: t.created_at,
                record_type: "isp",
                is_frozen: t.is_frozen || false,
            }));

            return NextResponse.json({ subscribers: mappedIsps, mode: "superadmin" });
        }

        const { data: profilesData, error } = await supabase
            .from("profiles")
            .select("*")
            .order("created_at", { ascending: false });

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        // Strict tenant isolation: if ispId is provided, only return profiles belonging to that ISP
        const filteredProfiles = (profilesData || [])
            .filter((p: any) => {
                if (ispId) return String(p.isp_id || "") === String(ispId);
                return true;
            })
            .map((p: any) => ({ ...p, record_type: "pppoe" }));

        // Include hotspot users only when viewing without a specific tenant filter (or matching isp_id if present)
        const { data: vouchersData } = await supabase
            .from("hotspot_vouchers")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(100);

        const hotspotUsers = (vouchersData || [])
            .filter((v: any) => !ispId || (v.isp_id && String(v.isp_id) === String(ispId)))
            .map((v: any) => ({
                id: `HS-${v.id}`,
                full_name: `Hotspot User (${v.code})`,
                email: v.code,
                phone: v.phone_number || "N/A",
                plan: v.package_name || "Hotspot Pass",
                status: v.status === "expired" ? "Expired" : "Active",
                created_at: v.created_at,
                record_type: "hotspot",
            }));

        return NextResponse.json({
            subscribers: [...filteredProfiles, ...hotspotUsers],
            mode: "isp",
        });
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Internal server error" }, { status: 500 });
    }
}

// POST — Create a new subscriber
export async function POST(request: Request) {
    try {
        const body = await request.json();
        const { full_name, email, phone, plan, status, username, address, id_number, isp_id } = body;

        if (!full_name || !phone) {
            return NextResponse.json(
                { error: "Full name and phone number are required." },
                { status: 400 }
            );
        }

        const supabase = getAdminClient();

        // Build the subscriber record
        const newSubscriber: Record<string, any> = {
            full_name,
            phone,
            plan: plan || "Basic",
            status: status || "Active",
        };

        // Optional fields
        if (email) newSubscriber.email = email;
        if (username) newSubscriber.username = username;
        if (address) newSubscriber.address = address;
        if (id_number) newSubscriber.id_number = id_number;
        if (isp_id) newSubscriber.isp_id = isp_id;

        const { data, error } = await supabase
            .from("profiles")
            .insert([newSubscriber])
            .select();

        if (error) {
            console.error("Failed to insert subscriber:", error);
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        return NextResponse.json({
            success: true,
            message: "Subscriber created successfully.",
            subscriber: data?.[0] || null,
        });
    } catch (err: any) {
        console.error("Unhandled error creating subscriber:", err);
        return NextResponse.json({ error: err.message || "Internal server error" }, { status: 500 });
    }
}

// PUT — Update existing subscriber
export async function PUT(request: Request) {
    try {
        const body = await request.json();
        const { id, full_name, phone, plan, status, email, username, address, id_number } = body;

        if (!id) {
            return NextResponse.json({ error: "Subscriber ID is required." }, { status: 400 });
        }

        const supabase = getAdminClient();

        // Check if this is an ISP tenant record first if record_type === 'isp'
        if (body.record_type === "isp") {
            const tenantUpdates: Record<string, any> = {};
            if (full_name !== undefined) tenantUpdates.company_name = full_name;
            if (phone !== undefined) tenantUpdates.phone = phone;
            if (plan !== undefined) tenantUpdates.plan_id = plan;
            if (status !== undefined) tenantUpdates.subscription_status = status.toLowerCase();
            if (email !== undefined) tenantUpdates.owner_email = email;

            const { data, error } = await supabase
                .from("isp_tenants")
                .update(tenantUpdates)
                .eq("id", id)
                .select();

            if (error) {
                return NextResponse.json({ error: error.message }, { status: 500 });
            }
            return NextResponse.json({
                success: true,
                message: "ISP updated successfully.",
                subscriber: data?.[0] || null,
            });
        }

        const updates: Record<string, any> = {};
        if (full_name !== undefined) updates.full_name = full_name;
        if (phone !== undefined) updates.phone = phone;
        if (plan !== undefined) updates.plan = plan;
        if (status !== undefined) updates.status = status;
        if (email !== undefined) updates.email = email;
        if (username !== undefined) updates.username = username;
        if (address !== undefined) updates.address = address;
        if (id_number !== undefined) updates.id_number = id_number;

        const { data, error } = await supabase
            .from("profiles")
            .update(updates)
            .eq("id", id)
            .select();

        if (error) {
            console.error("Failed to update subscriber:", error);
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        return NextResponse.json({
            success: true,
            message: "Subscriber updated successfully.",
            subscriber: data?.[0] || null,
        });
    } catch (err: any) {
        console.error("Unhandled error updating subscriber:", err);
        return NextResponse.json({ error: err.message || "Internal server error" }, { status: 500 });
    }
}

// DELETE — Delete subscriber by ID
export async function DELETE(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        let idParam = searchParams.get("id");

        if (!idParam) {
            try {
                const body = await request.json();
                idParam = body.id ? String(body.id) : null;
            } catch (_) {}
        }

        if (!idParam) {
            return NextResponse.json({ error: "Missing subscriber 'id' parameter" }, { status: 400 });
        }

        const supabase = getAdminClient();

        // 1. Handle Hotspot voucher deletion (HS-<id>)
        if (idParam.startsWith("HS-")) {
            const voucherId = idParam.replace("HS-", "");
            const { data, error } = await supabase
                .from("hotspot_vouchers")
                .delete()
                .eq("id", voucherId)
                .select();

            if (error) {
                return NextResponse.json({ error: error.message }, { status: 500 });
            }
            return NextResponse.json({
                success: true,
                message: "Hotspot subscriber deleted permanently.",
                deleted: data,
            });
        }

        // 2. Try deleting from profiles
        const { data: profileDeleted, error: profileErr } = await supabase
            .from("profiles")
            .delete()
            .eq("id", idParam)
            .select();

        if (profileErr) {
            console.error("Failed to delete subscriber from profiles:", profileErr);
            return NextResponse.json({ error: profileErr.message }, { status: 500 });
        }

        if (profileDeleted && profileDeleted.length > 0) {
            return NextResponse.json({
                success: true,
                message: "Subscriber deleted permanently.",
                deleted: profileDeleted,
            });
        }

        // 3. Otherwise delete from isp_tenants (Super Admin ISP deletion)
        // Clean up dependent records if any foreign keys exist
        await supabase.from("isp_invoices").delete().eq("isp_id", idParam);
        await supabase.from("saas_payments").delete().eq("isp_id", idParam);

        const { data: tenantDeleted, error: tenantErr } = await supabase
            .from("isp_tenants")
            .delete()
            .eq("id", idParam)
            .select();

        if (tenantErr) {
            console.error("Failed to delete ISP tenant:", tenantErr);
            return NextResponse.json({ error: tenantErr.message }, { status: 500 });
        }

        return NextResponse.json({
            success: true,
            message: "ISP deleted permanently.",
            deleted: tenantDeleted,
        });
    } catch (err: any) {
        console.error("Unhandled error deleting subscriber:", err);
        return NextResponse.json({ error: err.message || "Internal server error" }, { status: 500 });
    }
}
