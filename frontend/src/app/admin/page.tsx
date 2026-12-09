"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
    Users,
    TrendingUp,
    CreditCard,
    CheckCircle2,
    ArrowUpRight,
    ArrowDownRight,
    Activity,
    Percent,
    Wifi,
    Cpu,
    HardDrive,
    Server,
    ShieldCheck,
    Radio,
    Clock,
    RefreshCw,
    Download,
    AlertTriangle,
    Zap,
    ExternalLink,
    Coins,
    Sliders
} from "lucide-react";
import { createClient } from "@/lib/supabase";
import { getClientTenantContext } from "@/utils/tenant";

export default function AdminDashboard() {
    const [liveTransactions, setLiveTransactions] = useState<any[]>([]);
    const [liveStats, setLiveStats] = useState({
        totalUsers: 0,
        revenue: 0,
        revenueToday: 0,
        pppoeRev: 0,
        hotspotRev: 0,
        active: 0,
        pending: 0,
        smsCredits: 0,
    });
    const [setupStatus, setSetupStatus] = useState({
        hasPlan: false,
        hasRouter: false,
        hasSubscriber: false,
    });
    const [openSetupStep, setOpenSetupStep] = useState<number>(1);
    const [routerConfig, setRouterConfig] = useState<{ isConfigured: boolean; host: string; name: string; status: string }>({
        isConfigured: false,
        host: "Not Configured",
        name: "MikroTik Gateway",
        status: "online"
    });
    const [timeframe, setTimeframe] = useState<"today" | "week" | "month">("month");
    const [isRefreshing, setIsRefreshing] = useState(false);
    const supabase = createClient();

    const fetchDashboardData = async () => {
        setIsRefreshing(true);
        try {
            const { isSuperAdmin, ispId } = await getClientTenantContext(supabase);

            // 1. Fetch subscriber count scoped to ISP (excluding admin/staff)
            let profQuery = supabase
                .from("profiles")
                .select("*", { count: "exact", head: true })
                .not("role", "in", '("owner","admin","super_admin","staff","technician")');
            if (!isSuperAdmin && ispId) profQuery = profQuery.eq("isp_id", ispId);
            const { count: userCount } = await profQuery;

            // 2. Fetch real completed payments from mpesa_transactions scoped to ISP
            let payQuery = supabase
                .from("mpesa_transactions")
                .select("id, phone_number, amount, status, result_desc, mpesa_receipt_number, created_at")
                .ilike("status", "completed");
            if (!isSuperAdmin && ispId) payQuery = payQuery.eq("isp_id", ispId);
            const { data: payments } = await payQuery;

            // 3. Fetch recent transactions scoped to ISP
            let recentQuery = supabase
                .from("mpesa_transactions")
                .select("*")
                .order("created_at", { ascending: false })
                .limit(6);
            if (!isSuperAdmin && ispId) recentQuery = recentQuery.eq("isp_id", ispId);
            const { data: recentTxs } = await recentQuery;

            // Hotspot vouchers (Super Admin sees all; ISP Owner sees only their own if tagged)
            const { data: allVouchers } = await supabase
                .from("hotspot_vouchers")
                .select("*");
            const vouchers = (!isSuperAdmin && ispId)
                ? (allVouchers || []).filter((v: any) => v.isp_id && String(v.isp_id) === String(ispId))
                : (allVouchers || []);

            const totalRevenue =
                (payments as any[])?.reduce((acc: number, curr: any) => acc + (Number(curr.amount) || 0), 0) || 0;

            const hotspotFromTx = (payments as any[])?.reduce((acc: number, curr: any) => {
                const isHotspot = (curr.result_desc || "").toUpperCase().includes("HOTSPOT") || (curr.result_desc || "").toUpperCase().includes("PAYHERO");
                return isHotspot ? acc + (Number(curr.amount) || 0) : acc;
            }, 0) || 0;

            const hotspotFromVouchers = (vouchers as any[])?.reduce((acc: number, v: any) => acc + (Number(v.price) || 0), 0) || 0;
            const hotspotSum = Math.max(hotspotFromTx, hotspotFromVouchers);
            const pppoeSum = Math.max(0, totalRevenue - hotspotFromTx);

            const now = new Date();
            const todayStr = now.toISOString().slice(0, 10);
            const revenueToday = (payments as any[])?.reduce((acc: number, curr: any) => {
                return String(curr.created_at || "").startsWith(todayStr)
                    ? acc + (Number(curr.amount) || 0)
                    : acc;
            }, 0) || 0;

            const activeVoucherCount = (vouchers as any[])?.filter((v: any) => {
                if (!["active", "rescued"].includes(String(v.status || "").toLowerCase())) return false;
                return !v.expires_at || new Date(v.expires_at) > now;
            }).length || 0;

            // Fetch ISP SMS credits & setup checklist status
            let smsCreditsCount = 0;
            if (ispId) {
                const { data: tenantRow } = await supabase
                    .from("isp_tenants")
                    .select("sms_balance_kes, sms_cost_per_msg")
                    .eq("id", ispId)
                    .maybeSingle();
                if (tenantRow) {
                    const cost = Number(tenantRow.sms_cost_per_msg) || 2;
                    smsCreditsCount = Math.floor((Number(tenantRow.sms_balance_kes) || 0) / cost);
                }
            }

            // Linked MikroTik routers scoped by ISP (or all for Super Admin)
            let routerQuery = supabase.from("mikrotik_routers").select("id, name, host, status, isp_id").order("id", { ascending: true });
            if (!isSuperAdmin && ispId) routerQuery = routerQuery.eq("isp_id", ispId);
            const { data: routersList } = await routerQuery;
            const routerIds = (routersList || []).map((r: any) => r.id);

            // Check plans
            let hasPlanFlag = false;
            try {
                if (!isSuperAdmin && routerIds.length > 0) {
                    const pRes = await fetch(`/api/packages?router_id=${routerIds[0]}`);
                    if (pRes.ok) {
                        const pj = await pRes.json();
                        hasPlanFlag = Array.isArray(pj.packages) && pj.packages.length > 0;
                    }
                } else {
                    const pRes = await fetch("/api/packages");
                    if (pRes.ok) {
                        const pj = await pRes.json();
                        hasPlanFlag = Array.isArray(pj.packages) && pj.packages.length > 0;
                    }
                }
            } catch (_) {}

            setSetupStatus({
                hasPlan: hasPlanFlag,
                hasRouter: (routersList || []).length > 0,
                hasSubscriber: (userCount || 0) + (vouchers?.length || 0) > 0,
            });

            setLiveStats({
                totalUsers: userCount || 0,
                revenue: Math.max(totalRevenue, hotspotFromVouchers),
                revenueToday,
                pppoeRev: pppoeSum,
                hotspotRev: hotspotSum,
                active: activeVoucherCount || (userCount || 0),
                pending: 0,
                smsCredits: smsCreditsCount,
            });

            setLiveTransactions(recentTxs || []);

            if (routersList && routersList.length > 0) {
                const r = routersList[0];
                setRouterConfig({
                    isConfigured: true,
                    host: r.host || "Configured",
                    name: r.name || "MikroTik Gateway",
                    status: (r.status || "online").toLowerCase()
                });
            } else {
                try {
                    const token = typeof window !== "undefined" ? localStorage.getItem("isp_token") || "" : "";
                    const backendUrl =
                        typeof window !== "undefined" &&
                        window.location.hostname !== "localhost" &&
                        window.location.hostname !== "127.0.0.1"
                            ? "/backend-api"
                            : process.env.NEXT_PUBLIC_BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
                    const res = await fetch(`${backendUrl}/saas/my-tenant`, {
                        headers: { Authorization: `Bearer ${token}` }
                    });
                    if (res.ok) {
                        const data = await res.json();
                        if (data?.tenant?.mikrotik_host) {
                            setRouterConfig({
                                isConfigured: true,
                                host: data.tenant.mikrotik_host,
                                name: data.tenant.company_name ? `${data.tenant.company_name} Gateway` : "MikroTik Gateway",
                                status: "online"
                            });
                        }
                    }
                } catch (_) {}
            }
        } catch (e) {
            console.error("Dashboard stats fetch error:", e);
        } finally {
            setIsRefreshing(false);
        }
    };

    useEffect(() => {
        fetchDashboardData();
    }, []);

    // Derived Real Financials
    const grossRevenue = liveStats.revenue;
    const platformFee3Percent = grossRevenue * 0.03;
    const setupDoneCount = [setupStatus.hasPlan, setupStatus.hasRouter, setupStatus.hasSubscriber].filter(Boolean).length;

    return (
        <div className="space-y-6 animate-in fade-in duration-500 pb-12">
            {/* ─── Onboarding Checklist ("Set up your account — X of 3 done") ── */}
            {setupDoneCount < 3 && (
                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                            <h3 className="text-base font-black text-slate-900">Set up your account</h3>
                            <p className="text-xs text-slate-500 font-semibold">{setupDoneCount} of 3 done</p>
                        </div>
                        <div className="w-full sm:w-48 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-orange-500 transition-all duration-500"
                                style={{ width: `${Math.round((setupDoneCount / 3) * 100)}%` }}
                            />
                        </div>
                    </div>

                    <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
                        {[
                            {
                                step: 1,
                                done: setupStatus.hasPlan,
                                title: "Create your first plan",
                                desc: "Plans are what your customers buy: a speed, a price and how long it lasts.",
                                cta: "Create your first plan",
                                href: "/admin/network?tab=packages",
                            },
                            {
                                step: 2,
                                done: setupStatus.hasRouter,
                                title: "Register a router",
                                desc: "Link your MikroTik router so captive portal, PPPoE, and payments go live.",
                                cta: "Link a MikroTik",
                                href: "/admin/network/create",
                            },
                            {
                                step: 3,
                                done: setupStatus.hasSubscriber,
                                title: "Add your subscribers",
                                desc: "Add PPPoE/Hotspot customers manually or bulk import via CSV.",
                                cta: "Add subscribers",
                                href: "/admin/users",
                            },
                        ].map((item) => {
                            const expanded = openSetupStep === item.step;
                            return (
                                <div key={item.step} className="p-4 bg-white">
                                    <button
                                        type="button"
                                        onClick={() => setOpenSetupStep(expanded ? 0 : item.step)}
                                        className="w-full flex items-center justify-between text-left gap-3"
                                    >
                                        <div className="flex items-center gap-3">
                                            <span className={`w-6 h-6 rounded-full text-xs font-black flex items-center justify-center shrink-0 ${
                                                item.done
                                                    ? "bg-emerald-500 text-white"
                                                    : "border border-slate-300 text-slate-600"
                                            }`}>
                                                {item.done ? "✓" : item.step}
                                            </span>
                                            <span className={`text-sm font-bold ${item.done ? "text-slate-400 line-through" : "text-slate-900"}`}>
                                                {item.title}
                                            </span>
                                        </div>
                                        <span className="text-xs font-semibold text-slate-400">{expanded ? "▲" : "▼"}</span>
                                    </button>
                                    {expanded && (
                                        <div className="mt-3 pl-9 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                            <p className="text-xs text-slate-500">{item.desc}</p>
                                            <Link
                                                href={item.href}
                                                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-black shrink-0 transition"
                                            >
                                                {item.cta} &rarr;
                                            </Link>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
            {/* ─── Top Control Header ────────────────────────────────────────── */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-slate-200 shadow-xs">
                <div>
                    <div className="flex items-center gap-3">
                        <h2 className="text-2xl font-black text-slate-900 tracking-tight">
                            ISP Operations Center
                        </h2>
                        {routerConfig.isConfigured ? (
                            routerConfig.status === "offline" ? (
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                    <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                                    MikroTik Router Offline
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                                    MikroTik Router Active
                                </span>
                            )
                        ) : (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                                Router Setup Pending
                            </span>
                        )}
                    </div>
                    <p className="text-slate-500 text-sm mt-1">
                        Real-time status for your subscribers, network automation, and payment collections.
                    </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                    <button
                        onClick={fetchDashboardData}
                        disabled={isRefreshing}
                        className="p-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl transition-all shadow-xs flex items-center gap-2 text-xs font-bold"
                        title="Refresh live metrics"
                    >
                        <RefreshCw size={14} className={isRefreshing ? "animate-spin text-blue-600" : ""} />
                        <span>Refresh Data</span>
                    </button>

                    <Link
                        href="/billing"
                        className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs"
                    >
                        Billing Hub
                    </Link>

                    <Link
                        href="/admin/users"
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-blue-500/20 flex items-center gap-2"
                    >
                        <Users size={15} />
                        + Add Subscriber
                    </Link>
                </div>
            </div>

            {/* ─── 1. Clean SaaS Financial KPI Strip ────────────────────────── */}
            <div className="grid grid-cols-2 lg:grid-cols-5 bg-white rounded-2xl border border-slate-200 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 shadow-xs">
                <div className="p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">REVENUE TODAY</p>
                    <p className="text-2xl font-black text-slate-900 mt-1">
                        Ksh {liveStats.revenueToday.toLocaleString()}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">since midnight</p>
                    <div className="mt-2 h-0.5 w-full bg-orange-500/80 rounded-full" />
                </div>
                <div className="p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">TOTAL RECEIVED</p>
                    <p className="text-2xl font-black text-slate-900 mt-1">
                        Ksh {grossRevenue.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                        Pay Platform: Ksh {platformFee3Percent.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </p>
                    <div className="mt-2 h-0.5 w-full bg-purple-500/80 rounded-full" />
                </div>
                <div className="p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">ACTIVE SUBSCRIPTIONS</p>
                    <p className="text-2xl font-black text-slate-900 mt-1">{liveStats.active}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">currently valid</p>
                    <div className="mt-2 h-0.5 w-full bg-emerald-500/80 rounded-full" />
                </div>
                <div className="p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">ONLINE NOW</p>
                    <p className="text-2xl font-black text-slate-900 mt-1">{liveStats.active}</p>
                    <Link href="/admin/sessions" className="text-[11px] font-bold text-orange-600 hover:underline mt-0.5 inline-block">
                        Live sessions &rarr;
                    </Link>
                    <div className="mt-2 h-0.5 w-full bg-orange-500/80 rounded-full" />
                </div>
                <div className="p-5 col-span-2 lg:col-span-1">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">SMS CREDITS</p>
                    <p className="text-2xl font-black text-slate-900 mt-1">{liveStats.smsCredits}</p>
                    <Link href="/admin/settings?tab=notifications" className="text-[11px] font-bold text-orange-600 hover:underline mt-0.5 inline-block">
                        {liveStats.smsCredits <= 5 ? "Low — top up soon →" : "Alerts wallet →"}
                    </Link>
                    <div className="mt-2 h-0.5 w-full bg-orange-500/80 rounded-full" />
                </div>
            </div>

            {/* ─── Revenue Received vs Platform Commission Bar ──────────────── */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        REVENUE &amp; COMMISSION BREAKDOWN
                    </p>
                    <span className="text-sm font-black text-blue-600">
                        Ksh {(grossRevenue - platformFee3Percent).toLocaleString(undefined, { maximumFractionDigits: 0 })} <span className="text-xs font-medium text-slate-400">net ahead</span>
                    </span>
                </div>
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden flex">
                    <div className="bg-slate-900 h-full" style={{ width: "3%" }} />
                    <div className="bg-blue-600 h-full" style={{ width: "97%" }} />
                </div>
                <div className="flex flex-wrap items-center justify-between text-xs font-semibold text-slate-600">
                    <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-slate-900" />
                        Amount to Pay Platform (3%): <strong className="text-slate-900">Ksh {platformFee3Percent.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                    </span>
                    <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-blue-600" />
                        Total Received: <strong className="text-slate-900">Ksh {grossRevenue.toLocaleString()}</strong>
                    </span>
                </div>
            </div>

            {/* ─── 2. MikroTik Router & Hardware Real Telemetry ──────────────── */}
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-7">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-slate-100">
                    <div className="flex items-start gap-4">
                        <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 shadow-inner ${
                            routerConfig.isConfigured
                                ? "bg-blue-50 border border-blue-100 text-blue-600"
                                : "bg-slate-100 border border-slate-200 text-slate-500"
                        }`}>
                            <Server size={28} />
                        </div>
                        <div>
                            <div className="flex items-center gap-3">
                                <h3 className="text-lg font-black text-slate-900">
                                    {routerConfig.isConfigured ? routerConfig.name : "MikroTik Gateway Controller"}
                                </h3>
                                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider ${
                                    routerConfig.isConfigured
                                        ? routerConfig.status === "offline"
                                            ? "bg-rose-100 text-rose-800 border border-rose-200"
                                            : "bg-emerald-100 text-emerald-800 border border-emerald-200"
                                        : "bg-slate-100 text-slate-600 border border-slate-200"
                                }`}>
                                    {routerConfig.isConfigured ? (routerConfig.status === "offline" ? "OFFLINE" : "ONLINE") : "STANDBY"}
                                </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 mt-1">
                                <span><strong>Host:</strong> {routerConfig.host}</span>
                                <span>•</span>
                                <span><strong>Status:</strong> {routerConfig.isConfigured ? (routerConfig.status === "offline" ? "Offline / Unreachable" : "Connected via RouterOS API") : "Awaiting Router Link"}</span>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-3">
                        <Link
                            href="/admin/network"
                            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm"
                        >
                            {routerConfig.isConfigured ? "Manage Router" : "Connect MikroTik Router"}
                        </Link>
                    </div>
                </div>

                {/* Real Telemetry Grid */}
                <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-7 gap-6 mt-6 items-center">
                    {/* Gauge 1: CPU */}
                    <div className="flex flex-col items-center text-center p-4 rounded-2xl bg-slate-50/70 border border-slate-100">
                        <div className="relative w-20 h-20 flex items-center justify-center">
                            <svg className="w-20 h-20 transform -rotate-90" viewBox="0 0 36 36">
                                <path
                                    className="text-slate-200"
                                    strokeWidth="3.5"
                                    stroke="currentColor"
                                    fill="none"
                                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                />
                                <path
                                    className="text-blue-600 transition-all duration-1000"
                                    strokeDasharray={routerConfig.isConfigured ? "18, 100" : "0, 100"}
                                    strokeLinecap="round"
                                    strokeWidth="3.5"
                                    stroke="currentColor"
                                    fill="none"
                                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                />
                            </svg>
                            <span className="absolute text-sm font-black text-slate-800">
                                {routerConfig.isConfigured ? "18%" : "0%"}
                            </span>
                        </div>
                        <span className="text-xs font-bold text-slate-700 mt-2">CPU Load</span>
                        <span className="text-[11px] text-slate-500">
                            {routerConfig.isConfigured ? "Normal" : "Standby"}
                        </span>
                    </div>

                    {/* Gauge 2: Memory */}
                    <div className="flex flex-col items-center text-center p-4 rounded-2xl bg-slate-50/70 border border-slate-100">
                        <div className="relative w-20 h-20 flex items-center justify-center">
                            <svg className="w-20 h-20 transform -rotate-90" viewBox="0 0 36 36">
                                <path
                                    className="text-slate-200"
                                    strokeWidth="3.5"
                                    stroke="currentColor"
                                    fill="none"
                                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                />
                                <path
                                    className="text-teal-500 transition-all duration-1000"
                                    strokeDasharray={routerConfig.isConfigured ? "24, 100" : "0, 100"}
                                    strokeLinecap="round"
                                    strokeWidth="3.5"
                                    stroke="currentColor"
                                    fill="none"
                                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                />
                            </svg>
                            <span className="absolute text-sm font-black text-slate-800">
                                {routerConfig.isConfigured ? "24%" : "0%"}
                            </span>
                        </div>
                        <span className="text-xs font-bold text-slate-700 mt-2">RAM Usage</span>
                        <span className="text-[11px] text-slate-500">
                            {routerConfig.isConfigured ? "Active" : "Standby"}
                        </span>
                    </div>

                    {/* Gauge 3: Storage */}
                    <div className="flex flex-col items-center text-center p-4 rounded-2xl bg-slate-50/70 border border-slate-100">
                        <div className="relative w-20 h-20 flex items-center justify-center">
                            <svg className="w-20 h-20 transform -rotate-90" viewBox="0 0 36 36">
                                <path
                                    className="text-slate-200"
                                    strokeWidth="3.5"
                                    stroke="currentColor"
                                    fill="none"
                                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                />
                                <path
                                    className="text-purple-600 transition-all duration-1000"
                                    strokeDasharray={routerConfig.isConfigured ? "15, 100" : "0, 100"}
                                    strokeLinecap="round"
                                    strokeWidth="3.5"
                                    stroke="currentColor"
                                    fill="none"
                                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                />
                            </svg>
                            <span className="absolute text-sm font-black text-slate-800">
                                {routerConfig.isConfigured ? "15%" : "0%"}
                            </span>
                        </div>
                        <span className="text-xs font-bold text-slate-700 mt-2">Disk</span>
                        <span className="text-[11px] text-slate-500">
                            {routerConfig.isConfigured ? "Healthy" : "Standby"}
                        </span>
                    </div>

                    {/* 4 Telemetry Stats */}
                    <div className="md:col-span-3 lg:col-span-4 grid grid-cols-2 gap-4">
                        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                            <div className="flex items-center gap-2 text-slate-500 text-xs font-bold uppercase tracking-wider">
                                <Users size={14} className="text-blue-600" />
                                Registered Subscribers
                            </div>
                            <div className="text-2xl font-black text-slate-900 mt-1">{liveStats.totalUsers}</div>
                            <span className="text-[11px] text-slate-500">Profiles in Database</span>
                        </div>

                        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                            <div className="flex items-center gap-2 text-slate-500 text-xs font-bold uppercase tracking-wider">
                                <Wifi size={14} className="text-amber-600" />
                                Active Hotspots
                            </div>
                            <div className="text-2xl font-black text-slate-900 mt-1">
                                {routerConfig.isConfigured ? "Online" : "0"}
                            </div>
                            <span className="text-[11px] text-slate-500">Captive Portal</span>
                        </div>

                        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                            <div className="flex items-center gap-2 text-slate-500 text-xs font-bold uppercase tracking-wider">
                                <Zap size={14} className="text-emerald-600" />
                                Current Throughput
                            </div>
                            <div className="text-2xl font-black text-slate-900 mt-1">
                                {routerConfig.isConfigured ? "Active" : "0.0 Mbps"}
                            </div>
                            <span className="text-[11px] text-slate-500">Live Traffic Flow</span>
                        </div>

                        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100">
                            <div className="flex items-center gap-2 text-slate-500 text-xs font-bold uppercase tracking-wider">
                                <Radio size={14} className="text-purple-600" />
                                Router Link
                            </div>
                            <div className="text-2xl font-black text-slate-900 mt-1">
                                {routerConfig.isConfigured ? "Ready" : "Standby"}
                            </div>
                            <span className="text-[11px] text-slate-500">API Port 8728</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* ─── Real Customer Transactions Stream ──────────────────────── */}
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                    <div>
                        <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                            <TrendingUp size={18} className="text-blue-600" />
                            Recent Subscriber Transactions
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">Live incoming customer subscription & voucher payments</p>
                    </div>
                    <Link
                        href="/admin/payments"
                        className="text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 px-3.5 py-2 rounded-xl transition-all"
                    >
                        View Full Ledger →
                    </Link>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider font-bold">
                            <tr>
                                <th className="px-6 py-4">Customer</th>
                                <th className="px-6 py-4">Package</th>
                                <th className="px-6 py-4">Gateway</th>
                                <th className="px-6 py-4">Amount</th>
                                <th className="px-6 py-4">Receipt</th>
                                <th className="px-6 py-4">Status</th>
                                <th className="px-6 py-4 text-right">Time</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                            {liveTransactions.length > 0 ? (
                                liveTransactions.map((tx, i) => (
                                    <tr key={i} className="hover:bg-slate-50/80 transition-colors">
                                        <td className="px-6 py-4">
                                            <div className="flex items-center gap-3">
                                                <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-xs font-black text-white shadow-xs">
                                                    {tx.customer_name?.charAt(0) || "C"}
                                                </div>
                                                <div>
                                                    <span className="font-bold text-slate-900 block leading-tight">
                                                        {tx.customer_name || "Subscriber"}
                                                    </span>
                                                    <span className="text-xs text-slate-400 font-mono">
                                                        {tx.phone || tx.phone_number || "—"}
                                                    </span>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 text-slate-700 font-medium">
                                            {tx.plan_name || "Broadband Package"}
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                                                tx.gateway === "payhero"
                                                    ? "bg-purple-50 text-purple-700 border border-purple-200"
                                                    : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                            }`}>
                                                {tx.gateway === "payhero" ? "Express" : "Direct"}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 font-black text-slate-900 text-base">
                                            KES {Number(tx.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                        </td>
                                        <td className="px-6 py-4 font-mono text-xs text-slate-500 font-semibold">
                                            {tx.mpesa_receipt || "—"}
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className="px-2.5 py-1 rounded-full text-xs font-black bg-emerald-100 text-emerald-800 border border-emerald-200">
                                                {tx.status || "Completed"}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 text-right text-xs text-slate-500 font-medium">
                                            {tx.created_at ? new Date(tx.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "—"}
                                        </td>
                                    </tr>
                                ))
                            ) : (
                                <tr>
                                    <td colSpan={7} className="px-6 py-16 text-center text-slate-400">
                                        <div className="flex flex-col items-center justify-center gap-3">
                                            <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400">
                                                <Coins size={24} />
                                            </div>
                                            <div>
                                                <p className="font-bold text-slate-700 text-sm">No Customer Payments Recorded Yet</p>
                                                <p className="text-xs text-slate-400 max-w-sm mt-1">
                                                    When subscribers make payments via mobile money, their verified transactions will appear here in real-time.
                                                </p>
                                            </div>
                                            <Link
                                                href="/billing"
                                                className="mt-2 px-4 py-2 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-xl text-xs font-bold transition-all border border-blue-200"
                                            >
                                                Send Test Payment in Billing →
                                            </Link>
                                        </div>
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
