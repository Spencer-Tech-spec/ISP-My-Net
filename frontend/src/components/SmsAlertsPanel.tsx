"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
    MessageSquare,
    Wallet,
    Bell,
    CheckCircle2,
    AlertTriangle,
    Loader2,
    Send,
    Smartphone,
    RefreshCw,
    Clock,
    XCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase";
import { getClientTenantContext } from "@/utils/tenant";

interface SmsLog {
    id: number;
    phone: string;
    message: string;
    cost_kes: number;
    status: string;
    provider_response?: string;
    created_at: string;
}

interface SmsTopup {
    id: number;
    phone_number: string;
    amount_kes: number;
    mpesa_receipt_number?: string;
    status: string;
    created_at: string;
}

function getApiBase() {
    if (
        typeof window !== "undefined" &&
        window.location.hostname !== "localhost" &&
        window.location.hostname !== "127.0.0.1"
    ) {
        return "/backend-api";
    }
    return process.env.NEXT_PUBLIC_BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
}

interface SmsAlertsPanelProps {
    section?: "all" | "communications" | "alerts";
    onSwitchTab?: (tabId: string) => void;
}

export default function SmsAlertsPanel({ section = "all", onSwitchTab }: SmsAlertsPanelProps) {
    const supabase = createClient();
    const [ispId, setIspId] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [testing, setTesting] = useState(false);

    const [balance, setBalance] = useState(0);
    const [costPerMsg, setCostPerMsg] = useState(2);
    const [smsRemaining, setSmsRemaining] = useState(0);
    const [enabled, setEnabled] = useState(false);
    const [phones, setPhones] = useState("");
    const [cooldown, setCooldown] = useState(15);
    const [logs, setLogs] = useState<SmsLog[]>([]);
    const [topups, setTopups] = useState<SmsTopup[]>([]);
    const [offlineRouters, setOfflineRouters] = useState<any[]>([]);

    // Top-up modal/form state
    const [showTopup, setShowTopup] = useState(false);
    const [topupAmount, setTopupAmount] = useState("250");
    const [topupPhone, setTopupPhone] = useState("");
    const [topupBusy, setTopupBusy] = useState(false);
    const [topupStatusMsg, setTopupStatusMsg] = useState<string | null>(null);
    const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

    const loadConfig = useCallback(async () => {
        setLoading(true);
        try {
            const { isSuperAdmin, ispId: resolvedId, user } = await getClientTenantContext(supabase);
            const storedIspId = typeof window !== "undefined" ? localStorage.getItem("impersonate_isp_id") : null;
            const targetId = storedIspId || resolvedId || (isSuperAdmin ? "auto" : user?.id);
            if (!targetId) {
                setLoading(false);
                return;
            }
            setIspId(targetId);

            const res = await fetch(`${getApiBase()}/sms-alerts/config?isp_id=${encodeURIComponent(targetId)}`);
            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.detail || "Could not load SMS alert settings");
            }
            const data = await res.json();
            setIspId(data.isp_id);
            setBalance(Number(data.sms_balance_kes || 0));
            setCostPerMsg(Number(data.sms_cost_per_msg || 2));
            setSmsRemaining(Number(data.estimated_sms_remaining || 0));
            setEnabled(Boolean(data.sms_alert_enabled));
            setPhones(data.sms_alert_phones || "");
            setCooldown(Number(data.sms_cooldown_minutes || 15));
            setLogs(data.logs || []);
            setTopups(data.topups || []);

            let offlineList = data.offline_routers || [];
            if (offlineList.length === 0) {
                // Fallback: check offline routers directly in Supabase scoped to this ISP
                const { data: rRows } = await supabase
                    .from("mikrotik_routers")
                    .select("id, name, host, port, status, updated_at, isp_id")
                    .eq("status", "offline");
                if (rRows && rRows.length > 0) {
                    offlineList = isSuperAdmin
                        ? rRows
                        : rRows.filter((r: any) => !r.isp_id || String(r.isp_id) === String(data.isp_id));
                }
            }
            setOfflineRouters(offlineList);
            if (!topupPhone && data.sms_alert_phones) {
                setTopupPhone(data.sms_alert_phones.split(",")[0].trim());
            }
        } catch (err: any) {
            setFeedback({ type: "err", text: err.message || "Failed to load SMS alerts config." });
        } finally {
            setLoading(false);
        }
    }, [supabase]);

    useEffect(() => {
        loadConfig();
    }, [loadConfig]);

    const handleSaveConfig = async () => {
        if (!ispId) return;
        setSaving(true);
        setFeedback(null);
        try {
            const res = await fetch(`${getApiBase()}/sms-alerts/config`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    isp_id: ispId,
                    sms_alert_enabled: enabled,
                    sms_alert_phones: phones,
                    sms_cooldown_minutes: cooldown,
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || "Failed to save settings");
            setFeedback({ type: "ok", text: "MikroTik offline SMS alert settings saved!" });
        } catch (err: any) {
            setFeedback({ type: "err", text: err.message });
        } finally {
            setSaving(false);
        }
    };

    const handleSendTest = async () => {
        if (!ispId) return;
        setTesting(true);
        setFeedback(null);
        try {
            const firstPhone = phones.split(",")[0]?.trim();
            const res = await fetch(`${getApiBase()}/sms-alerts/test`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ isp_id: ispId, phone_number: firstPhone }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || "Test SMS failed");
            setFeedback({ type: "ok", text: data.message });
            await loadConfig();
        } catch (err: any) {
            setFeedback({ type: "err", text: err.message });
        } finally {
            setTesting(false);
        }
    };

    const handleTopup = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!ispId) return;
        setTopupBusy(true);
        setTopupStatusMsg("Sending M-Pesa STK Push to your phone...");
        setFeedback(null);

        try {
            const res = await fetch(`${getApiBase()}/sms-alerts/topup`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    isp_id: ispId,
                    phone_number: topupPhone,
                    amount_kes: parseFloat(topupAmount),
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || "Failed to initiate M-Pesa top-up");

            const ref = data.reference;
            setTopupStatusMsg("Check your phone and enter your M-Pesa PIN...");

            // Poll for confirmation up to 90s
            let attempts = 0;
            const poll = setInterval(async () => {
                attempts += 1;
                try {
                    const stRes = await fetch(`${getApiBase()}/sms-alerts/topup/status?reference=${encodeURIComponent(ref)}`);
                    const stData = await stRes.json();
                    if (stData.confirmed) {
                        clearInterval(poll);
                        setTopupBusy(false);
                        setTopupStatusMsg(null);
                        setShowTopup(false);
                        setFeedback({
                            type: "ok",
                            text: `Top-up confirmed! KES ${stData.amount_kes} added to your SMS Wallet.`,
                        });
                        await loadConfig();
                    } else if (stData.status === "FAILED" || attempts >= 30) {
                        clearInterval(poll);
                        setTopupBusy(false);
                        setTopupStatusMsg(
                            stData.status === "FAILED"
                                ? "Payment was cancelled or failed."
                                : "Still pending. Click Refresh once you complete M-Pesa."
                        );
                    }
                } catch {
                    // keep polling
                }
            }, 3000);
        } catch (err: any) {
            setTopupBusy(false);
            setTopupStatusMsg(err.message);
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center py-12">
                <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
            </div>
        );
    }

    const showWalletSection = section === "all" || section === "communications";
    const showAlertsSection = section === "all" || section === "alerts";

    return (
        <div className="space-y-8 animate-in slide-in-from-right-2 duration-300">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                    <h3 className="text-lg font-black text-slate-800 flex items-center gap-2">
                        {section === "communications" ? (
                            <MessageSquare className="text-purple-600" size={20} />
                        ) : (
                            <Bell className="text-purple-600" size={20} />
                        )}
                        {section === "communications"
                            ? "SMS Gateway & Prepaid Wallet"
                            : section === "alerts"
                            ? "Operator Router Offline & Recovery Alerts"
                            : "MikroTik Offline SMS Alerts & Prepaid Wallet"}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                        {section === "communications"
                            ? "Top up your SMS credit wallet via M-Pesa, check cost per SMS, and send a live test SMS."
                            : "Get instant SMS alerts on your phone whenever any of your MikroTik routers go offline or come back online."}
                    </p>
                </div>
                <div className="flex items-center gap-2 self-start">
                    {section === "communications" && onSwitchTab && (
                        <button
                            type="button"
                            onClick={() => onSwitchTab("notifications")}
                            className="px-3 py-2 text-xs font-bold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-xl transition cursor-pointer"
                        >
                            Configure Alert Numbers &rarr;
                        </button>
                    )}
                    {section === "alerts" && onSwitchTab && (
                        <button
                            type="button"
                            onClick={() => onSwitchTab("communications")}
                            className="px-3 py-2 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl transition cursor-pointer"
                        >
                            Wallet Balance: KES {balance.toFixed(0)} &bull; Top Up &rarr;
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={loadConfig}
                        className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer"
                    >
                        <RefreshCw size={14} /> Refresh
                    </button>
                </div>
            </div>

            {feedback && (
                <div
                    className={`p-4 rounded-2xl border text-sm font-semibold flex items-center gap-2 ${
                        feedback.type === "ok"
                            ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                            : "bg-rose-50 border-rose-200 text-rose-800"
                    }`}
                >
                    {feedback.type === "ok" ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
                    <span>{feedback.text}</span>
                </div>
            )}

            {/* Prepaid SMS Wallet Card */}
            {showWalletSection && (
                <>
                <div className="p-6 rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-2">
                    <div className="flex items-center gap-2 text-blue-300 text-xs font-black uppercase tracking-widest">
                        <Wallet size={15} />
                        Prepaid SMS Credit Balance
                    </div>
                    <div className="flex items-baseline gap-3">
                        <span className="text-3xl font-black">KES {balance.toFixed(2)}</span>
                        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-white/10 text-blue-200">
                            ~{smsRemaining} SMS remaining (@ KES {costPerMsg.toFixed(2)}/SMS)
                        </span>
                    </div>
                    {balance < costPerMsg && (
                        <p className="text-xs text-amber-300 font-semibold flex items-center gap-1.5">
                            <AlertTriangle size={14} />
                            Balance is too low — top up via M-Pesa so offline alerts are not skipped.
                        </p>
                    )}
                </div>

                <button
                    type="button"
                    onClick={() => setShowTopup((v) => !v)}
                    className="px-6 py-3.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm rounded-2xl shadow-lg shadow-emerald-500/25 transition-all flex items-center justify-center gap-2 shrink-0"
                >
                    <Smartphone size={18} />
                    Top Up via M-Pesa
                </button>
            </div>

            {/* M-Pesa Top-up Panel */}
            {showTopup && (
                <form
                    onSubmit={handleTopup}
                    className="p-6 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-4 animate-in fade-in duration-200"
                >
                    <div className="flex items-center justify-between">
                        <h4 className="font-black text-slate-800 text-sm">Buy SMS Credits via M-Pesa STK Push</h4>
                        <button
                            type="button"
                            onClick={() => setShowTopup(false)}
                            className="text-xs font-bold text-slate-500 hover:text-slate-700"
                        >
                            Close
                        </button>
                    </div>

                    <div className="flex flex-wrap gap-2">
                        {["100", "250", "500", "1000"].map((amt) => (
                            <button
                                key={amt}
                                type="button"
                                onClick={() => setTopupAmount(amt)}
                                className={`px-4 py-2 rounded-xl text-xs font-black border transition ${
                                    topupAmount === amt
                                        ? "bg-emerald-600 text-white border-emerald-600"
                                        : "bg-white text-slate-700 border-emerald-200 hover:bg-emerald-100"
                                }`}
                            >
                                KES {amt} ({Math.floor(Number(amt) / costPerMsg)} SMS)
                            </button>
                        ))}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className="text-xs font-black text-slate-600 uppercase tracking-wider block mb-1">
                                M-Pesa Phone Number
                            </label>
                            <input
                                type="tel"
                                required
                                value={topupPhone}
                                onChange={(e) => setTopupPhone(e.target.value)}
                                placeholder="e.g. 0712345678"
                                className="w-full px-4 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500/30"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-black text-slate-600 uppercase tracking-wider block mb-1">
                                Amount (KES)
                            </label>
                            <input
                                type="number"
                                min={10}
                                required
                                value={topupAmount}
                                onChange={(e) => setTopupAmount(e.target.value)}
                                className="w-full px-4 py-2.5 rounded-xl bg-white border border-emerald-200 text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500/30"
                            />
                        </div>
                    </div>

                    {topupStatusMsg && (
                        <div className="p-3 rounded-xl bg-white border border-emerald-200 text-xs font-bold text-emerald-800 flex items-center gap-2">
                            {topupBusy && <Loader2 size={14} className="animate-spin" />}
                            <span>{topupStatusMsg}</span>
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={topupBusy}
                        className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl transition disabled:opacity-50 flex items-center gap-2"
                    >
                        {topupBusy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                        {topupBusy ? "Waiting for M-Pesa..." : `Pay KES ${topupAmount || 0} via M-Pesa`}
                    </button>
                </form>
            )}

            {section === "communications" && (
                <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        <p className="font-black text-slate-800 text-sm">Send Quick Test SMS</p>
                        <p className="text-xs text-slate-500">
                            Verifies SMS gateway delivery to <span className="font-bold text-slate-700">{phones.split(",")[0]?.trim() || "your alert phone"}</span> (KES {costPerMsg.toFixed(2)}).
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={handleSendTest}
                        disabled={testing}
                        className="px-5 py-2.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl font-bold text-xs flex items-center gap-2 disabled:opacity-50 shrink-0 cursor-pointer"
                    >
                        {testing ? <Loader2 size={14} className="animate-spin" /> : <MessageSquare size={14} />}
                        Send Test SMS (KES {costPerMsg.toFixed(2)})
                    </button>
                </div>
            )}
                </>
            )}

            {/* Alert Configuration */}
            {showAlertsSection && (
            <>
            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-5">
                <div className="flex items-center justify-between">
                    <div>
                        <p className="font-black text-slate-800 text-sm">Enable MikroTik Offline &amp; Recovery SMS Alerts</p>
                        <p className="text-xs text-slate-500">
                            Automatically checks your routers every minute and texts you when a router drops or recovers.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setEnabled((v) => !v)}
                        className={`w-14 h-7 rounded-full relative transition-colors ${
                            enabled ? "bg-blue-600" : "bg-slate-300"
                        }`}
                    >
                        <span
                            className={`absolute top-1 w-5 h-5 bg-white rounded-full transition-all ${
                                enabled ? "right-1" : "left-1"
                            }`}
                        />
                    </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="text-xs font-black text-slate-500 uppercase tracking-wider block mb-1.5">
                            Alert Phone Number(s)
                        </label>
                        <input
                            type="text"
                            value={phones}
                            onChange={(e) => setPhones(e.target.value)}
                            placeholder="0712345678, 0722000000"
                            className="w-full px-4 py-3 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500/20"
                        />
                        <p className="text-[11px] text-slate-400 mt-1">
                            Separate multiple numbers with commas (e.g. Owner + Field Technician).
                        </p>
                    </div>

                    <div>
                        <label className="text-xs font-black text-slate-500 uppercase tracking-wider block mb-1.5">
                            Repeat Alert Cooldown
                        </label>
                        <select
                            value={cooldown}
                            onChange={(e) => setCooldown(Number(e.target.value))}
                            className="w-full px-4 py-3 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500/20"
                        >
                            <option value={15}>Every 15 minutes while offline</option>
                            <option value={30}>Every 30 minutes while offline</option>
                            <option value={60}>Every 1 hour while offline</option>
                            <option value={240}>Every 4 hours while offline</option>
                        </select>
                        <p className="text-[11px] text-slate-400 mt-1">
                            Prevents repeated SMS charges if a router stays offline for hours.
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap gap-3 pt-2">
                    <button
                        type="button"
                        onClick={handleSaveConfig}
                        disabled={saving}
                        className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs flex items-center gap-2 disabled:opacity-50"
                    >
                        {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                        Save SMS Alert Settings
                    </button>

                    <button
                        type="button"
                        onClick={handleSendTest}
                        disabled={testing}
                        className="px-5 py-2.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl font-bold text-xs flex items-center gap-2 disabled:opacity-50"
                    >
                        {testing ? <Loader2 size={14} className="animate-spin" /> : <MessageSquare size={14} />}
                        Send Test SMS (KES {costPerMsg.toFixed(2)})
                    </button>
                </div>
            </div>

            {/* Offline Routers Banner (visible even when balance is 0) */}
            {offlineRouters.length > 0 && (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-black uppercase tracking-wider text-rose-700 flex items-center gap-1.5">
                            <AlertTriangle size={15} />
                            {offlineRouters.length} Router{offlineRouters.length > 1 ? "s" : ""} Currently Offline
                        </p>
                        {balance < costPerMsg && (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-rose-600 text-white">
                                SMS Alert Failed • No Funds
                            </span>
                        )}
                    </div>
                    <div className="space-y-1">
                        {offlineRouters.map((r) => (
                            <div key={r.id} className="text-xs text-rose-800 font-semibold flex items-center justify-between">
                                <span>
                                    <strong>{r.name}</strong> ({r.host}:{r.port || 8728}) is OFFLINE
                                </span>
                                <span className="text-[11px] text-rose-600">
                                    {balance < costPerMsg
                                        ? "Top up SMS Wallet to receive phone SMS alerts"
                                        : enabled
                                        ? "SMS alert queued/sent"
                                        : "Enable SMS alerts below"}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            )}
            </>
            )}

            {/* Recent SMS Logs & Top-Ups */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {showAlertsSection && (
                <div className={`border border-slate-200 rounded-2xl overflow-hidden ${section === "alerts" ? "lg:col-span-2" : ""}`}>
                    <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 font-black text-xs uppercase tracking-wider text-slate-600 flex items-center gap-2">
                        <MessageSquare size={14} /> Recent Router Alert SMS Logs
                    </div>
                    <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                        {logs.length === 0 && offlineRouters.length === 0 ? (
                            <p className="p-6 text-xs text-slate-400 text-center">No SMS alerts sent yet.</p>
                        ) : (
                            <>
                                {offlineRouters.map((r) => (
                                    <div key={`offline-${r.id}`} className="p-3.5 text-xs space-y-1 bg-rose-50/50">
                                        <div className="flex items-center justify-between">
                                            <span className="font-bold text-rose-800 flex items-center gap-1.5">
                                                <XCircle size={14} className="text-rose-600 shrink-0" />
                                                {r.name} ({r.host})
                                            </span>
                                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-rose-100 text-rose-700 flex items-center gap-1">
                                                <XCircle size={10} />
                                                {balance < costPerMsg ? "FAILED • NO FUNDS" : "OFFLINE • ALERT FAILED"}
                                            </span>
                                        </div>
                                        <p className="text-rose-700 font-medium">
                                            MikroTik &apos;{r.name}&apos; is OFFLINE — SMS alert could not be sent.
                                        </p>
                                        <p className="text-[11px] font-semibold text-rose-600">
                                            {balance < costPerMsg
                                                ? `Insufficient SMS funds (KES ${balance.toFixed(2)} < KES ${costPerMsg.toFixed(2)}). Top up via M-Pesa.`
                                                : !enabled
                                                ? "SMS Alerts are currently turned off."
                                                : "No alert phone number configured."}
                                        </p>
                                    </div>
                                ))}
                                {logs.map((l) => {
                                    const isFailed = l.status !== "sent";
                                    return (
                                        <div key={l.id} className={`p-3.5 text-xs space-y-1 ${isFailed ? "bg-rose-50/30" : ""}`}>
                                            <div className="flex items-center justify-between">
                                                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                                                    {isFailed ? (
                                                        <XCircle size={14} className="text-rose-600 shrink-0" />
                                                    ) : (
                                                        <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                                                    )}
                                                    {l.phone}
                                                </span>
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase flex items-center gap-1 ${
                                                        l.status === "sent"
                                                            ? "bg-emerald-100 text-emerald-700"
                                                            : "bg-rose-100 text-rose-700"
                                                    }`}
                                                >
                                                    {isFailed && <XCircle size={10} />}
                                                    {l.status === "skipped_low_balance"
                                                        ? "FAILED • NO FUNDS"
                                                        : l.status}
                                                    {l.cost_kes > 0 ? ` • KES ${l.cost_kes}` : ""}
                                                </span>
                                            </div>
                                            <p className="text-slate-600">{l.message}</p>
                                            {l.provider_response && isFailed && (
                                                <p className="text-[11px] font-semibold text-rose-600">
                                                    Reason: {l.provider_response}
                                                </p>
                                            )}
                                            <p className="text-[10px] text-slate-400 flex items-center gap-1">
                                                <Clock size={10} /> {new Date(l.created_at).toLocaleString()}
                                            </p>
                                        </div>
                                    );
                                })}
                            </>
                        )}
                    </div>
                </div>
                )}

                {showWalletSection && (
                <div className={`border border-slate-200 rounded-2xl overflow-hidden ${section === "communications" ? "lg:col-span-2" : ""}`}>
                    <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 font-black text-xs uppercase tracking-wider text-slate-600 flex items-center gap-2">
                        <Wallet size={14} /> M-Pesa SMS Top-Up History
                    </div>
                    <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                        {topups.length === 0 ? (
                            <p className="p-6 text-xs text-slate-400 text-center">No SMS top-ups yet.</p>
                        ) : (
                            topups.map((t) => (
                                <div key={t.id} className="p-3.5 text-xs flex items-center justify-between">
                                    <div>
                                        <p className="font-bold text-slate-800">
                                            KES {Number(t.amount_kes).toFixed(2)} • {t.phone_number}
                                        </p>
                                        <p className="text-[10px] text-slate-400">
                                            {t.mpesa_receipt_number || "Pending"} • {new Date(t.created_at).toLocaleString()}
                                        </p>
                                    </div>
                                    <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                            t.status === "COMPLETED"
                                                ? "bg-emerald-100 text-emerald-700"
                                                : t.status === "FAILED"
                                                ? "bg-rose-100 text-rose-700"
                                                : "bg-amber-100 text-amber-700"
                                        }`}
                                    >
                                        {t.status}
                                    </span>
                                </div>
                            ))
                        )}
                    </div>
                </div>
                )}
            </div>
        </div>
    );
}
