import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || "https://asuxwdfunyfsymjhmexx.supabase.co").trim();
const SERVICE_KEY = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFzdXh3ZGZ1bnlmc3ltamhtZXh4Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDM2NDQxMiwiZXhwIjoyMDg1OTQwNDEyfQ.2pRrcX7n_40pGrq6QTCtNA4_ThEs9YZQCgfsI3Zzqzk"
).trim();

function getAdminClient() {
    return createClient(SUPABASE_URL, SERVICE_KEY, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
        },
    });
}

const ADMIN_ROLES = new Set([
    "owner",
    "admin",
    "super_admin",
    "isp_owner",
    "staff",
    "technician",
    "manager",
    "accountant",
    "employee",
]);
const SUPER_ADMIN_EMAILS = new Set(["muneneoscar599@gmail.com", "lordcommander334@gmail.com"]);

function normalizePhoneKey(val: unknown): string {
    const digits = String(val || "").replace(/\D/g, "");
    if (!digits) return "";
    return digits.length >= 9 ? digits.slice(-9) : digits;
}

function parseSafeDate(val: unknown): string | null {
    const raw = String(val || "").trim();
    if (!raw) return null;
    const normalized = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(raw) ? raw.replace(" ", "T") : raw;
    const dt = new Date(normalized);
    if (!isNaN(dt.getTime())) return dt.toISOString();
    const dtRaw = new Date(raw);
    return isNaN(dtRaw.getTime()) ? null : dtRaw.toISOString();
}

function isRealEmail(val: unknown): string {
    const s = String(val || "").trim().toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : "";
}

async function getProtectedIdentitySets(supabase: ReturnType<typeof getAdminClient>) {
    const protectedIds = new Set<string>();
    const protectedEmails = new Set<string>(SUPER_ADMIN_EMAILS);

    const [{ data: tenants }, { data: staffProfiles }] = await Promise.all([
        supabase.from("isp_tenants").select("owner_id, owner_email"),
        supabase
            .from("profiles")
            .select("id, email, role")
            .in("role", Array.from(ADMIN_ROLES)),
    ]);

    for (const t of tenants || []) {
        if (t.owner_id) protectedIds.add(String(t.owner_id));
        if (t.owner_email) protectedEmails.add(String(t.owner_email).trim().toLowerCase());
    }
    for (const sp of staffProfiles || []) {
        if (sp.id) protectedIds.add(String(sp.id));
        if (sp.email) protectedEmails.add(String(sp.email).trim().toLowerCase());
    }

    return { protectedIds, protectedEmails };
}

async function listAllAuthUsersMeta(supabase: ReturnType<typeof getAdminClient>) {
    const metaById = new Map<string, any>();
    const idByEmail = new Map<string, string>();
    try {
        let page = 1;
        while (page <= 20) {
            const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
            if (error || !data?.users?.length) break;
            for (const u of data.users) {
                metaById.set(String(u.id), u.user_metadata || {});
                if (u.email) idByEmail.set(String(u.email).toLowerCase(), String(u.id));
            }
            if (data.users.length < 1000) break;
            page++;
        }
    } catch {
        // non-fatal
    }
    return { metaById, idByEmail };
}

function extractCoreProfileRow(fullRow: Record<string, any>) {
    const core: Record<string, any> = {
        id: fullRow.id,
        full_name: fullRow.full_name,
        phone: fullRow.phone,
        plan: fullRow.plan,
        status: fullRow.status,
        role: fullRow.role || "subscriber",
        updated_at: fullRow.updated_at || new Date().toISOString(),
    };
    if (fullRow.email !== undefined) core.email = fullRow.email;
    if (fullRow.username !== undefined && fullRow.username !== null) core.username = fullRow.username;
    if (fullRow.address !== undefined) core.address = fullRow.address;
    if (fullRow.isp_id !== undefined) core.isp_id = fullRow.isp_id;
    return core;
}

async function upsertProfileSafe(
    supabase: ReturnType<typeof getAdminClient>,
    fullRow: Record<string, any>
) {
    let payload: Record<string, any> = { ...fullRow };
    let { data, error } = await supabase
        .from("profiles")
        .upsert(payload, { onConflict: "id" })
        .select()
        .maybeSingle();

    if (error && (error.code === "PGRST204" || error.message?.includes("column"))) {
        payload = extractCoreProfileRow(fullRow);
        const fb = await supabase
            .from("profiles")
            .upsert(payload, { onConflict: "id" })
            .select()
            .maybeSingle();
        data = fb.data;
        error = fb.error;
    }

    // Handle username uniqueness conflict (23505) cleanly
    if (error && (error.code === "23505" || error.message?.toLowerCase().includes("username"))) {
        const retryPayload = { ...payload };
        if (retryPayload.username) {
            retryPayload.username = `${String(retryPayload.username).slice(0, 20)}_${String(fullRow.id).slice(0, 6)}`;
        } else {
            delete retryPayload.username;
        }
        const r1 = await supabase
            .from("profiles")
            .upsert(retryPayload, { onConflict: "id" })
            .select()
            .maybeSingle();
        data = r1.data;
        error = r1.error;

        if (error && error.code === "23505") {
            delete retryPayload.username;
            const r2 = await supabase
                .from("profiles")
                .upsert(retryPayload, { onConflict: "id" })
                .select()
                .maybeSingle();
            data = r2.data;
            error = r2.error;
        }
    }

    return { data, error };
}

interface ProvisionContext {
    ispId: string | null;
    routerNameMap: Map<string, { id: number; name: string }>;
    existingByEmail: Map<string, string>;
    existingByPhone: Map<string, string>;
    protectedIds: Set<string>;
    protectedEmails: Set<string>;
    authUsersByEmail: Map<string, string>;
    authMetaById: Map<string, any>;
    authLoaded: boolean;
}

async function provisionSubscriberProfile(
    supabase: ReturnType<typeof getAdminClient>,
    rawRow: Record<string, any>,
    ctx: ProvisionContext
) {
    const phone = String(rawRow.phone || rawRow.mobile || rawRow.phone_number || "").trim();
    const realEmail = isRealEmail(rawRow.email);
    const firstLast = [rawRow.first_name, rawRow.last_name].filter(Boolean).join(" ").trim();
    const fullName =
        firstLast ||
        String(rawRow.full_name || rawRow.customer_name || rawRow.name || rawRow.username || phone || "Subscriber").trim();

    const rawUsernameCandidate = String(rawRow.username || rawRow.name || "").trim();
    const safeUsername = rawUsernameCandidate.length >= 3 ? rawUsernameCandidate : null;

    const plan = String(rawRow.package || rawRow.plan || "Basic").trim() || "Basic";
    const status = String(rawRow.status || "Active").trim() || "Active";
    const connTypeRaw = String(rawRow.type || rawRow.connection_type || "pppoe").toLowerCase();
    const connectionType = connTypeRaw.includes("hotspot") ? "hotspot" : "pppoe";
    const pppoePassword = String(rawRow.pppoe_password || rawRow.password || "").trim() || null;
    const expiryIso = parseSafeDate(rawRow.expiry_date || rawRow.expiry);
    const macAddress = String(rawRow.mac_address || "").trim() || null;
    const ipAddress = String(rawRow.ip_address || "").trim() || null;
    const accountNumber = String(rawRow.account_number || rawRow.id_number || "").trim() || null;
    const comment = String(rawRow.comment || rawRow.address || "").trim() || null;

    let routerId: number | null = rawRow.router_id ? Number(rawRow.router_id) : null;
    let routerName: string | null = String(rawRow.nas || rawRow.router_name || rawRow.router || "").trim() || null;
    if (!routerId && routerName) {
        const matched = ctx.routerNameMap.get(routerName.toLowerCase());
        if (matched) {
            routerId = matched.id;
            routerName = matched.name;
        }
    }

    const meta: Record<string, any> = {
        full_name: fullName,
        role: "subscriber",
        ...(ctx.ispId ? { isp_id: ctx.ispId } : {}),
        connection_type: connectionType,
        ...(pppoePassword ? { pppoe_password: pppoePassword } : {}),
        ...(routerId ? { router_id: routerId } : {}),
        ...(routerName ? { router_name: routerName } : {}),
        ...(expiryIso ? { expiry_date: expiryIso } : {}),
        ...(macAddress ? { mac_address: macAddress } : {}),
        ...(ipAddress ? { ip_address: ipAddress } : {}),
        ...(accountNumber ? { account_number: accountNumber } : {}),
        ...(comment ? { comment } : {}),
    };

    const phoneKey = normalizePhoneKey(phone);
    // Never match, overwrite, or attach a protected admin, ISP owner, or staff account
    const safeEmail = realEmail && !ctx.protectedEmails.has(realEmail) ? realEmail : "";
    let uid: string | null =
        (safeEmail && ctx.existingByEmail.get(safeEmail)) ||
        (phoneKey && ctx.existingByPhone.get(phoneKey)) ||
        null;

    if (uid && ctx.protectedIds.has(uid)) {
        uid = null;
    }

    let allowProfileEmail = Boolean(safeEmail);

    if (uid) {
        await supabase.auth.admin.updateUserById(uid, { user_metadata: meta }).catch(() => {});
    } else {
        const phoneDigits = phone.replace(/\D/g, "") || "user";
        const synthEmail = `sub.${phoneDigits}.${crypto.randomBytes(4).toString("hex")}@subscriber.ispmynet.site`;
        const authEmail = safeEmail || synthEmail;
        const authPass = pppoePassword && pppoePassword.length >= 6
            ? pppoePassword
            : `Sub#${crypto.randomBytes(6).toString("hex")}`;

        let createRes = await supabase.auth.admin.createUser({
            email: authEmail,
            password: authPass,
            email_confirm: true,
            user_metadata: meta,
        });

        if (createRes.error && /already|registered|exists/i.test(createRes.error.message || "")) {
            if (!ctx.authLoaded) {
                const { idByEmail, metaById } = await listAllAuthUsersMeta(supabase);
                for (const [k, v] of idByEmail.entries()) ctx.authUsersByEmail.set(k, v);
                for (const [k, v] of metaById.entries()) ctx.authMetaById.set(k, v);
                ctx.authLoaded = true;
            }
            const existingAuthId = ctx.authUsersByEmail.get(authEmail.toLowerCase());
            const existingAuthMeta = existingAuthId ? ctx.authMetaById.get(existingAuthId) || {} : {};
            const existingAuthRole = String(existingAuthMeta.role || "").toLowerCase();
            const isProtectedExisting = Boolean(
                existingAuthId &&
                    (ctx.protectedIds.has(existingAuthId) ||
                        ctx.protectedEmails.has(authEmail.toLowerCase()) ||
                        ADMIN_ROLES.has(existingAuthRole))
            );

            if (existingAuthId && !isProtectedExisting) {
                uid = existingAuthId;
                await supabase.auth.admin.updateUserById(uid, { user_metadata: meta }).catch(() => {});
            } else {
                // Email belongs to a protected admin/owner or synthetic email collided:
                // isolate subscriber in a dedicated synthetic Auth account.
                if (isProtectedExisting) {
                    ctx.protectedEmails.add(authEmail.toLowerCase());
                    if (existingAuthId) ctx.protectedIds.add(existingAuthId);
                    allowProfileEmail = false;
                }
                const retryEmail = `sub.${phoneDigits}.${crypto.randomBytes(5).toString("hex")}@subscriber.ispmynet.site`;
                createRes = await supabase.auth.admin.createUser({
                    email: retryEmail,
                    password: authPass,
                    email_confirm: true,
                    user_metadata: meta,
                });
            }
        }

        if (!uid) {
            if (createRes.error || !createRes.data?.user?.id) {
                return {
                    error: createRes.error?.message || "Failed to provision subscriber auth identity",
                    subscriber: null,
                };
            }
            uid = createRes.data.user.id;
        }
    }

    if (allowProfileEmail && safeEmail && uid && !ctx.protectedIds.has(uid)) {
        ctx.existingByEmail.set(safeEmail, uid);
    }
    if (phoneKey && uid && !ctx.protectedIds.has(uid)) {
        ctx.existingByPhone.set(phoneKey, uid);
    }

    const profileRow: Record<string, any> = {
        id: uid,
        full_name: fullName,
        phone: phone || "N/A",
        plan,
        status,
        role: "subscriber",
        updated_at: new Date().toISOString(),
    };
    if (safeUsername) profileRow.username = safeUsername;
    if (allowProfileEmail && safeEmail) profileRow.email = safeEmail;
    if (ctx.ispId) profileRow.isp_id = ctx.ispId;
    if (comment) profileRow.address = comment;
    if (accountNumber) profileRow.id_number = accountNumber;
    if (connectionType) profileRow.connection_type = connectionType;
    if (pppoePassword) profileRow.pppoe_password = pppoePassword;
    if (routerId) profileRow.router_id = routerId;
    if (expiryIso) profileRow.expiry_date = expiryIso;
    if (macAddress) profileRow.mac_address = macAddress;
    if (ipAddress) profileRow.ip_address = ipAddress;

    const { data, error } = await upsertProfileSafe(supabase, profileRow);
    if (error) {
        return { error: error.message, subscriber: null };
    }
    return {
        error: null,
        subscriber: {
            ...(data || {}),
            connection_type: data?.connection_type || connectionType,
            router_id: data?.router_id || routerId,
            router_name: routerName || null,
            expiry_date: data?.expiry_date || expiryIso,
        },
    };
}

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

            const { data: authData } = await supabase.auth.admin.getUserById(singleId).catch(() => ({ data: { user: null } }));
            const meta = authData?.user?.user_metadata || {};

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

            const effectiveRouterId = p.router_id || meta.router_id || null;
            const routerObj = effectiveRouterId ? routerMap.get(String(effectiveRouterId)) : null;
            const effectiveExpiry = p.expiry_date || meta.expiry_date || null;
            const now = new Date();
            const isExpired = effectiveExpiry ? new Date(effectiveExpiry) <= now : false;
            const isOnline = String(p.status || "").toLowerCase() === "active" && !isExpired && Boolean(p.is_online ?? true);
            const lifetimeValue = payments
                .filter((tx) => String(tx.status || "").toUpperCase() === "COMPLETED")
                .reduce((s, tx) => s + (Number(tx.amount) || 0), 0);

            return NextResponse.json({
                subscriber: {
                    ...p,
                    router_id: effectiveRouterId,
                    expiry_date: effectiveExpiry,
                    pppoe_password: p.pppoe_password || meta.pppoe_password || "",
                    id_number: p.id_number || meta.account_number || "",
                    username: p.username || p.full_name || p.phone,
                    record_type: p.connection_type || meta.connection_type || "pppoe",
                    is_online: isOnline,
                    last_online: p.last_online || p.updated_at || p.created_at,
                    router_name: routerObj?.name || meta.router_name || "Core Router",
                    mac_address: p.mac_address || meta.mac_address || "—",
                    ip_address: p.ip_address || meta.ip_address || "Dynamic (PPPoE)",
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
            .order("created_at", { ascending: false })
            .limit(2000);

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        const { metaById } = await listAllAuthUsersMeta(supabase);
        const now = new Date();

        // Strict tenant isolation + EXCLUDE admin/staff profiles!
        const filteredProfiles = (profilesData || [])
            .filter((p: any) => {
                if (ispId && String(p.isp_id || "") !== String(ispId)) return false;
                if (ownerId && String(p.id) === ownerId) return false;
                if (ownerEmail && p.email && String(p.email).toLowerCase() === ownerEmail) return false;
                if (p.email && SUPER_ADMIN_EMAILS.has(String(p.email).toLowerCase())) return false;
                if (p.role && ADMIN_ROLES.has(String(p.role).toLowerCase())) return false;
                return true;
            })
            .map((p: any) => {
                const meta = metaById.get(String(p.id)) || {};
                const effectiveRouterId = p.router_id || meta.router_id || null;
                const routerObj = effectiveRouterId ? routerMap.get(String(effectiveRouterId)) : null;
                const effectiveExpiry = p.expiry_date || meta.expiry_date || null;
                const isExpired = effectiveExpiry ? new Date(effectiveExpiry) <= now : false;
                const isActive = String(p.status || "").toLowerCase() === "active" && !isExpired;
                return {
                    ...p,
                    router_id: effectiveRouterId,
                    expiry_date: effectiveExpiry,
                    username: p.username || p.full_name || p.phone,
                    record_type: p.connection_type || meta.connection_type || "pppoe",
                    is_online: isActive && Boolean(p.is_online ?? false),
                    last_online: p.last_online || p.updated_at || p.created_at,
                    router_name: routerObj?.name || meta.router_name || "—",
                };
            });

        // Include hotspot users scoped to this ISP (by isp_id OR by router_id belonging to this ISP)
        const { data: vouchersData } = await supabase
            .from("hotspot_vouchers")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(2000);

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

        const ispId = body.isp_id || null;
        const { data: routers } = await supabase.from("mikrotik_routers").select("id, name, isp_id");
        const routerNameMap = new Map<string, { id: number; name: string }>();
        for (const r of routers || []) {
            if (!r.name) continue;
            const key = String(r.name).trim().toLowerCase();
            // Prefer routers belonging to this ISP
            if (!routerNameMap.has(key) || (ispId && String(r.isp_id || "") === String(ispId))) {
                routerNameMap.set(key, { id: Number(r.id), name: String(r.name) });
            }
        }

        const { protectedIds, protectedEmails } = await getProtectedIdentitySets(supabase);

        let existingQuery = supabase.from("profiles").select("id, email, phone, role").limit(5000);
        if (ispId) existingQuery = existingQuery.eq("isp_id", ispId);
        const { data: existingProfiles } = await existingQuery;

        const existingByEmail = new Map<string, string>();
        const existingByPhone = new Map<string, string>();
        for (const ep of existingProfiles || []) {
            const epId = String(ep.id);
            const epEmail = String(ep.email || "").trim().toLowerCase();
            const epRole = String(ep.role || "").trim().toLowerCase();
            if (protectedIds.has(epId) || (epEmail && protectedEmails.has(epEmail)) || (epRole && ADMIN_ROLES.has(epRole))) {
                continue;
            }
            if (epEmail) existingByEmail.set(epEmail, epId);
            const pk = normalizePhoneKey(ep.phone);
            if (pk) existingByPhone.set(pk, epId);
        }

        const ctx: ProvisionContext = {
            ispId,
            routerNameMap,
            existingByEmail,
            existingByPhone,
            protectedIds,
            protectedEmails,
            authUsersByEmail: new Map<string, string>(),
            authMetaById: new Map<string, any>(),
            authLoaded: false,
        };

        // Bulk CSV Import branch
        if (Array.isArray(body.subscribers)) {
            if (body.subscribers.length === 0) {
                return NextResponse.json({ error: "No valid rows found in CSV." }, { status: 400 });
            }

            const importedSubs: any[] = [];
            const rowErrors: string[] = [];

            // Process 5 concurrent subscribers per slice so batches stay well under serverless limits
            const CONCURRENCY = 5;
            for (let i = 0; i < body.subscribers.length; i += CONCURRENCY) {
                const slice = body.subscribers.slice(i, i + CONCURRENCY);
                const results = await Promise.all(
                    slice.map((row: any) => provisionSubscriberProfile(supabase, row, ctx))
                );
                for (const r of results) {
                    if (r.subscriber) importedSubs.push(r.subscriber);
                    else if (r.error) rowErrors.push(r.error);
                }
            }

            if (importedSubs.length === 0 && rowErrors.length > 0) {
                return NextResponse.json({ error: rowErrors[0] }, { status: 500 });
            }

            return NextResponse.json({
                success: true,
                imported: importedSubs.length,
                failed: rowErrors.length,
                message: `Successfully imported ${importedSubs.length} subscriber(s)${rowErrors.length ? ` (${rowErrors.length} skipped)` : ""}.`,
                subscribers: importedSubs,
            });
        }

        // Single Subscriber Creation
        if (!body.full_name || !body.phone) {
            return NextResponse.json(
                { error: "Full name and phone number are required." },
                { status: 400 }
            );
        }

        const singleResult = await provisionSubscriberProfile(supabase, body, ctx);
        if (singleResult.error || !singleResult.subscriber) {
            return NextResponse.json(
                { error: singleResult.error || "Failed to create subscriber." },
                { status: 500 }
            );
        }

        return NextResponse.json({
            success: true,
            message: "Subscriber created successfully.",
            subscriber: singleResult.subscriber,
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
        // Guard against modifying protected admin, ISP owner, or staff accounts
        const { protectedIds, protectedEmails } = await getProtectedIdentitySets(supabase);
        const { data: targetProfile } = await supabase
            .from("profiles")
            .select("id, email, role")
            .eq("id", id)
            .maybeSingle();
        const { data: authData } = await supabase.auth.admin.getUserById(id).catch(() => ({ data: { user: null } }));
        const targetProfileRole = String(targetProfile?.role || "").toLowerCase();
        const targetMetaRole = String(authData?.user?.user_metadata?.role || "").toLowerCase();
        const targetEmail = String(targetProfile?.email || authData?.user?.email || "").trim().toLowerCase();

        if (
            protectedIds.has(String(id)) ||
            (targetEmail && protectedEmails.has(targetEmail)) ||
            ADMIN_ROLES.has(targetProfileRole) ||
            ADMIN_ROLES.has(targetMetaRole)
        ) {
            return NextResponse.json(
                { error: "Protected admin or ISP owner accounts cannot be modified as subscribers." },
                { status: 403 }
            );
        }

        const safeUser = username !== undefined && String(username).trim().length >= 3 ? String(username).trim() : undefined;
        const safeUpdateEmail = email !== undefined ? isRealEmail(email) : undefined;
        const updates: Record<string, any> = {
            updated_at: new Date().toISOString(),
        };
        if (full_name !== undefined) updates.full_name = full_name;
        if (phone !== undefined) updates.phone = phone;
        if (plan !== undefined) updates.plan = plan;
        if (status !== undefined) updates.status = status;
        if (safeUpdateEmail !== undefined) {
            updates.email = safeUpdateEmail && !protectedEmails.has(safeUpdateEmail) ? safeUpdateEmail : null;
        }
        if (safeUser !== undefined) updates.username = safeUser;
        if (address !== undefined) updates.address = address;
        if (id_number !== undefined) updates.id_number = id_number;
        if (expiry_date !== undefined) updates.expiry_date = parseSafeDate(expiry_date);
        if (router_id !== undefined && router_id !== "") updates.router_id = Number(router_id);
        if (mac_address !== undefined) updates.mac_address = mac_address;
        if (ip_address !== undefined) updates.ip_address = ip_address;
        if (pppoe_password !== undefined && pppoe_password !== "") updates.pppoe_password = pppoe_password;
        if (connection_type !== undefined) updates.connection_type = connection_type;

        // Also sync extended fields in auth.users.user_metadata cleanly
        if (authData?.user) {
            const existingMeta = authData.user.user_metadata || {};
            const mergedMeta: Record<string, any> = { ...existingMeta };
            if (full_name !== undefined) mergedMeta.full_name = full_name;
            if (id_number !== undefined) mergedMeta.account_number = id_number;
            if (expiry_date !== undefined) mergedMeta.expiry_date = parseSafeDate(expiry_date);
            if (router_id !== undefined && router_id !== "") mergedMeta.router_id = Number(router_id);
            if (mac_address !== undefined) mergedMeta.mac_address = mac_address;
            if (ip_address !== undefined) mergedMeta.ip_address = ip_address;
            if (pppoe_password !== undefined && pppoe_password !== "") mergedMeta.pppoe_password = pppoe_password;
            if (connection_type !== undefined) mergedMeta.connection_type = connection_type;
            await supabase.auth.admin.updateUserById(id, { user_metadata: mergedMeta }).catch(() => {});
        }

        let { data, error } = await supabase
            .from("profiles")
            .update(updates)
            .eq("id", id)
            .select();

        if (error && (error.code === "PGRST204" || error.message?.includes("column"))) {
            const coreUpdates: Record<string, any> = {
                updated_at: new Date().toISOString(),
            };
            if (full_name !== undefined) coreUpdates.full_name = full_name;
            if (phone !== undefined) coreUpdates.phone = phone;
            if (plan !== undefined) coreUpdates.plan = plan;
            if (status !== undefined) coreUpdates.status = status;
            if (email !== undefined) coreUpdates.email = isRealEmail(email) || null;
            if (safeUser !== undefined) coreUpdates.username = safeUser;
            if (address !== undefined) coreUpdates.address = address;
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

        // 2. Try deleting from profiles (+ auth user), blocking protected admin/owner profiles
        const { data: targetProfile } = await supabase
            .from("profiles")
            .select("id, email, role")
            .eq("id", idParam)
            .maybeSingle();

        if (targetProfile) {
            const { protectedIds, protectedEmails } = await getProtectedIdentitySets(supabase);
            const targetEmail = String(targetProfile.email || "").trim().toLowerCase();
            const targetRole = String(targetProfile.role || "").toLowerCase();
            if (
                protectedIds.has(String(idParam)) ||
                (targetEmail && protectedEmails.has(targetEmail)) ||
                ADMIN_ROLES.has(targetRole)
            ) {
                return NextResponse.json(
                    { error: "Protected admin or ISP owner accounts cannot be deleted as subscribers." },
                    { status: 403 }
                );
            }
        }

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
            await supabase.auth.admin.deleteUser(idParam).catch(() => {});
            return NextResponse.json({
                success: true,
                message: "Subscriber deleted permanently.",
                deleted: profileDeleted,
            });
        }

        // 3. Otherwise delete from isp_tenants (Super Admin ISP deletion)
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
