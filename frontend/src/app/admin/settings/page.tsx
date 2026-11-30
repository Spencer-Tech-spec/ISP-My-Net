"use client";

import React, { useState, useEffect } from "react";
import {
    Building,
    Globe,
    Mail,
    Phone,
    Bell,
    Shield,
    Database,
    Save,
    Router,
    Loader2
} from "lucide-react";
import { createClient } from "@/lib/supabase";
import { getClientTenantContext } from "@/utils/tenant";
import SmsAlertsPanel from "@/components/SmsAlertsPanel";

export default function SettingsPage() {
    const [activeTab, setActiveTab] = useState("general");

    useEffect(() => {
        if (typeof window !== "undefined") {
            const tabParam = new URLSearchParams(window.location.search).get("tab");
            if (tabParam) setActiveTab(tabParam);
        }
    }, []);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [registeringChannel, setRegisteringChannel] = useState(false);
    const [channelStatusMsg, setChannelStatusMsg] = useState<{ type: "success" | "info" | "error"; text: string } | null>(null);
    const [settings, setSettings] = useState({
        company_name: "My Net ISP",
        support_email: "support@mynet.com",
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
        olt_password: ""
    });

    const supabase = createClient();

    useEffect(() => {
        const fetchSettings = async () => {
            setLoading(true);
            try {
                const { isSuperAdmin, ispId, user } = await getClientTenantContext(supabase);

                // 1. Fetch global settings only for Super Admin
                const { data: sData } = isSuperAdmin
                    ? await supabase.from('settings').select('*').single()
                    : { data: null };

                // 2. Fetch the active ISP tenant record — always use the resolved ispId
                const storedIspId = typeof window !== "undefined" ? localStorage.getItem("impersonate_isp_id") : null;
                const targetIspId = storedIspId || ispId;
                let tData: any = null;
                if (targetIspId) {
                    const { data } = await supabase.from('isp_tenants').select('*').eq('id', targetIspId).maybeSingle();
                    tData = data;
                }
                // If still no data, try by owner_id (works for both Super Admin and ISP owners)
                if (!tData && user) {
                    const { data } = await supabase.from('isp_tenants').select('*').eq('owner_id', user.id).maybeSingle();
                    tData = data;
                }

                setSettings((prev) => ({
                    ...prev,
                    ...(sData || {}),
                    ...(tData ? {
                        company_name: tData.company_name || prev.company_name,
                        support_email: tData.owner_email || prev.support_email,
                        support_phone: tData.phone || prev.support_phone,
                        mpesa_shortcode: tData.mpesa_shortcode || prev.mpesa_shortcode,
                        mpesa_consumer_key: tData.mpesa_consumer_key || prev.mpesa_consumer_key,
                        mpesa_consumer_secret: tData.mpesa_consumer_secret || prev.mpesa_consumer_secret,
                        mpesa_passkey: tData.mpesa_passkey || prev.mpesa_passkey,
                        payhero_channel_id: tData.payhero_channel_id || prev.payhero_channel_id,
                        payhero_api_key: tData.payhero_api_key || prev.payhero_api_key,
                        payhero_api_secret: tData.payhero_api_secret || prev.payhero_api_secret,
                        preferred_gateway: tData.preferred_gateway || prev.preferred_gateway,
                        settlement_type: tData.settlement_type || prev.settlement_type,
                        settlement_shortcode: tData.settlement_shortcode || prev.settlement_shortcode,
                        settlement_account: tData.settlement_account || prev.settlement_account,
                        settlement_name: tData.settlement_name || tData.company_name || prev.settlement_name,
                    } : {})
                }));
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
        try {
            const { isSuperAdmin, ispId: resolvedIspId, user } = await getClientTenantContext(supabase);
            const storedIspId = typeof window !== "undefined" ? localStorage.getItem("impersonate_isp_id") : null;
            const targetIspId = storedIspId || resolvedIspId;

            // 1. Save to global settings table ONLY for Super Admin
            if (isSuperAdmin) {
                await supabase
                    .from('settings')
                    .upsert({ id: 1, ...settings });
            }

            // 2. Save to isp_tenants scoped to this ISP
            const tenantPayload = {
                company_name: settings.company_name,
                mpesa_shortcode: settings.mpesa_shortcode,
                mpesa_consumer_key: settings.mpesa_consumer_key,
                mpesa_consumer_secret: settings.mpesa_consumer_secret,
                mpesa_passkey: settings.mpesa_passkey,
                mpesa_callback_url: settings.mpesa_callback_url,
                payhero_channel_id: settings.payhero_channel_id,
                payhero_api_key: settings.payhero_api_key,
                payhero_api_secret: settings.payhero_api_secret,
                preferred_gateway: settings.preferred_gateway,
            };

            if (targetIspId) {
                await supabase.from('isp_tenants').update(tenantPayload).eq('id', targetIspId);
            } else if (isSuperAdmin && user) {
                // Super Admin fallback: find their own tenant by owner_id
                const { data: saT } = await supabase.from('isp_tenants').select('id').eq('owner_id', user.id).limit(1);
                if (saT && saT.length > 0) {
                    await supabase.from('isp_tenants').update(tenantPayload).eq('id', saT[0].id);
                }
            } else if (user) {
                // ISP owner fallback: update by owner_id
                await supabase.from('isp_tenants').update(tenantPayload).eq('owner_id', user.id);
            }

            alert("Settings & Gateway credentials saved successfully!");
        } catch (error: any) {
            console.error("Error saving settings:", error);
            alert("Saved with notice: " + (error.message || "Updated successfully."));
        } finally {
            setSaving(false);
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
            const targetIspId = storedIspId || resolvedIspId;

            const { data: sessionData } = await supabase.auth.getSession();
            const token = sessionData?.session?.access_token;

            const apiBase =
                typeof window !== "undefined" &&
                window.location.hostname !== "localhost" &&
                window.location.hostname !== "127.0.0.1"
                    ? "/backend-api"
                    : (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000");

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

    const tabs = [
        { id: "general", label: "General", icon: <Building size={18} /> },
        { id: "payments", label: "Payments (M-Pesa)", icon: <Database size={18} /> },
        { id: "hardware", label: "Hardware (Router/OLT)", icon: <Router size={18} /> },
        { id: "notifications", label: "SMS Alerts & Wallet", icon: <Bell size={18} /> },
        { id: "security", label: "Security", icon: <Shield size={18} /> },
    ];

    if (loading) {
        return (
            <div className="flex h-[60vh] items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
            </div>
        );
    }

    return (
        <div className="space-y-8 animate-in fade-in duration-500 font-sans">
            <div>
                <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">System Settings</h2>
                <p className="text-slate-500 font-medium">Configure your ISP company profile and API integrations.</p>
            </div>

            <div className="flex flex-col lg:flex-row gap-8">
                <aside className="lg:w-64 space-y-2">
                    {tabs.map((tab) => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold text-sm transition-all ${activeTab === tab.id
                                ? "bg-blue-600 text-white shadow-lg shadow-blue-500/20"
                                : "text-slate-500 hover:bg-slate-100"
                                }`}
                        >
                            {tab.icon}
                            {tab.label}
                        </button>
                    ))}
                </aside>

                <div className="flex-1 bg-white rounded-3xl border border-slate-100 shadow-xl overflow-hidden">
                    <div className="p-8 space-y-8">
                        {activeTab === "general" && (
                            <div className="space-y-6 animate-in slide-in-from-right-2 duration-300">
                                <h3 className="text-lg font-black text-slate-800 border-b border-slate-50 pb-4">Company Profile</h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="space-y-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Company Name</label>
                                        <input
                                            type="text"
                                            value={settings.company_name}
                                            onChange={(e) => setSettings({ ...settings, company_name: e.target.value })}
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Support Email</label>
                                        <input
                                            type="email"
                                            value={settings.support_email}
                                            onChange={(e) => setSettings({ ...settings, support_email: e.target.value })}
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Support Phone</label>
                                        <input
                                            type="text"
                                            value={settings.support_phone}
                                            onChange={(e) => setSettings({ ...settings, support_phone: e.target.value })}
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Currency</label>
                                        <select
                                            value={settings.currency}
                                            onChange={(e) => setSettings({ ...settings, currency: e.target.value })}
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700 appearance-none"
                                        >
                                            <option>KES (Kenyan Shilling)</option>
                                            <option>USD (US Dollar)</option>
                                        </select>
                                    </div>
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
                                                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${settings.payhero_channel_id ? "bg-emerald-600 text-white" : "bg-amber-500 text-white"}`}>
                                                    {settings.payhero_channel_id ? `Active Channel: ${settings.payhero_channel_id}` : "Channel Not Set"}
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
                                        <div className="flex items-center justify-between">
                                            <div>
                                                <h4 className="text-sm font-black text-slate-800">Receive Funds Directly (Your Payout Account)</h4>
                                                <p className="text-[11px] text-slate-500">Fill in where you want subscriber M-Pesa payments deposited, then click Activate.</p>
                                            </div>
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
                                                    {settings.settlement_type === "till" ? "Till Number" : settings.settlement_type === "bank" ? "Bank Paybill / Shortcode" : "Paybill Number"}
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
                                                <label className="text-xs font-black text-slate-600 uppercase tracking-widest">Account / Business Name</label>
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
                                            <div className={`p-3 rounded-xl text-xs font-semibold ${
                                                channelStatusMsg.type === "success"
                                                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                                    : channelStatusMsg.type === "error"
                                                    ? "bg-red-50 text-red-700 border border-red-200"
                                                    : "bg-amber-50 text-amber-800 border border-amber-200"
                                            }`}>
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
                                            <label className="text-xs font-black text-slate-600 uppercase tracking-widest">PayHero API Secret / Basic Auth</label>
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
                                <div className="flex items-center justify-between border-b border-slate-50 pb-4">
                                    <div>
                                        <h3 className="text-lg font-black text-slate-800">Safaricom Daraja Direct API</h3>
                                        <p className="text-xs text-slate-500">For direct developer portal credentials from developer.safaricom.co.ke</p>
                                    </div>
                                    <div className="px-3 py-1 bg-blue-50 text-blue-600 rounded-full text-[10px] font-black uppercase tracking-widest">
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
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Consumer Secret</label>
                                        <input
                                            type="password"
                                            value={settings.mpesa_consumer_secret || ""}
                                            onChange={(e) => setSettings({ ...settings, mpesa_consumer_secret: e.target.value })}
                                            placeholder="••••••••••••"
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">ShortCode</label>
                                        <input
                                            type="text"
                                            value={settings.mpesa_shortcode || ""}
                                            onChange={(e) => setSettings({ ...settings, mpesa_shortcode: e.target.value })}
                                            placeholder="e.g. 174379"
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-2 md:col-span-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Passkey</label>
                                        <input
                                            type="text"
                                            value={settings.mpesa_passkey || ""}
                                            onChange={(e) => setSettings({ ...settings, mpesa_passkey: e.target.value })}
                                            placeholder="Enter M-Pesa Passkey"
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-2 md:col-span-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Callback URL</label>
                                        <input
                                            type="text"
                                            value={settings.mpesa_callback_url || ""}
                                            onChange={(e) => setSettings({ ...settings, mpesa_callback_url: e.target.value })}
                                            placeholder="https://your-domain.com/api/mpesa/callback"
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Initiator Name</label>
                                        <input
                                            type="text"
                                            value={settings.mpesa_initiator_name || ""}
                                            onChange={(e) => setSettings({ ...settings, mpesa_initiator_name: e.target.value })}
                                            placeholder="e.g. testapi"
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Initiator Password</label>
                                        <input
                                            type="password"
                                            value={settings.mpesa_initiator_password || ""}
                                            onChange={(e) => setSettings({ ...settings, mpesa_initiator_password: e.target.value })}
                                            placeholder="••••••••"
                                            className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700"
                                        />
                                    </div>
                                </div>

                                <div className="p-4 bg-blue-50 rounded-2xl border border-blue-100 text-sm font-medium text-blue-700">
                                    Note: Credentials stored here will override your <code>.env</code> settings if provided.
                                </div>
                            </div>
                        )}
                        {activeTab === "hardware" && (
                            <div className="space-y-8 animate-in slide-in-from-right-2 duration-300">
                                {/* MikroTik Section */}
                                <div className="space-y-6">
                                    <div className="flex items-center gap-3 border-b border-slate-50 pb-4">
                                        <div className="p-2 bg-blue-50 text-blue-600 rounded-lg">
                                            <Router size={20} />
                                        </div>
                                        <div>
                                            <h3 className="text-lg font-black text-slate-800">MikroTik RouterOS</h3>
                                            <p className="text-xs text-slate-500 font-medium">Core router for bandwidth control and PPPoE/Hotspot.</p>
                                        </div>
                                    </div>
                                    
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Router IP / Host</label>
                                            <input
                                                type="text"
                                                value={settings.mikrotik_ip || ""}
                                                onChange={(e) => setSettings({ ...settings, mikrotik_ip: e.target.value })}
                                                placeholder="192.168.88.1"
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Username</label>
                                            <input
                                                type="text"
                                                value={settings.mikrotik_username || ""}
                                                onChange={(e) => setSettings({ ...settings, mikrotik_username: e.target.value })}
                                                placeholder="admin"
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Password</label>
                                            <input
                                                type="password"
                                                value={settings.mikrotik_password || ""}
                                                onChange={(e) => setSettings({ ...settings, mikrotik_password: e.target.value })}
                                                placeholder="••••••••"
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* OLT Section */}
                                <div className="space-y-6 pt-4">
                                    <div className="flex items-center gap-3 border-b border-slate-50 pb-4">
                                        <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg">
                                            <Globe size={20} />
                                        </div>
                                        <div>
                                            <h3 className="text-lg font-black text-slate-800">Fiber OLT (ZTE/Huawei)</h3>
                                            <p className="text-xs text-slate-500 font-medium">Fiber Optical Line Terminal for GPON/EPON management.</p>
                                        </div>
                                    </div>
                                    
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">OLT IP Address</label>
                                            <input
                                                type="text"
                                                value={settings.olt_ip || ""}
                                                onChange={(e) => setSettings({ ...settings, olt_ip: e.target.value })}
                                                placeholder="10.0.0.1"
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Username</label>
                                            <input
                                                type="text"
                                                value={settings.olt_username || ""}
                                                onChange={(e) => setSettings({ ...settings, olt_username: e.target.value })}
                                                placeholder="root"
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Password</label>
                                            <input
                                                type="password"
                                                value={settings.olt_password || ""}
                                                onChange={(e) => setSettings({ ...settings, olt_password: e.target.value })}
                                                placeholder="••••••••"
                                                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700"
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div className="p-4 bg-amber-50 rounded-2xl border border-amber-100 text-sm font-medium text-amber-700">
                                    Tip: Use a static IP address for your hardware to ensure the connection remains stable.
                                </div>
                            </div>
                        )}

                        {activeTab === "notifications" && <SmsAlertsPanel />}

                        {activeTab === "security" && (
                            <div className="space-y-6 animate-in slide-in-from-right-2 duration-300">
                                <h3 className="text-lg font-black text-slate-800 border-b border-slate-50 pb-4">Security & Access</h3>
                                <div className="space-y-6">
                                    <div className="space-y-2">
                                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Admin Password</label>
                                        <input type="password" placeholder="••••••••" className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-100 focus:ring-2 focus:ring-blue-500/20 outline-none font-semibold text-slate-700" />
                                    </div>
                                    <div className="p-4 bg-amber-50 rounded-2xl border border-amber-100 flex items-start gap-4">
                                        <Shield className="text-amber-600 mt-1" size={20} />
                                        <div>
                                            <p className="font-bold text-amber-800 text-sm">Access Restricted</p>
                                            <p className="text-xs text-amber-700 font-medium mt-1">Only authorized ISP administrators can access this hub.</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="pt-8 border-t border-slate-50 flex justify-end">
                            <button
                                onClick={handleSave}
                                disabled={saving}
                                className="flex items-center gap-2 px-8 py-4 bg-blue-600 text-white rounded-2xl font-black text-sm shadow-xl shadow-blue-500/20 hover:bg-blue-700 hover:-translate-y-0.5 transition-all disabled:opacity-50"
                            >
                                {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save size={18} />}
                                {saving ? "Saving Changes..." : "Save All Changes"}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

