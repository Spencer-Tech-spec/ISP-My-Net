"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
    Building,
    Check,
    CheckCircle2,
    Copy,
    CreditCard,
    ExternalLink,
    Globe,
    KeyRound,
    Loader2,
    Palette,
    Percent,
    Router,
    Save,
    Shield,
    User,
    Wifi,
} from "lucide-react";
import { createClient } from "@/lib/supabase";
import { getClientTenantContext } from "@/utils/tenant";
import SmsAlertsPanel from "@/components/SmsAlertsPanel";
import SettingsSidebar from "@/components/SettingsSidebar";

const TAB_TITLES: Record<string, string> = {
    general: "Company & Domain",
    hardware: "PPPoE & Routers",
    hotspot: "Hotspot",
    payments: "Payments",
    billing: "Fees & Plan (3%)",
    communications: "Communications",
    notifications: "Operator alerts",
    profile: "Profile",
    security: "Password & 2FA",
    org: "Organization",
};

function SettingsContent() {
    const searchParams = useSearchParams();
    const initialTab = searchParams.get("tab") || "general";
    const [activeTab, setActiveTab] = useState(initialTab);

    useEffect(() => {
        const param = searchParams.get("tab");
        if (param) setActiveTab(param);
    }, [searchParams]);

    const handleSelectTab = (tabId: string) => {
        setActiveTab(tabId);
        if (typeof window !== "undefined") {
            const url = new URL(window.location.href);
            url.searchParams.set("tab", tabId);
            window.history.replaceState(null, "", url.toString());
        }
    };

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const [registeringChannel, setRegisteringChannel] = useState(false);
    const [channelStatusMsg, setChannelStatusMsg] = useState<{ type: "success" | "info" | "error"; text: string } | null>(null);

    const [tenantId, setTenantId] = useState<string | null>(null);
    const [isSuperAdminUser, setIsSuperAdminUser] = useState(false);
    const [routersList, setRoutersList] = useState<any[]>([]);
    const [packagesList, setPackagesList] = useState<any[]>([]);
    const [billingSummary, setBillingSummary] = useState<{
        gross: number;
        feeDue: number;
        status: string;
        month: string;
    }>({ gross: 0, feeDue: 0, status: "active", month: "" });

    const [profileData, setProfileData] = useState({
        full_name: "",
        email: "",
        phone: "",
        role: "ISP Owner",
    });

    const [securityForm, setSecurityForm] = useState({
        newPassword: "",
        confirmPassword: "",
        updatingPassword: false,
        mfaCount: 0,
    });

    const [settings, setSettings] = useState({
        company_name: "My Net ISP",
        support_email: "support@ispmynet.site",
        support_phone: "+254 712 345 678",
        currency: "KES (Kenyan Shilling)",
        // M-Pesa Credentials
        mpesa_consumer_key: "",
        mpesa_consumer_secret: "",
        mpesa_shortcode: "",
        mpesa_passkey: "",
        mpesa_callback_url: "",
        mpesa_initiator_name: "",
        mpesa_initiator_password: "",
        bank_account_number: "",
        // Direct Payout / Settlement Details
        settlement_type: "paybill",
        settlement_shortcode: "",
        settlement_account: "",
        settlement_name: "",
        // PayHero Integration
        payhero_channel_id: "",
        payhero_api_key: "",
        payhero_api_secret: "",
        preferred_gateway: "payhero",
        // MikroTik Credentials
        mikrotik_ip: "",
        mikrotik_username: "",
        mikrotik_password: "",
        // OLT Credentials
        olt_ip: "",
        olt_username: "",
        olt_password: "",
    });

    const supabase = createClient();

    const copyText = (val: string, key: string) => {
        if (typeof navigator !== "undefined") {
            navigator.clipboard?.writeText(val);
            setCopiedKey(key);
            setTimeout(() => setCopiedKey(null), 2000);
        }
    };

    useEffect(() => {
        if (toast) {
            const timer = setTimeout(() => setToast(null), 5000);
            return () => clearTimeout(timer);
        }
    }, [toast]);

    useEffect(() => {
        const fetchSettings = async () => {
            setLoading(true);
            try {
                const { isSuperAdmin, ispId, user } = await getClientTenantContext(supabase);
                setIsSuperAdminUser(isSuperAdmin);

                if (user) {
                    setProfileData({
                        full_name: user.user_metadata?.full_name || user.user_metadata?.name || "",
                        email: user.email || "",
                        phone: user.user_metadata?.phone || user.phone || "",
                        role: isSuperAdmin ? "Super Administrator" : "ISP Owner",
                    });
                    const mfaRes = await supabase.auth.mfa.listFactors().catch(() => null);
                    if (mfaRes?.data?.totp) {
                        setSecurityForm((prev) => ({ ...prev, mfaCount: mfaRes.data.totp.length }));
                    }
                }

                const { data: sData } = isSuperAdmin
                    ? await supabase.from("settings").select("*").maybeSingle()
                    : { data: null };

                const storedIspId = typeof window !== "undefined" ? localStorage.getItem("impersonate_isp_id") : null;
                let targetIspId = storedIspId || ispId;
                let tData: any = null;

                if (targetIspId) {
                    const { data } = await supabase.from("isp_tenants").select("*").eq("id", targetIspId).maybeSingle();
                    tData = data;
                }
                if (!tData && user) {
                    const { data } = await supabase.from("isp_tenants").select("*").eq("owner_id", user.id).limit(1).maybeSingle();
                    tData = data;
                }
                if (!tData && user?.email) {
                    const { data } = await supabase.from("isp_tenants").select("*").ilike("owner_email", user.email).limit(1).maybeSingle();
                    tData = data;
                }

                if (tData?.id) {
                    targetIspId = tData.id;
                }
                setTenantId(targetIspId || null);

                setSettings((prev) => ({
                    ...prev,
                    ...(sData || {}),
                    ...(tData
                        ? {
                              company_name: tData.company_name || prev.company_name,
                              support_email: tData.support_email || tData.owner_email || prev.support_email,
                              support_phone: tData.support_phone || tData.phone || prev.support_phone,
                              mpesa_shortcode: tData.mpesa_shortcode || prev.mpesa_shortcode,
                              mpesa_consumer_key: tData.mpesa_consumer_key || prev.mpesa_consumer_key,
                              mpesa_consumer_secret: tData.mpesa_consumer_secret || prev.mpesa_consumer_secret,
                              mpesa_passkey: tData.mpesa_passkey || prev.mpesa_passkey,
                              mpesa_callback_url: tData.mpesa_callback_url || prev.mpesa_callback_url,
                              payhero_channel_id: tData.payhero_channel_id || prev.payhero_channel_id,
                              payhero_api_key: tData.payhero_api_key || prev.payhero_api_key,
                              payhero_api_secret: tData.payhero_api_secret || prev.payhero_api_secret,
                              preferred_gateway: tData.preferred_gateway || prev.preferred_gateway,
                              settlement_type: tData.settlement_type || prev.settlement_type,
                              settlement_shortcode: tData.settlement_shortcode || prev.settlement_shortcode,
                              settlement_account: tData.settlement_account || prev.settlement_account,
                              settlement_name: tData.settlement_name || tData.company_name || prev.settlement_name,
                          }
                        : {}),
                }));

                // Fetch Routers, Hotspot Packages, and Billing Snapshot for functional tabs
                let rq = supabase.from("mikrotik_routers").select("id,name,host,port,status,hotspot_name,isp_id");
                if (targetIspId && !isSuperAdmin) rq = rq.eq("isp_id", targetIspId);
                const { data: rRows } = await rq.order("id", { ascending: true });
                setRoutersList(rRows || []);

                let pq = supabase.from("hotspot_packages").select("id,name,price,duration_label,is_active,isp_id");
                if (targetIspId && !isSuperAdmin) pq = pq.eq("isp_id", targetIspId);
                const { data: pRows } = await pq.order("price", { ascending: true });
                setPackagesList(pRows || []);

                // Live revenue snapshot
                const now = new Date();
                const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
                let tq = supabase
                    .from("mpesa_transactions")
                    .select("amount, status")
                    .ilike("status", "completed")
                    .gte("created_at", monthStart);
                if (targetIspId && !isSuperAdmin) tq = tq.eq("isp_id", targetIspId);
                const { data: txRows } = await tq;
                const gross = (txRows || []).reduce((acc: number, row: any) => acc + (Number(row.amount) || 0), 0);
                setBillingSummary({
                    gross,
                    feeDue: Math.round(gross * 0.03),
                    status: tData?.subscription_status || "active",
                    month: now.toLocaleString("default", { month: "long", year: "numeric" }),
                });
            } catch (e) {
                console.error("Error loading settings:", e);
            } finally {
                setLoading(false);
            }
        };
        fetchSettings();
    }, [supabase]);

    const handleSave = async () => {
        setSaving(true);
        setToast(null);
        try {
            if (activeTab === "profile") {
                const { error } = await supabase.auth.updateUser({
                    data: {
                        full_name: profileData.full_name.trim(),
                        phone: profileData.phone.trim(),
                    },
                });
                if (error) throw error;
                setToast({ type: "success", text: "Your administrator profile was updated!" });
                return;
            }

            const { isSuperAdmin, ispId: resolvedIspId, user } = await getClientTenantContext(supabase);
            const storedIspId = typeof window !== "undefined" ? localStorage.getItem("impersonate_isp_id") : null;
            const targetIspId = tenantId || storedIspId || resolvedIspId;

            if (isSuperAdmin) {
                await supabase.from("settings").upsert({ id: 1, ...settings });
            }

            const tenantPayload: Record<string, any> = {
                company_name: settings.company_name,
                phone: settings.support_phone,
                mpesa_shortcode: settings.mpesa_shortcode,
                mpesa_consumer_key: settings.mpesa_consumer_key,
                mpesa_consumer_secret: settings.mpesa_consumer_secret,
                mpesa_passkey: settings.mpesa_passkey,
                mpesa_callback_url: settings.mpesa_callback_url,
                payhero_channel_id: settings.payhero_channel_id,
                payhero_api_key: settings.payhero_api_key,
                payhero_api_secret: settings.payhero_api_secret,
                preferred_gateway: settings.preferred_gateway,
                settlement_type: settings.settlement_type,
                settlement_shortcode: settings.settlement_shortcode,
                settlement_account: settings.settlement_account,
                settlement_name: settings.settlement_name,
            };

            const extendedPayload: Record<string, any> = {
                ...tenantPayload,
                support_phone: settings.support_phone,
                support_email: settings.support_email,
            };

            const matchColumn = targetIspId ? "id" : user ? "owner_id" : null;
            const matchValue = targetIspId || user?.id;

            if (matchColumn && matchValue) {
                let { error } = await supabase.from("isp_tenants").update(extendedPayload).eq(matchColumn, matchValue);
                if (error && (error.code === "PGRST204" || error.message?.includes("column"))) {
                    const fallbackPayload = {
                        company_name: settings.company_name,
                        phone: settings.support_phone,
                        mpesa_shortcode: settings.mpesa_shortcode,
                        mpesa_consumer_key: settings.mpesa_consumer_key,
                        mpesa_consumer_secret: settings.mpesa_consumer_secret,
                        mpesa_passkey: settings.mpesa_passkey,
                        payhero_channel_id: settings.payhero_channel_id,
                        payhero_api_key: settings.payhero_api_key,
                        payhero_api_secret: settings.payhero_api_secret,
                        preferred_gateway: settings.preferred_gateway,
                    };
                    const fb = await supabase.from("isp_tenants").update(fallbackPayload).eq(matchColumn, matchValue);
                    error = fb.error;
                }
                if (error) throw error;
            }

            setToast({ type: "success", text: "Settings saved successfully!" });
        } catch (error: any) {
            setToast({ type: "error", text: error?.message || "Failed to save settings." });
        } finally {
            setSaving(false);
        }
    };

    const handleChangePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (securityForm.newPassword.length < 8) {
            setToast({ type: "error", text: "New password must be at least 8 characters." });
            return;
        }
        if (securityForm.newPassword !== securityForm.confirmPassword) {
            setToast({ type: "error", text: "Passwords do not match." });
            return;
        }
        setSecurityForm((p) => ({ ...p, updatingPassword: true }));
        setToast(null);
        try {
            const { error } = await supabase.auth.updateUser({ password: securityForm.newPassword });
            if (error) throw error;
            setSecurityForm((p) => ({ ...p, newPassword: "", confirmPassword: "", updatingPassword: false }));
            setToast({ type: "success", text: "Admin password updated successfully!" });
        } catch (err: any) {
            setSecurityForm((p) => ({ ...p, updatingPassword: false }));
            setToast({ type: "error", text: err.message || "Could not update password." });
        }
    };

    const handleRegisterChannel = async () => {
        if (!settings.settlement_shortcode?.trim()) {
            setChannelStatusMsg({ type: "error", text: "Please enter your Paybill, Till, or Bank Shortcode." });
            return;
        }
        if (settings.settlement_type !== "till" && !settings.settlement_account?.trim()) {
            setChannelStatusMsg({ type: "error", text: "Please enter your Account Number." });
            return;
        }
        const desc = (settings.settlement_name || settings.company_name || "").trim();
        if (!desc) {
            setChannelStatusMsg({ type: "error", text: "Please enter your Business / Account Name." });
            return;
        }

        setRegisteringChannel(true);
        setChannelStatusMsg(null);
        try {
            const { ispId: resolvedIspId } = await getClientTenantContext(supabase);
            const storedIspId = typeof window !== "undefined" ? localStorage.getItem("impersonate_isp_id") : null;
            const targetIspId = tenantId || storedIspId || resolvedIspId;

            const { data: sessionData } = await supabase.auth.getSession();
            const token = sessionData?.session?.access_token;

            const apiBase =
                typeof window !== "undefined" &&
                window.location.hostname !== "localhost" &&
                window.location.hostname !== "127.0.0.1"
                    ? "/backend-api"
                    : process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

            const res = await fetch(`${apiBase}/payhero/register-channel`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                    isp_id: targetIspId || undefined,
                    channel_type: settings.settlement_type || "paybill",
                    short_code: settings.settlement_shortcode.trim(),
                    account_number: settings.settlement_account?.trim() || "",
                    description: desc,
                }),
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.detail || data.message || "Failed to register payout channel");
            }

            if (data.channel_id) {
                setSettings((prev) => ({
                    ...prev,
                    payhero_channel_id: String(data.channel_id),
                    preferred_gateway: "payhero",
                }));
                setChannelStatusMsg({ type: "success", text: data.message });
            } else {
                setChannelStatusMsg({ type: "info", text: data.message });
            }
        } catch (err: any) {
            setChannelStatusMsg({ type: "error", text: err.message || "Could not activate payout channel." });
        } finally {
            setRegisteringChannel(false);
        }
    };

    const portalOrigin = typeof window !== "undefined" ? window.location.origin : "https://www.ispmynet.site";
    const directPortalUrl = tenantId ? `${portalOrigin}/hotspot?isp_id=${tenantId}` : `${portalOrigin}/hotspot`;
    const showGlobalSave = ["general", "hardware", "payments", "profile", "org"].includes(activeTab);

    if (loading) {
        return (
            <div className="flex h-[60vh] items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-purple-600" />
            </div>
        );
    }

    return (
        <div className="space-y-6 animate-in fade-in duration-500 font-sans pb-12">
            <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="font-medium">Settings</span>
                <span>/</span>
                <span className="font-bold text-slate-800">{TAB_TITLES[activeTab] || activeTab}</span>
            </div>

            {toast && (
                <div
                    className={`p-4 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
                        toast.type === "success"
                            ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                            : toast.type === "error"
                            ? "bg-rose-50 border-rose-200 text-rose-700"
                            : "bg-blue-50 border-blue-200 text-blue-700"
                    }`}
                >
                    <Check size={16} />
                    <span>{toast.text}</span>
                </div>
            )}

            <div className="flex flex-col lg:flex-row gap-6">
                <SettingsSidebar activeKey={activeTab} onSelectTab={handleSelectTab} />

                <div className="flex-1 bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
                    <div className="p-6 sm:p-8 space-y-8">
                        {activeTab === "general" && (
                            <div className="space-y-8 animate-in slide-in-from-right-2 duration-300">
                                <div>
                                    <h3 className="text-lg font-black text-slate-800 border-b border-slate-100 pb-4">
                                        Company &amp; Domain Info
                                    </h3>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-5">
                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Company Name</label>
                                            <input
                                                type="text"
                                                value={settings.company_name}
                                                onChange={(e) => setSettings({ ...settings, company_name: e.target.value })}
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Support Email</label>
                                            <input
                                                type="email"
                                                value={settings.support_email}
                                                onChange={(e) => setSettings({ ...settings, support_email: e.target.value })}
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Support Phone</label>
                                            <input
                                                type="text"
                                                value={settings.support_phone}
                                                onChange={(e) => setSettings({ ...settings, support_phone: e.target.value })}
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Currency</label>
                                            <select
                                                value={settings.currency}
                                                onChange={(e) => setSettings({ ...settings, currency: e.target.value })}
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                            >
                                                <option>KES (Kenyan Shilling)</option>
                                                <option>USD (US Dollar)</option>
                                            </select>
                                        </div>
                                    </div>
                                </div>

                                <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <div>
                                            <h4 className="text-sm font-black text-slate-800">Active Platform &amp; Portal Domain</h4>
                                            <p className="text-xs text-slate-500">Share this captive portal URL or customize its appearance under Branding (free).</p>
                                        </div>
                                        <Link
                                            href="/admin/branding"
                                            className="px-3 py-1.5 rounded-xl bg-purple-600 text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
                                        >
                                            <Palette size={13} /> Customize Portal
                                        </Link>
                                    </div>
                                    <div className="flex flex-col sm:flex-row gap-2">
                                        <input
                                            type="text"
                                            readOnly
                                            value={directPortalUrl}
                                            className="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 font-mono text-xs text-slate-700"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => copyText(directPortalUrl, "portal")}
                                            className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
                                        >
                                            {copiedKey === "portal" ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                                            {copiedKey === "portal" ? "Copied" : "Copy URL"}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === "hotspot" && (
                            <div className="space-y-6 animate-in slide-in-from-right-2 duration-300">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                                    <div>
                                        <h3 className="text-lg font-black text-slate-800 flex items-center gap-2">
                                            <Wifi size={20} className="text-purple-600" /> Hotspot, Captive Portal &amp; Vouchers
                                        </h3>
                                        <p className="text-xs text-slate-500 mt-0.5">
                                            Hotspot captive portal design and packages are 100% free and active immediately upon saving.
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Link
                                            href="/admin/branding"
                                            className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1.5"
                                        >
                                            <Palette size={14} /> Design Portal (Free)
                                        </Link>
                                        <Link
                                            href="/admin/network?tab=packages"
                                            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5"
                                        >
                                            <ExternalLink size={14} /> Manage Packages
                                        </Link>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
                                        <p className="text-[11px] font-black uppercase text-slate-400">Active Packages</p>
                                        <p className="text-2xl font-black text-slate-900 mt-1">
                                            {packagesList.filter((p) => p.is_active !== false).length}
                                        </p>
                                    </div>
                                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
                                        <p className="text-[11px] font-black uppercase text-slate-400">Connected Routers</p>
                                        <p className="text-2xl font-black text-slate-900 mt-1">{routersList.length}</p>
                                    </div>
                                    <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
                                        <p className="text-[11px] font-black uppercase text-emerald-700">Portal Builder Cost</p>
                                        <p className="text-2xl font-black text-emerald-800 mt-1">KES 0 (Free)</p>
                                    </div>
                                </div>

                                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                                    <p className="text-xs font-black text-slate-700">Direct Captive Portal Link</p>
                                    <div className="flex flex-col sm:flex-row gap-2">
                                        <input
                                            type="text"
                                            readOnly
                                            value={directPortalUrl}
                                            className="flex-1 px-3 py-2 rounded-xl bg-white border border-slate-200 font-mono text-xs text-slate-700"
                                        />
                                        <Link
                                            href={directPortalUrl}
                                            target="_blank"
                                            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                                        >
                                            <ExternalLink size={14} /> Open Portal
                                        </Link>
                                    </div>
                                </div>

                                <div className="flex flex-wrap gap-3">
                                    <Link
                                        href="/admin/network"
                                        className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
                                    >
                                        View Router Portal URLs &amp; Scripts &rarr;
                                    </Link>
                                    <Link
                                        href="/admin/network?tab=vouchers"
                                        className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
                                    >
                                        Vouchers &amp; Rescue Codes &rarr;
                                    </Link>
                                </div>
                            </div>
                        )}

                        {activeTab === "billing" && (
                            <div className="space-y-6 animate-in slide-in-from-right-2 duration-300">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                                    <div>
                                        <h3 className="text-lg font-black text-slate-800 flex items-center gap-2">
                                            <Percent size={20} className="text-purple-600" /> Fees &amp; Plan (3% Revenue Share)
                                        </h3>
                                        <p className="text-xs text-slate-500 mt-0.5">
                                            Zero monthly fee and zero captive portal fees. You only pay 3% of verified collections.
                                        </p>
                                    </div>
                                    <Link
                                        href="/billing"
                                        className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black flex items-center gap-1.5 self-start"
                                    >
                                        <CreditCard size={14} /> Open Billing &amp; Pay Invoice
                                    </Link>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
                                        <p className="text-[11px] font-black uppercase text-slate-400">
                                            Collections ({billingSummary.month || "Current"})
                                        </p>
                                        <p className="text-2xl font-black text-slate-900 mt-1">
                                            KES {billingSummary.gross.toLocaleString()}
                                        </p>
                                    </div>
                                    <div className="p-4 rounded-2xl bg-purple-50 border border-purple-200">
                                        <p className="text-[11px] font-black uppercase text-purple-700">Platform Fee (3%)</p>
                                        <p className="text-2xl font-black text-purple-900 mt-1">
                                            KES {billingSummary.feeDue.toLocaleString()}
                                        </p>
                                    </div>
                                    <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
                                        <p className="text-[11px] font-black uppercase text-emerald-700">Account Status</p>
                                        <p className="text-xl font-black text-emerald-900 mt-1 capitalize">
                                            {billingSummary.status}
                                        </p>
                                    </div>
                                </div>

                                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <span>View itemized monthly invoices or settle platform revenue commission via M-Pesa STK Push.</span>
                                    <Link href="/billing" className="font-black text-purple-700 hover:underline shrink-0">
                                        Go to Full Billing Portal &rarr;
                                    </Link>
                                </div>
                            </div>
                        )}

                        {activeTab === "payments" && (
                            <div className="space-y-8 animate-in slide-in-from-right-2 duration-300">
                                {/* Option 1: PayHero Kenya Direct Settlement */}
                                <div className="p-6 bg-gradient-to-br from-emerald-50/70 to-teal-50/40 rounded-2xl border border-emerald-200/80 space-y-6">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-emerald-100 pb-4">
                                        <div>
                                            <div className="flex items-center gap-2">
                                                <h3 className="text-lg font-black text-slate-800">Pay Hero Kenya Integration</h3>
                                                <span
                                                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                                                        settings.payhero_channel_id ? "bg-emerald-600 text-white" : "bg-amber-500 text-white"
                                                    }`}
                                                >
                                                    {settings.payhero_channel_id
                                                        ? `Active Channel: ${settings.payhero_channel_id}`
                                                        : "Channel Not Set"}
                                                </span>
                                            </div>
                                            <p className="text-xs text-slate-500 mt-0.5">
                                                Enter your M-Pesa Paybill, Till Number, or Bank details below so customer payments settle directly into your account.
                                            </p>
                                        </div>
                                        <a
                                            href="https://app.payhero.co.ke/keys"
                                            target="_blank"
                                            rel="noreferrer"
                                            className="text-xs font-bold text-emerald-700 hover:text-emerald-800 underline flex items-center gap-1"
                                        >
                                            PayHero Dashboard &rarr;
                                        </a>
                                    </div>

                                    {/* Direct Payout / Settlement Account Setup */}
                                    <div className="p-4 bg-white/90 rounded-xl border border-emerald-200 space-y-4">
                                        <div>
                                            <h4 className="text-sm font-black text-slate-800">
                                                Receive Funds Directly (Your Payout Account)
                                            </h4>
                                            <p className="text-[11px] text-slate-500">
                                                Fill in where you want subscriber M-Pesa payments deposited, then click Activate.
                                            </p>
                                        </div>

                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-black text-slate-600 uppercase tracking-widest">Channel Type</label>
                                                <select
                                                    value={settings.settlement_type || "paybill"}
                                                    onChange={(e) => setSettings({ ...settings, settlement_type: e.target.value })}
                                                    className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-emerald-200 focus:ring-2 focus:ring-emerald-500/20 outline-none font-bold text-slate-800"
                                                >
                                                    <option value="paybill">M-Pesa Paybill (or Bank Paybill)</option>
                                                    <option value="till">M-Pesa Buy Goods (Till Number)</option>
                                                    <option value="bank">Bank Account</option>
                                                </select>
                                            </div>

                                            <div className="space-y-1.5">
                                                <label className="text-xs font-black text-slate-600 uppercase tracking-widest">
                                                    {settings.settlement_type === "till"
                                                        ? "Till Number"
                                                        : settings.settlement_type === "bank"
                                                        ? "Bank Paybill / Shortcode"
                                                        : "Paybill Number"}
                                                </label>
                                                <input
                                                    type="text"
                                                    value={settings.settlement_shortcode || ""}
                                                    onChange={(e) => setSettings({ ...settings, settlement_shortcode: e.target.value })}
                                                    placeholder={settings.settlement_type === "till" ? "e.g. 123456" : "e.g. 247247"}
                                                    className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-emerald-200 focus:ring-2 focus:ring-emerald-500/20 outline-none font-bold text-slate-800"
                                                />
                                            </div>

                                            {settings.settlement_type !== "till" && (
                                                <div className="space-y-1.5">
                                                    <label className="text-xs font-black text-slate-600 uppercase tracking-widest">Account Number</label>
                                                    <input
                                                        type="text"
                                                        value={settings.settlement_account || ""}
                                                        onChange={(e) => setSettings({ ...settings, settlement_account: e.target.value })}
                                                        placeholder="e.g. 563565"
                                                        className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-emerald-200 focus:ring-2 focus:ring-emerald-500/20 outline-none font-bold text-slate-800"
                                                    />
                                                </div>
                                            )}

                                            <div className="space-y-1.5">
                                                <label className="text-xs font-black text-slate-600 uppercase tracking-widest">
                                                    Account / Business Name
                                                </label>
                                                <input
                                                    type="text"
                                                    value={settings.settlement_name || ""}
                                                    onChange={(e) => setSettings({ ...settings, settlement_name: e.target.value })}
                                                    placeholder="e.g. INFINITY NETWORKS"
                                                    className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-emerald-200 focus:ring-2 focus:ring-emerald-500/20 outline-none font-bold text-slate-800"
                                                />
                                            </div>
                                        </div>

                                        {channelStatusMsg && (
                                            <div
                                                className={`p-3 rounded-xl text-xs font-semibold ${
                                                    channelStatusMsg.type === "success"
                                                        ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                                        : channelStatusMsg.type === "error"
                                                        ? "bg-red-50 text-red-700 border border-red-200"
                                                        : "bg-amber-50 text-amber-800 border border-amber-200"
                                                }`}
                                            >
                                                {channelStatusMsg.text}
                                            </div>
                                        )}

                                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                            <p className="text-[11px] text-slate-500">
                                                Automatically registers your payout channel and links your Channel ID.
                                            </p>
                                            <button
                                                type="button"
                                                onClick={handleRegisterChannel}
                                                disabled={registeringChannel}
                                                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black tracking-wide transition flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                                            >
                                                {registeringChannel ? <Loader2 size={14} className="animate-spin" /> : null}
                                                {registeringChannel ? "Activating..." : "Save & Activate Direct Payouts"}
                                            </button>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-600 uppercase tracking-widest">PayHero Channel ID</label>
                                            <input
                                                type="text"
                                                value={settings.payhero_channel_id || ""}
                                                onChange={(e) => setSettings({ ...settings, payhero_channel_id: e.target.value })}
                                                placeholder="Auto-filled when activated (or enter existing ID)"
                                                className="w-full px-4 py-3 rounded-xl bg-white border border-emerald-200 focus:ring-2 focus:ring-emerald-500/20 outline-none font-bold text-slate-800"
                                            />
                                        </div>

                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-600 uppercase tracking-widest">Preferred Payment Gateway</label>
                                            <select
                                                value={settings.preferred_gateway || "payhero"}
                                                onChange={(e) => setSettings({ ...settings, preferred_gateway: e.target.value })}
                                                className="w-full px-4 py-3 rounded-xl bg-white border border-emerald-200 focus:ring-2 focus:ring-emerald-500/20 outline-none font-bold text-slate-800"
                                            >
                                                <option value="payhero">PayHero Kenya (M-Pesa Paybill / Till)</option>
                                                <option value="mpesa">Safaricom Daraja API</option>
                                                <option value="both">Dual-Rail (Both Gateways)</option>
                                            </select>
                                        </div>

                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-600 uppercase tracking-widest">PayHero API Key</label>
                                            <input
                                                type="text"
                                                value={settings.payhero_api_key || ""}
                                                onChange={(e) => setSettings({ ...settings, payhero_api_key: e.target.value })}
                                                placeholder="Paste your API Key from PayHero"
                                                className="w-full px-4 py-3 rounded-xl bg-white border border-emerald-200 focus:ring-2 focus:ring-emerald-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>

                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-600 uppercase tracking-widest">
                                                PayHero API Secret / Basic Auth
                                            </label>
                                            <input
                                                type="password"
                                                value={settings.payhero_api_secret || ""}
                                                onChange={(e) => setSettings({ ...settings, payhero_api_secret: e.target.value })}
                                                placeholder="••••••••••••"
                                                className="w-full px-4 py-3 rounded-xl bg-white border border-emerald-200 focus:ring-2 focus:ring-emerald-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Option 2: Safaricom Daraja Direct API */}
                                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                                    <div>
                                        <h3 className="text-lg font-black text-slate-800">Safaricom Daraja Direct API</h3>
                                        <p className="text-xs text-slate-500">
                                            For direct developer portal credentials from developer.safaricom.co.ke
                                        </p>
                                    </div>
                                    <div className="px-3 py-1 bg-purple-50 text-purple-700 rounded-full text-[10px] font-black uppercase tracking-widest">
                                        Daraja API
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="space-y-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Consumer Key</label>
                                        <input
                                            type="text"
                                            value={settings.mpesa_consumer_key || ""}
                                            onChange={(e) => setSettings({ ...settings, mpesa_consumer_key: e.target.value })}
                                            placeholder="Enter Consumer Key"
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Consumer Secret</label>
                                        <input
                                            type="password"
                                            value={settings.mpesa_consumer_secret || ""}
                                            onChange={(e) => setSettings({ ...settings, mpesa_consumer_secret: e.target.value })}
                                            placeholder="••••••••••••"
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">ShortCode</label>
                                        <input
                                            type="text"
                                            value={settings.mpesa_shortcode || ""}
                                            onChange={(e) => setSettings({ ...settings, mpesa_shortcode: e.target.value })}
                                            placeholder="e.g. 174379"
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-2 md:col-span-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Passkey</label>
                                        <input
                                            type="text"
                                            value={settings.mpesa_passkey || ""}
                                            onChange={(e) => setSettings({ ...settings, mpesa_passkey: e.target.value })}
                                            placeholder="Enter M-Pesa Passkey"
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-2 md:col-span-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Callback URL</label>
                                        <input
                                            type="text"
                                            value={settings.mpesa_callback_url || ""}
                                            onChange={(e) => setSettings({ ...settings, mpesa_callback_url: e.target.value })}
                                            placeholder="https://www.ispmynet.site/api/mpesa/callback"
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                        />
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === "hardware" && (
                            <div className="space-y-8 animate-in slide-in-from-right-2 duration-300">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                                    <div>
                                        <h3 className="text-lg font-black text-slate-800">PPPoE, MikroTik Routers &amp; Fiber OLT</h3>
                                        <p className="text-xs text-slate-500">
                                            Manage your linked MikroTik nodes, fixed-line PPPoE subscribers, and core OLT defaults.
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        <Link
                                            href="/admin/network/create"
                                            className="px-3.5 py-2 rounded-xl bg-purple-600 text-white text-xs font-bold flex items-center gap-1.5"
                                        >
                                            <Router size={14} /> Link MikroTik
                                        </Link>
                                        <Link
                                            href="/admin/users"
                                            className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold flex items-center gap-1.5"
                                        >
                                            PPPoE Subscribers &rarr;
                                        </Link>
                                    </div>
                                </div>

                                {routersList.length > 0 && (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                        {routersList.map((r) => (
                                            <div key={r.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                                                <div>
                                                    <p className="text-sm font-black text-slate-800">{r.name}</p>
                                                    <p className="text-xs font-mono text-slate-500">
                                                        {r.host}:{r.port || 8728}
                                                    </p>
                                                </div>
                                                <span
                                                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                                        r.status === "online"
                                                            ? "bg-emerald-100 text-emerald-700"
                                                            : "bg-rose-100 text-rose-700"
                                                    }`}
                                                >
                                                    {r.status || "offline"}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* MikroTik Section */}
                                <div className="space-y-4">
                                    <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
                                        <div className="p-2 bg-purple-50 text-purple-600 rounded-lg">
                                            <Router size={18} />
                                        </div>
                                        <div>
                                            <h4 className="text-sm font-black text-slate-800">Core MikroTik RouterOS Defaults</h4>
                                            <p className="text-xs text-slate-500 font-medium">
                                                Default host and credentials for bandwidth control and PPPoE/Hotspot sync.
                                            </p>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Router IP / Host</label>
                                            <input
                                                type="text"
                                                value={settings.mikrotik_ip || ""}
                                                onChange={(e) => setSettings({ ...settings, mikrotik_ip: e.target.value })}
                                                placeholder="192.168.88.1"
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Username</label>
                                            <input
                                                type="text"
                                                value={settings.mikrotik_username || ""}
                                                onChange={(e) => setSettings({ ...settings, mikrotik_username: e.target.value })}
                                                placeholder="admin"
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Password</label>
                                            <input
                                                type="password"
                                                value={settings.mikrotik_password || ""}
                                                onChange={(e) => setSettings({ ...settings, mikrotik_password: e.target.value })}
                                                placeholder="••••••••"
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* OLT Section */}
                                <div className="space-y-4">
                                    <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
                                        <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg">
                                            <Globe size={18} />
                                        </div>
                                        <div>
                                            <h4 className="text-sm font-black text-slate-800">Fiber OLT (ZTE/Huawei)</h4>
                                            <p className="text-xs text-slate-500 font-medium">
                                                Fiber Optical Line Terminal for GPON/EPON management.
                                            </p>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">OLT IP Address</label>
                                            <input
                                                type="text"
                                                value={settings.olt_ip || ""}
                                                onChange={(e) => setSettings({ ...settings, olt_ip: e.target.value })}
                                                placeholder="10.0.0.1"
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Username</label>
                                            <input
                                                type="text"
                                                value={settings.olt_username || ""}
                                                onChange={(e) => setSettings({ ...settings, olt_username: e.target.value })}
                                                placeholder="root"
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Password</label>
                                            <input
                                                type="password"
                                                value={settings.olt_password || ""}
                                                onChange={(e) => setSettings({ ...settings, olt_password: e.target.value })}
                                                placeholder="••••••••"
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === "communications" && (
                            <SmsAlertsPanel section="communications" onSwitchTab={handleSelectTab} />
                        )}

                        {activeTab === "notifications" && (
                            <SmsAlertsPanel section="alerts" onSwitchTab={handleSelectTab} />
                        )}

                        {activeTab === "profile" && (
                            <div className="space-y-6 animate-in slide-in-from-right-2 duration-300">
                                <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                                    <div className="p-2 bg-purple-50 text-purple-600 rounded-xl">
                                        <User size={20} />
                                    </div>
                                    <div>
                                        <h3 className="text-lg font-black text-slate-800">Administrator Profile</h3>
                                        <p className="text-xs text-slate-500">Update your personal administrator name and phone contact.</p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="space-y-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Full Name</label>
                                        <input
                                            type="text"
                                            value={profileData.full_name}
                                            onChange={(e) => setProfileData({ ...profileData, full_name: e.target.value })}
                                            placeholder="Your full name"
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Phone Number</label>
                                        <input
                                            type="text"
                                            value={profileData.phone}
                                            onChange={(e) => setProfileData({ ...profileData, phone: e.target.value })}
                                            placeholder="+2547..."
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Sign-In Email</label>
                                        <input
                                            type="email"
                                            readOnly
                                            value={profileData.email}
                                            className="w-full px-4 py-3 rounded-xl bg-slate-100 border border-slate-200 font-semibold text-slate-500"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Role</label>
                                        <input
                                            type="text"
                                            readOnly
                                            value={profileData.role}
                                            className="w-full px-4 py-3 rounded-xl bg-slate-100 border border-slate-200 font-semibold text-slate-500"
                                        />
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === "security" && (
                            <div className="space-y-6 animate-in slide-in-from-right-2 duration-300">
                                <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                                    <div className="p-2 bg-purple-50 text-purple-600 rounded-xl">
                                        <KeyRound size={20} />
                                    </div>
                                    <div>
                                        <h3 className="text-lg font-black text-slate-800">Password &amp; 2FA Security</h3>
                                        <p className="text-xs text-slate-500">Change your administrator sign-in password and inspect MFA status.</p>
                                    </div>
                                </div>

                                <form onSubmit={handleChangePassword} className="space-y-4 p-5 rounded-2xl bg-slate-50 border border-slate-200">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">
                                                New Password
                                            </label>
                                            <input
                                                type="password"
                                                minLength={8}
                                                required
                                                value={securityForm.newPassword}
                                                onChange={(e) => setSecurityForm({ ...securityForm, newPassword: e.target.value })}
                                                placeholder="Minimum 8 characters"
                                                className="w-full px-4 py-3 rounded-xl bg-white border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">
                                                Confirm New Password
                                            </label>
                                            <input
                                                type="password"
                                                minLength={8}
                                                required
                                                value={securityForm.confirmPassword}
                                                onChange={(e) => setSecurityForm({ ...securityForm, confirmPassword: e.target.value })}
                                                placeholder="Repeat password"
                                                className="w-full px-4 py-3 rounded-xl bg-white border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={securityForm.updatingPassword}
                                        className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-black text-xs flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                                    >
                                        {securityForm.updatingPassword ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                                        {securityForm.updatingPassword ? "Updating..." : "Update Password"}
                                    </button>
                                </form>

                                <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 flex items-start gap-4">
                                    <Shield className="text-emerald-600 mt-0.5" size={20} />
                                    <div>
                                        <p className="font-bold text-emerald-900 text-sm">
                                            Role-Based Access &amp; 2FA ({securityForm.mfaCount} authenticator factors active)
                                        </p>
                                        <p className="text-xs text-emerald-800 mt-1">
                                            Tenant authentication is enforced on all admin endpoints and scoped strictly to your ISP workspace.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === "org" && (
                            <div className="space-y-6 animate-in slide-in-from-right-2 duration-300">
                                <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                                    <div className="p-2 bg-purple-50 text-purple-600 rounded-xl">
                                        <Building size={20} />
                                    </div>
                                    <div>
                                        <h3 className="text-lg font-black text-slate-800">Organization &amp; ISP Tenant</h3>
                                        <p className="text-xs text-slate-500">Manage organization identity, team roles, and domain configuration.</p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                                        <p className="text-[11px] font-black uppercase text-slate-400">Organization Name</p>
                                        <p className="text-base font-black text-slate-900">{settings.company_name}</p>
                                    </div>
                                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                                        <p className="text-[11px] font-black uppercase text-slate-400">ISP Tenant ID</p>
                                        <div className="flex items-center justify-between gap-2">
                                            <p className="text-xs font-mono font-bold text-slate-700 truncate">
                                                {tenantId || (isSuperAdminUser ? "Super Admin Scope" : "Not assigned")}
                                            </p>
                                            {tenantId && (
                                                <button
                                                    type="button"
                                                    onClick={() => copyText(tenantId, "tid")}
                                                    className="text-xs font-bold text-purple-600 hover:underline shrink-0 cursor-pointer"
                                                >
                                                    {copiedKey === "tid" ? "Copied" : "Copy"}
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                                        <p className="text-[11px] font-black uppercase text-slate-400">Primary Owner Email</p>
                                        <p className="text-sm font-bold text-slate-800">{settings.support_email || profileData.email}</p>
                                    </div>
                                    <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-1">
                                        <p className="text-[11px] font-black uppercase text-emerald-700">Plan &amp; Captive Portal</p>
                                        <p className="text-sm font-black text-emerald-900 flex items-center gap-1.5">
                                            <CheckCircle2 size={15} /> 3% Revenue Share • Free Captive Portal
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-wrap gap-3 pt-2">
                                    <Link
                                        href="/admin/employees"
                                        className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
                                    >
                                        Manage Staff &amp; Technicians &rarr;
                                    </Link>
                                    <Link
                                        href="/admin/branding"
                                        className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
                                    >
                                        Open Captive Portal Branding &rarr;
                                    </Link>
                                </div>
                            </div>
                        )}

                        {showGlobalSave && (
                            <div className="pt-8 border-t border-slate-100 flex justify-end">
                                <button
                                    type="button"
                                    onClick={handleSave}
                                    disabled={saving}
                                    className="flex items-center gap-2 px-8 py-4 bg-purple-600 text-white rounded-2xl font-black text-sm shadow-lg shadow-purple-500/20 hover:bg-purple-700 hover:-translate-y-0.5 transition-all disabled:opacity-50 cursor-pointer"
                                >
                                    {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save size={18} />}
                                    {saving
                                        ? "Saving Changes..."
                                        : activeTab === "profile"
                                        ? "Save Profile"
                                        : "Save All Changes"}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function SettingsPage() {
    return (
        <Suspense
            fallback={
                <div className="flex h-[60vh] items-center justify-center">
                    <Loader2 className="w-8 h-8 animate-spin text-purple-600" />
                </div>
            }
        >
            <SettingsContent />
        </Suspense>
    );
}
