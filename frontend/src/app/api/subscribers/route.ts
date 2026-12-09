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

const ADMIN_ROLES = new Set(["owner", "admin", "super_admin", "staff", "technician", "manager", "accountant"]);

// GET — List registered ISPs (for Super Admin), end-user subscribers (for ISP Owners), or single subscriber detail (?id=...)
export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        const mode = searchParams.get("mode");
        const ispId = searchParams.get("isp_id");
        const singleId = searchParams.get("id");
        const supabase = getAdminClient();

        // Fetch routers map for router names & ISP ownership
        const { data: allRouters } = await supabase
            .from("mikrotik_routers")
            .select("id, name, host, isp_id, status");
        const routerMap = new Map<string, any>();
        const ispRouterIds = new Set<string>();
        for (const r of allRouters || []) {
            routerMap.set(String(r.id), r);
            if (ispId && String(r.isp_id || "") === String(ispId)) {
                ispRouterIds.add(String(r.id));
            }
        }

        // Single subscriber detail endpoint (for M67-style detail page)
        if (singleId) {
            if (singleId.startsWith("HS-")) {
                const voucherId = singleId.replace("HS-", "");
                const { data: v, error } = await supabase
                    .from("hotspot_vouchers")
                    .select("*")
                    .eq("id", voucherId)
                    .maybeSingle();
                if (error || !v) {
                    return NextResponse.json({ error: "Subscriber not found" }, { status: 404 });
                }
                const now = new Date();
                const isExpired = v.expires_at ? new Date(v.expires_at) <= now : v.status === "expired";
                const isOnline = !isExpired && ["active", "rescued"].includes(String(v.status || "").toLowerCase());
                const routerObj = v.router_id ? routerMap.get(String(v.router_id)) : null;

                // Fetch related payments by phone_number or voucher code
                let payments: any[] = [];
                if (v.phone_number) {
                    const { data: txData } = await supabase
                        .from("mpesa_transactions")
                        .select("*")
                        .eq("phone_number", v.phone_number)
                        .order("created_at", { ascending: false })
                        .limit(50);
                    payments = txData || [];
                }
                // Also fetch all vouchers for the same phone number for package history
                let pkgHistory: any[] = [v];
                if (v.phone_number) {
                    const { data: vhData } = await supabase
                        .from("hotspot_vouchers")
                        .select("*")
                        .eq("phone_number", v.phone_number)
                        .order("created_at", { ascending: false })
                        .limit(30);
                    if (vhData && vhData.length > 0) pkgHistory = vhData;
                }

                const lifetimeValue = payments
                    .filter((p) => String(p.status || "").toUpperCase() === "COMPLETED")
                    .reduce((s, p) => s + (Number(p.amount) || 0), 0) || Number(v.price) || 0;

                return NextResponse.json({
                    subscriber: {
                        id: singleId,
                        raw_id: v.id,
                        full_name: v.customer_name || v.code || `Hotspot-${v.id}`,
                        username: v.code,
                        pppoe_password: v.code,
                        email: v.email || "",
                        phone: v.phone_number || "N/A",
                        plan: v.package_name || "Hotspot Pass",
                        price: Number(v.price) || 0,
                        status: isExpired ? "Expired" : (v.status === "paused" || v.status === "blocked" ? v.status : "Active"),
                        record_type: "hotspot",
                        is_online: isOnline,
                        last_online: v.activated_at || v.created_at,
                        expiry_date: v.expires_at || null,
                        created_at: v.created_at,
                        router_id: v.router_id || null,
                        router_name: routerObj?.name || "Hotspot Gateway",
                        mac_address: v.mac_address || "—",
                        ip_address: v.ip_address || "Dynamic (DHCP)",
                        account_id: `#HS${v.id}`,
                        acquired_via: "Captive portal",
                        lifetime_value: lifetimeValue,
                    },
                    payments,
                    package_history: pkgHistory,
                    routers: allRouters || [],
                });
            }

            // PPPoE / Profile subscriber
            const { data: p, error } = await supabase
                .from("profiles")
                .select("*")
                .eq("id", singleId)
                .maybeSingle();
            if (error || !p) {
                return NextResponse.json({ error: "Subscriber not found" }, { status: 404 });
            }

            let payments: any[] = [];
            if (p.phone) {
                const { data: txData } = await supabase
                    .from("mpesa_transactions")
                    .select("*")
                    .eq("phone_number", p.phone)
                    .order("created_at", { ascending: false })
                    .limit(50);
                payments = txData || [];
            }

            const routerObj = p.router_id ? routerMap.get(String(p.router_id)) : null;
            const now = new Date();
            const isExpired = p.expiry_date ? new Date(p.expiry_date) <= now : false;
            const isOnline = String(p.status || "").toLowerCase() === "active" && !isExpired && Boolean(p.is_online ?? true);
            const lifetimeValue = payments
                .filter((tx) => String(tx.status || "").toUpperCase() === "COMPLETED")
                .reduce((s, tx) => s + (Number(tx.amount) || 0), 0);

            return NextResponse.json({
                subscriber: {
                    ...p,
                    username: p.username || p.full_name || p.phone,
                    record_type: p.connection_type || "pppoe",
                    is_online: isOnline,
                    last_online: p.last_online || p.updated_at || p.created_at,
                    router_name: routerObj?.name || "Core Router",
                    mac_address: p.mac_address || "—",
                    ip_address: p.ip_address || "Dynamic (PPPoE)",
                    account_id: `#PP${String(p.id).slice(0, 6).toUpperCase()}`,
                    acquired_via: "Admin / PPPoE",
                    lifetime_value: lifetimeValue,
                },
                payments,
                package_history: [],
                routers: allRouters || [],
            });
        }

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

        // Fetch tenant owner info so we NEVER show admin/owner details in Subscribers list
        let ownerId: string | null = null;
        let ownerEmail: string | null = null;
        if (ispId) {
            const { data: tRow } = await supabase
                .from("isp_tenants")
                .select("owner_id, owner_email")
                .eq("id", ispId)
                .maybeSingle();
            if (tRow) {
                ownerId = tRow.owner_id ? String(tRow.owner_id) : null;
                ownerEmail = tRow.owner_email ? String(tRow.owner_email).toLowerCase() : null;
            }
        }

        const { data: profilesData, error } = await supabase
            .from("profiles")
            .select("*")
            .order("created_at", { ascending: false });

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        const now = new Date();

        // Strict tenant isolation + EXCLUDE admin/staff profiles!
        const filteredProfiles = (profilesData || [])
            .filter((p: any) => {
                if (ispId && String(p.isp_id || "") !== String(ispId)) return false;
                if (ownerId && String(p.id) === ownerId) return false;
                if (ownerEmail && p.email && String(p.email).toLowerCase() === ownerEmail) return false;
                if (p.role && ADMIN_ROLES.has(String(p.role).toLowerCase())) return false;
                return true;
            })
            .map((p: any) => {
                const routerObj = p.router_id ? routerMap.get(String(p.router_id)) : null;
                const isExpired = p.expiry_date ? new Date(p.expiry_date) <= now : false;
                const isActive = String(p.status || "").toLowerCase() === "active" && !isExpired;
                return {
                    ...p,
                    username: p.username || p.full_name,
                    record_type: p.connection_type || "pppoe",
                    is_online: isActive && Boolean(p.is_online ?? false),
                    last_online: p.last_online || p.updated_at || p.created_at,
                    router_name: routerObj?.name || "—",
                };
            });

        // Include hotspot users scoped to this ISP (by isp_id OR by router_id belonging to this ISP)
        const { data: vouchersData } = await supabase
            .from("hotspot_vouchers")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(300);

        const hotspotUsers = (vouchersData || [])
            .filter((v: any) => {
                if (!ispId) return true;
                if (v.isp_id && String(v.isp_id) === String(ispId)) return true;
                if (!v.isp_id && v.router_id && ispRouterIds.has(String(v.router_id))) return true;
                return false;
            })
            .map((v: any) => {
                const routerObj = v.router_id ? routerMap.get(String(v.router_id)) : null;
                const isExpired = v.expires_at ? new Date(v.expires_at) <= now : v.status === "expired";
                const isOnline = !isExpired && ["active", "rescued"].includes(String(v.status || "").toLowerCase());
                return {
                    id: `HS-${v.id}`,
                    full_name: v.customer_name || v.code || `Hotspot-${v.id}`,
                    username: v.code,
                    email: v.email || "",
                    phone: v.phone_number || "N/A",
                    plan: v.package_name || "Hotspot Pass",
                    status: isExpired ? "Expired" : (v.status === "paused" || v.status === "blocked" ? v.status : "Active"),
                    expiry_date: v.expires_at || null,
                    created_at: v.created_at,
                    last_online: v.activated_at || v.created_at,
                    is_online: isOnline,
                    mac_address: v.mac_address || null,
                    router_id: v.router_id || null,
                    router_name: routerObj?.name || "Hotspot",
                    record_type: "hotspot",
                };
            });

        return NextResponse.json({
            subscribers: [...filteredProfiles, ...hotspotUsers],
            mode: "isp",
        });
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Internal server error" }, { status: 500 });
    }
}

// POST — Create a new subscriber or bulk import CSV subscribers
export async function POST(request: Request) {
    try {
        const body = await request.json();
        const supabase = getAdminClient();

        // Bulk Compensate Action (+days to active subscribers of an ISP)
        if (body.action === "compensate" && body.isp_id && body.days) {
            const days = Math.max(1, Number(body.days) || 1);
            const { data: activeSubs } = await supabase
                .from("profiles")
                .select("id, expiry_date")
                .eq("isp_id", body.isp_id)
                .eq("role", "subscriber");
            let updatedCount = 0;
            for (const s of activeSubs || []) {
                const base = s.expiry_date && new Date(s.expiry_date) > new Date() ? new Date(s.expiry_date) : new Date();
                base.setDate(base.getDate() + days);
                await supabase.from("profiles").update({ expiry_date: base.toISOString(), status: "Active" }).eq("id", s.id);
                updatedCount++;
            }
            const { data: activeVouchers } = await supabase
                .from("hotspot_vouchers")
                .select("id, expires_at")
                .eq("isp_id", body.isp_id)
                .in("status", ["active", "rescued"]);
            for (const v of activeVouchers || []) {
                const base = v.expires_at && new Date(v.expires_at) > new Date() ? new Date(v.expires_at) : new Date();
                base.setDate(base.getDate() + days);
                await supabase.from("hotspot_vouchers").update({ expires_at: base.toISOString() }).eq("id", v.id);
                updatedCount++;
            }
            return NextResponse.json({ success: true, message: `Compensated ${updatedCount} subscriber(s) by +${days} day(s).` });
        }

        // Bulk CSV Import branch
        if (Array.isArray(body.subscribers)) {
            const ispId = body.isp_id || null;
            const { data: routers } = await supabase.from("mikrotik_routers").select("id, name");
            const routerNameMap = new Map<string, number>();
            for (const r of routers || []) {
                if (r.name) routerNameMap.set(String(r.name).trim().toLowerCase(), Number(r.id));
            }

            const rowsToInsert = body.subscribers.map((row: any) => {
                const fullName =
                    [row.first_name, row.last_name].filter(Boolean).join(" ").trim() ||
                    row.full_name ||
                    row.name ||
                    row.phone ||
                    "Subscriber";
                const rec: Record<string, any> = {
                    full_name: fullName,
                    phone: String(row.phone || "N/A").trim(),
                    plan: row.package || row.plan || "Basic",
                    status: "Active",
                    role: "subscriber",
                };
                if (row.name || row.username) rec.username = String(row.name || row.username).trim();
                if (row.email) rec.email = String(row.email).trim();
                if (ispId) rec.isp_id = ispId;
                if (row.type) rec.connection_type = String(row.type).toLowerCase().includes("hotspot") ? "hotspot" : "pppoe";
                if (row.password) rec.pppoe_password = String(row.password);
                if (row.account_number) rec.id_number = String(row.account_number);
                if (row.comment) rec.address = String(row.comment);
                if (row.expiry) {
                    const dt = new Date(row.expiry);
                    if (!isNaN(dt.getTime())) rec.expiry_date = dt.toISOString();
                }
                if (row.nas) {
                    const matchedId = routerNameMap.get(String(row.nas).trim().toLowerCase());
                    if (matchedId) rec.router_id = matchedId;
                }
                return rec;
            });

            if (rowsToInsert.length === 0) {
                return NextResponse.json({ error: "No valid rows found in CSV." }, { status: 400 });
            }

            let { data, error } = await supabase.from("profiles").insert(rowsToInsert).select();
            if (error && (error.code === "PGRST204" || error.message?.includes("column"))) {
                const stripped = rowsToInsert.map((r: any) => ({
                    full_name: r.full_name,
                    phone: r.phone,
                    plan: r.plan,
                    status: r.status,
                    ...(r.email ? { email: r.email } : {}),
                    ...(r.username ? { username: r.username } : {}),
                    ...(r.isp_id ? { isp_id: r.isp_id } : {}),
                    ...(r.address ? { address: r.address } : {}),
                    ...(r.id_number ? { id_number: r.id_number } : {}),
                }));
                const fb = await supabase.from("profiles").insert(stripped).select();
                data = fb.data;
                error = fb.error;
            }
            if (error) return NextResponse.json({ error: error.message }, { status: 500 });
            return NextResponse.json({
                success: true,
                imported: (data || []).length,
                message: `Successfully imported ${(data || []).length} subscriber(s).`,
                subscribers: data || [],
            });
        }

        const {
            full_name,
            email,
            phone,
            plan,
            status,
            username,
            address,
            id_number,
            isp_id,
            connection_type,
            pppoe_password,
            router_id,
            expiry_date,
            mac_address,
            ip_address,
        } = body;

        if (!full_name || !phone) {
            return NextResponse.json(
                { error: "Full name and phone number are required." },
                { status: 400 }
            );
        }

        // Build the subscriber record
        const newSubscriber: Record<string, any> = {
            full_name,
            phone,
            plan: plan || "Basic",
            status: status || "Active",
            role: "subscriber",
        };

        // Optional fields
        if (email) newSubscriber.email = email;
        if (username) newSubscriber.username = username;
        if (address) newSubscriber.address = address;
        if (id_number) newSubscriber.id_number = id_number;
        if (isp_id) newSubscriber.isp_id = isp_id;
        if (connection_type) newSubscriber.connection_type = connection_type;
        if (pppoe_password) newSubscriber.pppoe_password = pppoe_password;
        if (router_id) newSubscriber.router_id = Number(router_id);
        if (expiry_date) newSubscriber.expiry_date = expiry_date;
        if (mac_address) newSubscriber.mac_address = mac_address;
        if (ip_address) newSubscriber.ip_address = ip_address;

        let { data, error } = await supabase
            .from("profiles")
            .insert([newSubscriber])
            .select();

        // Graceful fallback if optional columns (connection_type, pppoe_password, router_id, etc.) aren't in profiles yet
        if (error && (error.code === "PGRST204" || error.message?.includes("column"))) {
            const coreSubscriber: Record<string, any> = {
                full_name,
                phone,
                plan: plan || "Basic",
                status: status || "Active",
            };
            if (email) coreSubscriber.email = email;
            if (username) coreSubscriber.username = username;
            if (address) coreSubscriber.address = address;
            if (id_number) coreSubscriber.id_number = id_number;
            if (isp_id) coreSubscriber.isp_id = isp_id;
            const fb = await supabase.from("profiles").insert([coreSubscriber]).select();
            data = fb.data;
            error = fb.error;
        }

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

// PUT — Update existing subscriber (PPPoE profile, Hotspot HS-* voucher, or ISP tenant)
export async function PUT(request: Request) {
    try {
        const body = await request.json();
        const {
            id,
            full_name,
            phone,
            plan,
            status,
            email,
            username,
            address,
            id_number,
            expiry_date,
            router_id,
            mac_address,
            ip_address,
            pppoe_password,
            connection_type,
        } = body;

        if (!id) {
            return NextResponse.json({ error: "Subscriber ID is required." }, { status: 400 });
        }

        const supabase = getAdminClient();

        // 1. ISP tenant record if record_type === 'isp'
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

        // 2. Hotspot voucher subscriber (HS-<id>)
        if (String(id).startsWith("HS-")) {
            const voucherId = String(id).replace("HS-", "");
            const vUpdates: Record<string, any> = {};
            if (phone !== undefined) vUpdates.phone_number = phone;
            if (plan !== undefined) vUpdates.package_name = plan;
            if (status !== undefined) vUpdates.status = String(status).toLowerCase();
            if (expiry_date !== undefined) vUpdates.expires_at = expiry_date;
            if (username !== undefined) vUpdates.code = username;
            if (router_id !== undefined && router_id !== "") vUpdates.router_id = Number(router_id);
            if (mac_address !== undefined) vUpdates.mac_address = mac_address;

            let { data, error } = await supabase
                .from("hotspot_vouchers")
                .update(vUpdates)
                .eq("id", voucherId)
                .select();

            // Fallback if DB has a CHECK constraint on hotspot_vouchers.status (e.g. only active/used/expired)
            if (error && vUpdates.status && (vUpdates.status === "paused" || vUpdates.status === "blocked")) {
                const fallbackUpdates: Record<string, any> = {
                    ...vUpdates,
                    status: "expired",
                };
                if (vUpdates.status === "blocked") {
                    fallbackUpdates.expires_at = new Date(0).toISOString();
                }
                const fb = await supabase
                    .from("hotspot_vouchers")
                    .update(fallbackUpdates)
                    .eq("id", voucherId)
                    .select();
                data = fb.data;
                error = fb.error;
            }

            if (error) {
                return NextResponse.json({ error: error.message }, { status: 500 });
            }
            return NextResponse.json({
                success: true,
                message: "Hotspot subscriber updated successfully.",
                subscriber: data?.[0] || null,
            });
        }

        // 3. PPPoE / Profile subscriber
        const updates: Record<string, any> = {};
        if (full_name !== undefined) updates.full_name = full_name;
        if (phone !== undefined) updates.phone = phone;
        if (plan !== undefined) updates.plan = plan;
        if (status !== undefined) updates.status = status;
        if (email !== undefined) updates.email = email;
        if (username !== undefined) updates.username = username;
        if (address !== undefined) updates.address = address;
        if (id_number !== undefined) updates.id_number = id_number;
        if (expiry_date !== undefined) updates.expiry_date = expiry_date;
        if (router_id !== undefined && router_id !== "") updates.router_id = Number(router_id);
        if (mac_address !== undefined) updates.mac_address = mac_address;
        if (ip_address !== undefined) updates.ip_address = ip_address;
        if (pppoe_password !== undefined && pppoe_password !== "") updates.pppoe_password = pppoe_password;
        if (connection_type !== undefined) updates.connection_type = connection_type;

        let { data, error } = await supabase
            .from("profiles")
            .update(updates)
            .eq("id", id)
            .select();

        if (error && (error.code === "PGRST204" || error.message?.includes("column"))) {
            const coreUpdates: Record<string, any> = {};
            if (full_name !== undefined) coreUpdates.full_name = full_name;
            if (phone !== undefined) coreUpdates.phone = phone;
            if (plan !== undefined) coreUpdates.plan = plan;
            if (status !== undefined) coreUpdates.status = status;
            if (email !== undefined) coreUpdates.email = email;
            if (username !== undefined) coreUpdates.username = username;
            if (address !== undefined) coreUpdates.address = address;
            if (id_number !== undefined) coreUpdates.id_number = id_number;
            const fb = await supabase.from("profiles").update(coreUpdates).eq("id", id).select();
            data = fb.data;
            error = fb.error;
        }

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
