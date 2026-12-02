"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
    ArrowLeft,
    Calendar,
    Check,
    Copy,
    Edit2,
    Eye,
    EyeOff,
    Loader2,
    MoreHorizontal,
    PauseCircle,
    Phone,
    PlayCircle,
    Plus,
    RefreshCw,
    Router as RouterIcon,
    ShieldAlert,
    Trash2,
    Wifi,
    X,
} from "lucide-react";

function formatDate(d?: string | null) {
    if (!d) return "—";
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return "—";
    return dt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function formatDateTime(d?: string | null) {
    if (!d) return "—";
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return "—";
    return dt.toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

function getInitials(name?: string) {
    const clean = (name || "U").trim();
    const parts = clean.split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return clean.slice(0, 3).toUpperCase();
}

export default function SubscriberDetailPage() {
    const params = useParams();
    const router = useRouter();
    const id = decodeURIComponent(String(params?.id || ""));

    const [loading, setLoading] = useState(true);
    const [sub, setSub] = useState<any>(null);
    const [payments, setPayments] = useState<any[]>([]);
    const [pkgHistory, setPkgHistory] = useState<any[]>([]);
    const [routers, setRouters] = useState<any[]>([]);
    const [activeTab, setActiveTab] = useState<"overview" | "payments" | "packages">("overview");
    const [showPassword, setShowPassword] = useState(false);
    const [copiedField, setCopiedField] = useState<string | null>(null);
    const [showActionsMenu, setShowActionsMenu] = useState(false);

    // Modals
    const [showEditModal, setShowEditModal] = useState(false);
    const [showExpiryModal, setShowExpiryModal] = useState(false);
    const [editForm, setEditForm] = useState<any>({});
    const [newExpiry, setNewExpiry] = useState("");
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState<string | null>(null);

    const fetchDetail = useCallback(async () => {
        if (!id) return;
        setLoading(true);
        try {
            const res = await fetch(`/api/subscribers?id=${encodeURIComponent(id)}`);
            const json = await res.json();
            if (res.ok && json.subscriber) {
                setSub(json.subscriber);
                setPayments(json.payments || []);
                setPkgHistory(json.package_history || []);
                setRouters(json.routers || []);
                setEditForm({
                    full_name: json.subscriber.full_name || "",
                    username: json.subscriber.username || "",
                    phone: json.subscriber.phone || "",
                    email: json.subscriber.email || "",
                    plan: json.subscriber.plan || "",
                    status: json.subscriber.status || "Active",
                    pppoe_password: json.subscriber.pppoe_password || "",
                    mac_address: json.subscriber.mac_address === "—" ? "" : (json.subscriber.mac_address || ""),
                    ip_address: json.subscriber.ip_address?.startsWith("Dynamic") ? "" : (json.subscriber.ip_address || ""),
                    router_id: json.subscriber.router_id || "",
                    expiry_date: json.subscriber.expiry_date ? String(json.subscriber.expiry_date).slice(0, 16) : "",
                });
                setNewExpiry(json.subscriber.expiry_date ? String(json.subscriber.expiry_date).slice(0, 16) : "");
            }
        } catch (err) {
            console.error("Error loading subscriber detail:", err);
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        fetchDetail();
    }, [fetchDetail]);

    useEffect(() => {
        if (toast) {
            const t = setTimeout(() => setToast(null), 3500);
            return () => clearTimeout(t);
        }
    }, [toast]);

    const copyText = (text: string, key: string) => {
        if (!text || text === "—") return;
        navigator.clipboard?.writeText(text);
        setCopiedField(key);
        setTimeout(() => setCopiedField(null), 2000);
    };

    const handleSaveEdit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            const res = await fetch("/api/subscribers", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    id: sub.id,
                    ...editForm,
                    expiry_date: editForm.expiry_date ? new Date(editForm.expiry_date).toISOString() : undefined,
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || "Update failed");
            setShowEditModal(false);
            setToast("Subscriber updated successfully.");
            await fetchDetail();
        } catch (err: any) {
            alert(err.message || "Could not update subscriber");
        } finally {
            setSaving(false);
        }
    };

    const handleSaveExpiry = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newExpiry) return;
        setSaving(true);
        try {
            const res = await fetch("/api/subscribers", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    id: sub.id,
                    expiry_date: new Date(newExpiry).toISOString(),
                    status: "Active",
                }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || "Failed to update expiry");
            setShowExpiryModal(false);
            setToast("Subscription expiry updated.");
            await fetchDetail();
        } catch (err: any) {
            alert(err.message || "Failed to update expiry");
        } finally {
            setSaving(false);
        }
    };

    const handleCompensate = async (days: number) => {
        const base = sub?.expiry_date && new Date(sub.expiry_date) > new Date()
            ? new Date(sub.expiry_date)
            : new Date();
        base.setDate(base.getDate() + days);
        setSaving(true);
        try {
            const res = await fetch("/api/subscribers", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    id: sub.id,
                    expiry_date: base.toISOString(),
                    status: "Active",
                }),
            });
            if (res.ok) {
                setShowActionsMenu(false);
                setToast(`Added +${days} day(s) compensation.`);
                await fetchDetail();
            }
        } finally {
            setSaving(false);
        }
    };

    const handleStatusChange = async (newStatus: string) => {
        setSaving(true);
        try {
            const res = await fetch("/api/subscribers", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: sub.id, status: newStatus }),
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) {
                alert(json.error || `Could not mark subscriber as ${newStatus}`);
                return;
            }
            setShowActionsMenu(false);
            setToast(`Subscriber marked as ${newStatus}.`);
            await fetchDetail();
        } catch (err: any) {
            alert(err.message || "Network error updating subscriber status");
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async () => {
        if (!confirm(`Permanently delete ${sub?.full_name || "this subscriber"}?`)) return;
        const res = await fetch(`/api/subscribers?id=${encodeURIComponent(sub.id)}`, { method: "DELETE" });
        if (res.ok) {
            router.push("/admin/users");
        } else {
            alert("Failed to delete subscriber.");
        }
    };

    if (loading) {
        return (
            <div className="flex h-[60vh] items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
            </div>
        );
    }

    if (!sub) {
        return (
            <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center space-y-4">
                <p className="text-slate-600 font-semibold">Subscriber not found.</p>
                <Link href="/admin/users" className="inline-flex items-center gap-2 text-sm font-bold text-blue-600 hover:underline">
                    <ArrowLeft size={16} /> Back to Subscribers
                </Link>
            </div>
        );
    }

    const thisMonthPrefix = new Date().toISOString().slice(0, 7);
    const thisMonthSpend = payments
        .filter((p) => String(p.status || "").toUpperCase() === "COMPLETED" && String(p.created_at || "").startsWith(thisMonthPrefix))
        .reduce((s, p) => s + (Number(p.amount) || 0), 0);

    return (
        <div className="space-y-6 font-sans pb-10">
            {toast && (
                <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-lg">
                    {toast}
                </div>
            )}

            {/* Breadcrumb */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm text-slate-500">
                    <Link href="/admin/users" className="hover:text-slate-900 font-medium flex items-center gap-1.5">
                        <ArrowLeft size={15} /> Subscribers
                    </Link>
                    <span>/</span>
                    <span className="font-bold text-slate-900">{sub.username || sub.full_name}</span>
                </div>
                <button
                    onClick={fetchDetail}
                    className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
                    title="Refresh"
                >
                    <RefreshCw size={15} />
                </button>
            </div>

            {/* Top Identity Header (M67 style) */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-6">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start sm:items-center gap-4">
                        <div className="w-14 h-14 rounded-full bg-teal-600 text-white flex items-center justify-center font-black text-lg shrink-0">
                            {getInitials(sub.username || sub.full_name)}
                        </div>
                        <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                                <h1 className="text-2xl font-black text-slate-900 tracking-tight">
                                    {sub.full_name || sub.username}
                                </h1>
                                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                    sub.is_online
                                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                        : "bg-slate-100 text-slate-600 border border-slate-200"
                                }`}>
                                    {sub.is_online ? "● Online" : "○ Offline"}
                                </span>
                                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                                    {sub.router_name}
                                </span>
                                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 uppercase">
                                    {sub.record_type === "pppoe" ? "PPPoE" : "Hotspot"}
                                </span>
                                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                                    {sub.plan}
                                </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 font-medium">
                                <span>@{sub.username || sub.full_name}</span>
                                <span className="flex items-center gap-1"><Phone size={12} /> {sub.phone}</span>
                                <span>Member since {formatDate(sub.created_at)}</span>
                            </div>
                        </div>
                    </div>

                    {/* Action Bar */}
                    <div className="flex flex-wrap items-center gap-2 relative">
                        <button
                            onClick={() => setShowEditModal(true)}
                            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5"
                        >
                            <Edit2 size={14} /> Edit
                        </button>
                        <button
                            onClick={() => setShowExpiryModal(true)}
                            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5"
                        >
                            <Calendar size={14} /> Change expiry
                        </button>
                        <div className="relative">
                            <button
                                onClick={() => setShowActionsMenu(!showActionsMenu)}
                                className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
                            >
                                <MoreHorizontal size={16} />
                            </button>
                            {showActionsMenu && (
                                <div className="absolute right-0 mt-2 w-52 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5 z-30 text-xs font-semibold text-slate-700">
                                    <button
                                        onClick={() => copyText(`Username: ${sub.username}\nPassword: ${sub.pppoe_password || sub.username}`, "creds")}
                                        className="w-full text-left px-4 py-2 hover:bg-slate-50 flex items-center gap-2"
                                    >
                                        <Copy size={13} /> Copy credentials
                                    </button>
                                    <button
                                        onClick={() => handleCompensate(1)}
                                        className="w-full text-left px-4 py-2 hover:bg-slate-50 flex items-center gap-2"
                                    >
                                        <Plus size={13} /> Compensate (+1 day)
                                    </button>
                                    <button
                                        onClick={() => handleCompensate(3)}
                                        className="w-full text-left px-4 py-2 hover:bg-slate-50 flex items-center gap-2"
                                    >
                                        <Plus size={13} /> Compensate (+3 days)
                                    </button>
                                    <div className="my-1 border-t border-slate-100" />
                                    {String(sub.status).toLowerCase() === "paused" ? (
                                        <button
                                            onClick={() => handleStatusChange("Active")}
                                            className="w-full text-left px-4 py-2 hover:bg-slate-50 text-emerald-600 flex items-center gap-2"
                                        >
                                            <PlayCircle size={13} /> Resume subscription
                                        </button>
                                    ) : (
                                        <button
                                            onClick={() => handleStatusChange("Paused")}
                                            className="w-full text-left px-4 py-2 hover:bg-slate-50 flex items-center gap-2"
                                        >
                                            <PauseCircle size={13} /> Pause subscription
                                        </button>
                                    )}
                                    <button
                                        onClick={() => handleStatusChange("Blocked")}
                                        className="w-full text-left px-4 py-2 hover:bg-rose-50 text-rose-600 flex items-center gap-2"
                                    >
                                        <ShieldAlert size={13} /> Block subscriber
                                    </button>
                                    <button
                                        onClick={handleDelete}
                                        className="w-full text-left px-4 py-2 hover:bg-rose-50 text-rose-600 flex items-center gap-2"
                                    >
                                        <Trash2 size={13} /> Delete subscriber
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* 3 KPI Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 border border-slate-100 rounded-xl bg-slate-50/50">
                    <div className="p-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">SUBSCRIPTION</p>
                        <p className="text-lg font-black text-blue-600 mt-1">{sub.plan}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                            {sub.expiry_date ? `Expires ${formatDateTime(sub.expiry_date)}` : `Status: ${sub.status}`}
                        </p>
                    </div>
                    <div className="p-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">LAST SESSION</p>
                        <p className={`text-lg font-black mt-1 ${sub.is_online ? "text-blue-600" : "text-slate-700"}`}>
                            {sub.is_online ? "Online" : "Offline"}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">Last seen {formatDateTime(sub.last_online)}</p>
                    </div>
                    <div className="p-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">LIFETIME VALUE</p>
                        <p className="text-lg font-black text-slate-900 mt-1">
                            Ksh {(Number(sub.lifetime_value) || 0).toLocaleString()}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">Ksh {thisMonthSpend.toLocaleString()} this month</p>
                    </div>
                </div>
            </div>

            {/* Sub-navigation Tabs */}
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                {(["overview", "payments", "packages"] as const).map((tab) => (
                    <button
                        key={tab}
                        onClick={() => setActiveTab(tab)}
                        className={`px-4 py-1.5 rounded-full text-xs font-bold capitalize transition ${
                            activeTab === tab
                                ? "bg-slate-900 text-white"
                                : "text-slate-600 hover:bg-slate-100"
                        }`}
                    >
                        {tab === "packages" ? `Package history (${pkgHistory.length})` : tab === "payments" ? `Payments (${payments.length})` : "Overview"}
                    </button>
                ))}
            </div>

            {/* Tab Content */}
            {activeTab === "overview" && (
                <div className="space-y-6">
                    {/* Subscription Lifecycle */}
                    <div className="bg-white rounded-2xl border border-slate-200 p-6">
                        <h3 className="text-sm font-black text-slate-900">Subscription lifecycle</h3>
                        <p className="text-xs text-slate-500 mb-5">Account events from signup to now</p>
                        <div className="space-y-4">
                            <div className="flex items-center justify-between text-xs">
                                <div className="flex items-center gap-3">
                                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                                    <div>
                                        <p className="font-bold text-slate-800">Account created</p>
                                        <p className="text-slate-400">Joined via {sub.router_name}</p>
                                    </div>
                                </div>
                                <span className="text-slate-500 font-medium">{formatDateTime(sub.created_at)}</span>
                            </div>
                            <div className="flex items-center justify-between text-xs">
                                <div className="flex items-center gap-3">
                                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                                    <div>
                                        <p className="font-bold text-slate-800">Current plan</p>
                                        <p className="text-slate-400">{sub.plan}</p>
                                    </div>
                                </div>
                                <span className="text-slate-500 font-medium">{sub.expiry_date ? `Until ${formatDateTime(sub.expiry_date)}` : sub.status}</span>
                            </div>
                            <div className="flex items-center justify-between text-xs">
                                <div className="flex items-center gap-3">
                                    <span className={`w-2.5 h-2.5 rounded-full ${sub.is_online ? "bg-blue-600" : "bg-slate-400"}`} />
                                    <div>
                                        <p className="font-bold text-slate-800">Last session</p>
                                        <p className="text-slate-400">{sub.is_online ? "Currently connected" : "Disconnected"}</p>
                                    </div>
                                </div>
                                <span className="text-slate-500 font-medium">{formatDateTime(sub.last_online)}</span>
                            </div>
                        </div>
                    </div>

                    {/* Reference */}
                    <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
                        <div className="px-6 py-4">
                            <h3 className="text-sm font-black text-slate-900">Reference</h3>
                        </div>
                        <div className="px-6 py-3.5 flex items-center justify-between text-xs">
                            <span className="text-slate-500 font-medium">Account ID</span>
                            <span className="font-bold text-slate-800">{sub.account_id}</span>
                        </div>
                        <div className="px-6 py-3.5 flex items-center justify-between text-xs">
                            <span className="text-slate-500 font-medium">Acquired via</span>
                            <span className="font-bold text-slate-800">{sub.acquired_via}</span>
                        </div>
                    </div>

                    {/* Device & Network */}
                    <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
                        <div className="px-6 py-4 flex items-center justify-between">
                            <h3 className="text-sm font-black text-slate-900">Device &amp; network</h3>
                            <span className="text-xs font-semibold text-slate-400 flex items-center gap-1">
                                <RouterIcon size={13} /> {sub.record_type === "pppoe" ? "PPPoE" : "Hotspot"}
                            </span>
                        </div>
                        <div className="px-6 py-3.5 flex items-center justify-between text-xs">
                            <span className="text-slate-500 font-medium">Router</span>
                            <span className="font-bold text-slate-800">{sub.router_name}</span>
                        </div>
                        <div className="px-6 py-3.5 flex items-center justify-between text-xs">
                            <span className="text-slate-500 font-medium">IP address</span>
                            <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-slate-800">{sub.ip_address}</span>
                                <button onClick={() => copyText(sub.ip_address, "ip")} className="text-slate-400 hover:text-slate-700">
                                    {copiedField === "ip" ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                                </button>
                            </div>
                        </div>
                        <div className="px-6 py-3.5 flex items-center justify-between text-xs">
                            <span className="text-slate-500 font-medium">MAC</span>
                            <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-slate-800">{sub.mac_address}</span>
                                <button onClick={() => copyText(sub.mac_address, "mac")} className="text-slate-400 hover:text-slate-700">
                                    {copiedField === "mac" ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                                </button>
                            </div>
                        </div>
                        <div className="px-6 py-3.5 flex items-center justify-between text-xs">
                            <span className="text-slate-500 font-medium">Username</span>
                            <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-slate-800">{sub.username}</span>
                                <button onClick={() => copyText(sub.username, "user")} className="text-slate-400 hover:text-slate-700">
                                    {copiedField === "user" ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                                </button>
                            </div>
                        </div>
                        <div className="px-6 py-3.5 flex items-center justify-between text-xs">
                            <span className="text-slate-500 font-medium">Password</span>
                            <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-slate-800">
                                    {showPassword ? (sub.pppoe_password || sub.username || "—") : "••••••••"}
                                </span>
                                <button onClick={() => setShowPassword(!showPassword)} className="text-slate-400 hover:text-slate-700">
                                    {showPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                                </button>
                                <button onClick={() => copyText(sub.pppoe_password || sub.username, "pass")} className="text-slate-400 hover:text-slate-700">
                                    {copiedField === "pass" ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {activeTab === "payments" && (
                <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                    {payments.length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-500">No payments recorded for this subscriber yet.</div>
                    ) : (
                        <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 text-slate-400 uppercase font-bold">
                                <tr>
                                    <th className="px-5 py-3">Receipt</th>
                                    <th className="px-5 py-3">Amount</th>
                                    <th className="px-5 py-3">Status</th>
                                    <th className="px-5 py-3">Date</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {payments.map((p) => (
                                    <tr key={p.id}>
                                        <td className="px-5 py-3 font-mono font-bold text-blue-600">{p.mpesa_receipt_number || p.checkout_request_id || "—"}</td>
                                        <td className="px-5 py-3 font-bold text-slate-900">Ksh {Number(p.amount || 0).toLocaleString()}</td>
                                        <td className="px-5 py-3 font-semibold">{p.status}</td>
                                        <td className="px-5 py-3 text-slate-500">{formatDateTime(p.created_at)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            )}

            {activeTab === "packages" && (
                <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                    {pkgHistory.length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-500">Current plan: {sub.plan}</div>
                    ) : (
                        <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 text-slate-400 uppercase font-bold">
                                <tr>
                                    <th className="px-5 py-3">Voucher / Code</th>
                                    <th className="px-5 py-3">Package</th>
                                    <th className="px-5 py-3">Price</th>
                                    <th className="px-5 py-3">Status</th>
                                    <th className="px-5 py-3">Created</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {pkgHistory.map((h) => (
                                    <tr key={h.id}>
                                        <td className="px-5 py-3 font-mono font-bold text-slate-900">{h.code}</td>
                                        <td className="px-5 py-3 font-semibold">{h.package_name || "Hotspot Pass"}</td>
                                        <td className="px-5 py-3 font-bold">Ksh {Number(h.price || 0).toLocaleString()}</td>
                                        <td className="px-5 py-3">{h.status}</td>
                                        <td className="px-5 py-3 text-slate-500">{formatDateTime(h.created_at)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            )}

            {/* Edit Subscriber Modal */}
            {showEditModal && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
                    <form onSubmit={handleSaveEdit} className="bg-white rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                            <h3 className="text-base font-black text-slate-900">Edit Subscriber</h3>
                            <button type="button" onClick={() => setShowEditModal(false)} className="text-slate-400 hover:text-slate-700"><X size={18} /></button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            <div>
                                <label className="font-bold text-slate-600">Full Name</label>
                                <input value={editForm.full_name} onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold" />
                            </div>
                            <div>
                                <label className="font-bold text-slate-600">Username / Voucher</label>
                                <input value={editForm.username} onChange={(e) => setEditForm({ ...editForm, username: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold" />
                            </div>
                            <div>
                                <label className="font-bold text-slate-600">Phone</label>
                                <input value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold" />
                            </div>
                            <div>
                                <label className="font-bold text-slate-600">Plan</label>
                                <input value={editForm.plan} onChange={(e) => setEditForm({ ...editForm, plan: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold" />
                            </div>
                            <div>
                                <label className="font-bold text-slate-600">Password</label>
                                <input value={editForm.pppoe_password} onChange={(e) => setEditForm({ ...editForm, pppoe_password: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold" />
                            </div>
                            <div>
                                <label className="font-bold text-slate-600">Status</label>
                                <select value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold">
                                    <option value="Active">Active</option>
                                    <option value="Paused">Paused</option>
                                    <option value="Expired">Expired</option>
                                    <option value="Blocked">Blocked</option>
                                </select>
                            </div>
                            <div>
                                <label className="font-bold text-slate-600">MAC Address</label>
                                <input value={editForm.mac_address} onChange={(e) => setEditForm({ ...editForm, mac_address: e.target.value })} placeholder="AA:BB:CC:DD:EE:FF" className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
                            </div>
                            <div>
                                <label className="font-bold text-slate-600">Router</label>
                                <select value={editForm.router_id} onChange={(e) => setEditForm({ ...editForm, router_id: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold">
                                    <option value="">Default</option>
                                    {routers.map((r) => (
                                        <option key={r.id} value={r.id}>{r.name}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        <div className="flex justify-end gap-2 pt-2">
                            <button type="button" onClick={() => setShowEditModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold">Cancel</button>
                            <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold flex items-center gap-1.5">
                                {saving && <Loader2 size={13} className="animate-spin" />} Save changes
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* Change Expiry Modal */}
            {showExpiryModal && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
                    <form onSubmit={handleSaveExpiry} className="bg-white rounded-2xl w-full max-w-sm p-6 space-y-4 shadow-2xl">
                        <div className="flex items-center justify-between">
                            <h3 className="text-base font-black text-slate-900">Change Expiry</h3>
                            <button type="button" onClick={() => setShowExpiryModal(false)} className="text-slate-400 hover:text-slate-700"><X size={18} /></button>
                        </div>
                        <input
                            type="datetime-local"
                            value={newExpiry}
                            onChange={(e) => setNewExpiry(e.target.value)}
                            required
                            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold"
                        />
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setShowExpiryModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold">Cancel</button>
                            <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">Update Expiry</button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}
