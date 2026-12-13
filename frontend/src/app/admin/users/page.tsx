"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
    Search,
    UserPlus,
    Mail,
    Phone,
    Shield,
    Trash2,
    Edit2,
    X,
    Check,
    Loader2,
    MapPin,
    CreditCard,
    User,
    ExternalLink,
    RefreshCw,
    Upload,
    Download,
    Gift,
} from "lucide-react";
import { createClient } from "@/lib/supabase";
import { getClientTenantContext } from "@/utils/tenant";

interface Subscriber {
    id: string;
    full_name?: string;
    username?: string;
    email?: string;
    phone?: string;
    plan?: string;
    status?: string;
    address?: string;
    id_number?: string;
    created_at?: string;
    expiry_date?: string | null;
    last_online?: string | null;
    is_online?: boolean;
    record_type?: string;
    mac_address?: string | null;
    router_name?: string;
    [key: string]: any;
}

const EMPTY_FORM: Omit<Subscriber, "id"> = {
    full_name: "",
    email: "",
    phone: "",
    plan: "Home 10 Mbps",
    status: "Active",
    username: "",
    address: "",
    id_number: "",
    connection_type: "pppoe",
    pppoe_password: "",
    expiry_date: "",
};

const AVATAR_COLORS = [
    "bg-teal-600",
    "bg-indigo-600",
    "bg-emerald-600",
    "bg-amber-600",
    "bg-rose-600",
    "bg-sky-600",
    "bg-violet-600",
];

function getAvatarColor(seed: string) {
    let hash = 0;
    for (let i = 0; i < seed.length; i++) hash = seed.charCodeAt(i) + ((hash << 5) - hash);
    return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function formatExpiry(expiry?: string | null) {
    if (!expiry) return { label: "No expiry", sub: "Unlimited / manual", tone: "text-slate-500" };
    const exp = new Date(expiry);
    if (isNaN(exp.getTime())) return { label: "—", sub: "", tone: "text-slate-400" };
    const now = new Date();
    const diffMs = exp.getTime() - now.getTime();
    const dateStr = exp.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    const timeStr = exp.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });

    if (diffMs <= 0) {
        return { label: "Expired", sub: `${dateStr}, ${timeStr}`, tone: "text-rose-600 font-bold" };
    }
    const totalMins = Math.max(1, Math.round(diffMs / 60000));
    if (totalMins < 60) {
        return { label: `In ${totalMins} min${totalMins === 1 ? "" : "s"}`, sub: `${dateStr}, ${timeStr}`, tone: "text-amber-600 font-bold" };
    }
    const totalHours = Math.round(totalMins / 60);
    if (totalHours < 48) {
        const hrs = Math.floor(totalMins / 60);
        const mins = totalMins % 60;
        const hrsLabel = mins > 0 && hrs < 12 ? `In ${hrs}h ${mins}m` : `In ${totalHours} hr${totalHours === 1 ? "" : "s"}`;
        return {
            label: hrsLabel,
            sub: `${dateStr}, ${timeStr}`,
            tone: totalHours <= 12 ? "text-amber-600 font-bold" : "text-slate-800 font-semibold",
        };
    }
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
    if (diffDays <= 7) {
        return { label: `In ${diffDays} day${diffDays === 1 ? "" : "s"}`, sub: `${dateStr}, ${timeStr}`, tone: "text-slate-800 font-semibold" };
    }
    return { label: dateStr, sub: timeStr, tone: "text-slate-700 font-medium" };
}

function formatLastOnline(last?: string | null) {
    if (!last) return "Never";
    const dt = new Date(last);
    if (isNaN(dt.getTime())) return "—";
    const now = new Date();
    if (dt.toDateString() === now.toDateString()) {
        return `Today ${dt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
    }
    return dt.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export default function SubscribersPage() {
    const [users, setUsers] = useState<Subscriber[]>([]);
    const [searchTerm, setSearchTerm] = useState("");
    const [editingUser, setEditingUser] = useState<Subscriber | null>(null);
    const [loading, setLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [isSaving, setIsSaving] = useState(false);

    // Add New Subscriber state
    const [showAddModal, setShowAddModal] = useState(false);
    const [newSub, setNewSub] = useState<Omit<Subscriber, "id">>(EMPTY_FORM);
    const [isAdding, setIsAdding] = useState(false);
    const [addError, setAddError] = useState<string | null>(null);
    const [successMsg, setSuccessMsg] = useState<string | null>(null);
    const [isSuperAdmin, setIsSuperAdmin] = useState(false);
    const [typeFilter, setTypeFilter] = useState<"all" | "hotspot" | "pppoe">("all");
    const [showCsvModal, setShowCsvModal] = useState(false);
    const [csvRows, setCsvRows] = useState<any[]>([]);
    const [csvImporting, setCsvImporting] = useState(false);
    const [csvProgress, setCsvProgress] = useState<{ done: number; total: number } | null>(null);
    const [csvError, setCsvError] = useState<string | null>(null);
    const [showCompensateModal, setShowCompensateModal] = useState(false);
    const [compDays, setCompDays] = useState(1);
    const [compensating, setCompensating] = useState(false);

    const handleDownloadSampleCsv = () => {
        const sample = [
            "name,first_name,last_name,email,phone,account_number,type,package,nas,expiry,password,comment",
            "john.doe,John,Doe,john@example.com,+254700000000,A-1024,PPPOE,Home-10M,mikrotik-01,2027-01-31 23:59,changeme!,Imported from legacy system",
        ].join("\n");
        const link = document.createElement("a");
        link.href = "data:text/csv;charset=utf-8," + encodeURIComponent(sample);
        link.download = "subscribers_import_template.csv";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const parseCsvLine = (line: string): string[] => {
        const result: string[] = [];
        let cur = "";
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"') {
                if (inQuotes && line[i + 1] === '"') {
                    cur += '"';
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (ch === "," && !inQuotes) {
                result.push(cur.trim());
                cur = "";
            } else {
                cur += ch;
            }
        }
        result.push(cur.trim());
        return result;
    };

    const handleCsvFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setCsvError(null);
        const rawText = await file.text();
        const text = rawText.replace(/^\uFEFF/, "");
        const lines = text.split(/\r?\n/).filter((l) => l.trim());
        if (lines.length < 2) {
            setCsvError("CSV needs a header row and at least one subscriber row.");
            return;
        }
        const headers = parseCsvLine(lines[0]).map((h) => h.replace(/^\uFEFF/, "").trim().toLowerCase());
        const parsed = lines.slice(1).map((line) => {
            const cols = parseCsvLine(line);
            const obj: Record<string, string> = {};
            headers.forEach((h, idx) => {
                if (h) obj[h] = (cols[idx] || "").trim();
            });
            // Normalize flexible header aliases cleanly
            if (!obj.name && obj.username) obj.name = obj.username;
            if (!obj.phone && (obj.mobile || obj.phone_number)) obj.phone = obj.mobile || obj.phone_number;
            if (!obj.package && obj.plan) obj.package = obj.plan;
            if (!obj.nas && obj.router) obj.nas = obj.router;
            if (!obj.expiry && obj.expiry_date) obj.expiry = obj.expiry_date;
            if (!obj.password && obj.pppoe_password) obj.password = obj.pppoe_password;
            return obj;
        });
        setCsvRows(parsed);
    };

    const resolveTenant = useCallback(async () => {
        const supabase = createClient();
        const { isSuperAdmin: superAdminFlag, ispId } = await getClientTenantContext(supabase);
        const storedIspId = typeof window !== "undefined" ? localStorage.getItem("impersonate_isp_id") : null;
        return {
            isSuperAdmin: superAdminFlag && !storedIspId,
            ispId: storedIspId || ispId || null,
        };
    }, []);

    const handleImportCsv = async () => {
        if (csvRows.length === 0) return;
        setCsvImporting(true);
        setCsvError(null);
        setCsvProgress({ done: 0, total: csvRows.length });
        try {
            const { ispId: targetIspId } = await resolveTenant();

            const CHUNK_SIZE = 15;
            let importedTotal = 0;
            let failedTotal = 0;

            for (let i = 0; i < csvRows.length; i += CHUNK_SIZE) {
                const chunk = csvRows.slice(i, i + CHUNK_SIZE);
                const res = await fetch("/api/subscribers", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ isp_id: targetIspId || undefined, subscribers: chunk }),
                });
                const json = await res.json();
                if (!res.ok) throw new Error(json.error || "CSV import failed");
                importedTotal += Number(json.imported ?? chunk.length);
                failedTotal += Number(json.failed ?? 0);
                setCsvProgress({ done: Math.min(i + chunk.length, csvRows.length), total: csvRows.length });
            }

            setShowCsvModal(false);
            setCsvRows([]);
            setCsvProgress(null);
            setSuccessMsg(
                `Imported ${importedTotal} subscriber(s)${failedTotal ? ` (${failedTotal} skipped)` : ""}.`
            );
            await fetchUsers();
        } catch (err: any) {
            setCsvError(err.message || "Failed to import CSV");
        } finally {
            setCsvImporting(false);
        }
    };

    const handleCompensateAll = async (e: React.FormEvent) => {
        e.preventDefault();
        setCompensating(true);
        try {
            const { ispId } = await resolveTenant();
            const res = await fetch("/api/subscribers", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "compensate", isp_id: ispId, days: compDays }),
            });
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || "Compensation failed");
            setShowCompensateModal(false);
            setSuccessMsg(json.message || `Compensated active subscribers by +${compDays} day(s).`);
            await fetchUsers();
        } catch (err: any) {
            alert(err.message || "Compensation failed");
        } finally {
            setCompensating(false);
        }
    };

    // Fetch via server route (bypasses RLS)
    const fetchUsers = useCallback(async () => {
        setLoading(true);
        setErrorMsg(null);
        try {
            const { isSuperAdmin: superAdminMode, ispId: targetIspId } = await resolveTenant();
            setIsSuperAdmin(superAdminMode);

            const queryUrl = superAdminMode
                ? "/api/subscribers?mode=superadmin"
                : `/api/subscribers?isp_id=${encodeURIComponent(targetIspId || "")}`;

            const res = await fetch(queryUrl);
            const json = await res.json();

            if (!res.ok) {
                setErrorMsg(json.error || "Failed to load subscribers");
                setUsers([]);
            } else {
                setUsers(json.subscribers || []);
            }
        } catch (err: any) {
            console.error("Fetch users exception:", err);
            setErrorMsg("Network error loading subscribers");
            setUsers([]);
        } finally {
            setLoading(false);
        }
    }, [resolveTenant]);

    useEffect(() => {
        fetchUsers();
    }, [fetchUsers]);

    // Flash success messages then clear
    useEffect(() => {
        if (successMsg) {
            const t = setTimeout(() => setSuccessMsg(null), 4000);
            return () => clearTimeout(t);
        }
    }, [successMsg]);

    // ─── Add New Subscriber ────────────────────────────────────────────
    const handleAddSubscriber = async (e: React.FormEvent) => {
        e.preventDefault();
        setAddError(null);

        if (!newSub.full_name?.trim()) {
            setAddError("Full name is required.");
            return;
        }
        if (!newSub.phone?.trim()) {
            setAddError("Phone number is required.");
            return;
        }

        setIsAdding(true);
        try {
            const { ispId } = await resolveTenant();
            const res = await fetch("/api/subscribers", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ...newSub, isp_id: ispId || undefined }),
            });

            const json = await res.json();

            if (!res.ok) {
                setAddError(json.error || "Failed to create subscriber");
                return;
            }

            // Add to top of local state for instant feedback
            if (json.subscriber) {
                setUsers((prev) => [json.subscriber, ...prev]);
            } else {
                await fetchUsers(); // fallback full refetch
            }

            setSuccessMsg(`✅ ${newSub.full_name} added successfully!`);
            setNewSub(EMPTY_FORM);
            setShowAddModal(false);
        } catch (err: any) {
            setAddError("Network error: " + (err.message || "please try again"));
        } finally {
            setIsAdding(false);
        }
    };

    // ─── Toggle Status ─────────────────────────────────────────────────
    const handleToggleStatus = async (user: Subscriber) => {
        const newStatus = user.status?.toLowerCase() === "active" ? "Inactive" : "Active";

        try {
            const res = await fetch("/api/subscribers", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: user.id, status: newStatus }),
            });

            const json = await res.json();
            if (!res.ok) throw new Error(json.error);

            setUsers(users.map(u => u.id === user.id ? { ...u, status: newStatus } : u));
        } catch (err: any) {
            alert("Failed to update status: " + err.message);
        }
    };

    // ─── Delete Subscriber ─────────────────────────────────────────────
    const handleDelete = async (userId: string) => {
        if (!window.confirm("Are you sure you want to delete this subscriber? This action cannot be undone.")) return;

        try {
            const res = await fetch(`/api/subscribers?id=${encodeURIComponent(userId)}`, {
                method: "DELETE",
            });

            const json = await res.json();
            if (!res.ok) throw new Error(json.error);

            setUsers(users.filter(u => u.id !== userId));
            setSuccessMsg("Subscriber deleted successfully.");
        } catch (err: any) {
            alert("Failed to delete subscriber: " + err.message);
        }
    };

    // ─── Edit / Save ───────────────────────────────────────────────────
    const handleSaveEdit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingUser) return;

        setIsSaving(true);
        try {
            const res = await fetch("/api/subscribers", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    id: editingUser.id,
                    full_name: editingUser.full_name,
                    phone: editingUser.phone,
                    plan: editingUser.plan,
                    status: editingUser.status,
                }),
            });

            const json = await res.json();
            if (!res.ok) throw new Error(json.error);

            setUsers(users.map(u => u.id === editingUser.id ? { ...u, ...editingUser } : u));
            setEditingUser(null);
            setSuccessMsg("Subscriber updated successfully.");
        } catch (err: any) {
            alert("Failed to save changes: " + err.message);
        } finally {
            setIsSaving(false);
        }
    };

    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const inSevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const onlineCount = users.filter((u) => u.is_online).length;
    const expiringSoonCount = users.filter((u) => {
        if (!u.expiry_date) return false;
        const exp = new Date(u.expiry_date);
        return exp > now && exp <= inSevenDays;
    }).length;
    const newThisWeekCount = users.filter((u) => u.created_at && new Date(u.created_at) >= weekAgo).length;
    const atRiskCount = users.filter((u) => {
        if (String(u.status || "").toLowerCase() === "expired") return true;
        if (u.last_online && new Date(u.last_online) < monthAgo) return true;
        return false;
    }).length;
    const hotspotCount = users.filter((u) => u.record_type === "hotspot").length;
    const pppoeCount = users.filter((u) => u.record_type !== "hotspot" && u.record_type !== "isp").length;

    const filteredUsers = users.filter(user => {
        if (!user) return false;
        if (!isSuperAdmin && typeFilter !== "all") {
            if (typeFilter === "hotspot" && user.record_type !== "hotspot") return false;
            if (typeFilter === "pppoe" && user.record_type === "hotspot") return false;
        }
        const q = searchTerm.toLowerCase();
        if (!q) return true;
        return (
            (user.full_name || "").toLowerCase().includes(q) ||
            (user.username || "").toLowerCase().includes(q) ||
            (user.email || "").toLowerCase().includes(q) ||
            (user.phone || "").toLowerCase().includes(q) ||
            (user.mac_address || "").toLowerCase().includes(q) ||
            (user.plan || "").toLowerCase().includes(q)
        );
    });

    return (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Error Message Overlay */}
            {errorMsg && (
                <div className="bg-rose-50 border-l-4 border-rose-500 p-4 rounded-r-xl shadow-sm animate-in slide-in-from-top-4 duration-300">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <Shield className="text-rose-500" size={20} />
                            <div>
                                <p className="text-sm font-black text-rose-800 uppercase tracking-wider">Database Error Detected</p>
                                <p className="text-xs text-rose-600 font-medium mt-0.5">{errorMsg}</p>
                            </div>
                        </div>
                        <button
                            onClick={() => window.location.reload()}
                            className="px-3 py-1 bg-rose-100 hover:bg-rose-200 text-rose-700 text-[10px] font-black uppercase rounded-lg transition-colors"
                        >
                            Retry Connection
                        </button>
                    </div>
                </div>
            )}

            {/* Success Banner */}
            {successMsg && (
                <div className="bg-emerald-50 border-l-4 border-emerald-500 p-4 rounded-r-xl shadow-sm animate-in slide-in-from-top-4 duration-300">
                    <div className="flex items-center gap-3">
                        <Check className="text-emerald-500" size={20} />
                        <p className="text-sm font-bold text-emerald-800">{successMsg}</p>
                    </div>
                </div>
            )}

            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                    <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
                        {isSuperAdmin ? "Registered ISPs" : "Subscribers"}
                    </h2>
                    <p className="text-slate-500 text-sm">
                        {isSuperAdmin
                            ? "All ISPs registered to use your platform."
                            : "Hotspot and PPPoE users connected to your network."}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        onClick={fetchUsers}
                        className="p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
                        title="Refresh Subscribers"
                    >
                        <RefreshCw size={16} />
                    </button>
                    {!isSuperAdmin && (
                        <>
                            <button
                                onClick={() => setShowCompensateModal(true)}
                                className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                            >
                                <Gift size={15} /> Compensate
                            </button>
                            <button
                                onClick={() => {
                                    setCsvRows([]);
                                    setShowCsvModal(true);
                                }}
                                className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                            >
                                <Upload size={15} /> Import CSV
                            </button>
                        </>
                    )}
                    <button
                        id="btn-add-subscriber"
                        onClick={() => {
                            setNewSub(EMPTY_FORM);
                            setAddError(null);
                            setShowAddModal(true);
                        }}
                        className="flex items-center gap-2 px-5 py-2.5 bg-orange-500 text-white rounded-full font-bold text-sm hover:bg-orange-600 transition-all shadow-md shadow-orange-500/20 active:scale-95"
                    >
                        <UserPlus size={18} />
                        {isSuperAdmin ? "Add ISP" : "Add subscriber"}
                    </button>
                </div>
            </div>

            {/* 5-KPI Summary Strip (for ISP Owners) */}
            {!isSuperAdmin && (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 bg-white rounded-2xl border border-slate-200 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 shadow-xs">
                    <div className="p-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">ALL USERS</p>
                        <p className="text-2xl font-black text-slate-900 mt-1">{users.length}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">across your network</p>
                    </div>
                    <div className="p-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">EXPIRING IN 7 DAYS</p>
                        <p className="text-2xl font-black text-slate-900 mt-1">{expiringSoonCount}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">ending in the next week</p>
                    </div>
                    <div className="p-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">ONLINE</p>
                        <p className="text-2xl font-black text-emerald-600 mt-1">{onlineCount}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                            {users.length ? Math.round((onlineCount / users.length) * 100) : 0}% connected right now
                        </p>
                    </div>
                    <div className="p-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">NEW THIS WEEK</p>
                        <p className="text-2xl font-black text-slate-900 mt-1">{newThisWeekCount}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">joined in last 7 days</p>
                    </div>
                    <div className="p-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">AT RISK</p>
                        <p className="text-2xl font-black text-blue-600 mt-1">{atRiskCount}</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">expired or inactive</p>
                    </div>
                </div>
            )}

            {/* Toolbar: Filter Pills + Search */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                {!isSuperAdmin && (
                    <div className="flex items-center gap-1.5 bg-white p-1 rounded-full border border-slate-200 w-fit">
                        <button
                            onClick={() => setTypeFilter("all")}
                            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition ${typeFilter === "all" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
                        >
                            All <span className="opacity-70 ml-1">{users.length}</span>
                        </button>
                        <button
                            onClick={() => setTypeFilter("hotspot")}
                            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition ${typeFilter === "hotspot" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
                        >
                            Hotspot <span className="opacity-70 ml-1">{hotspotCount}</span>
                        </button>
                        <button
                            onClick={() => setTypeFilter("pppoe")}
                            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition ${typeFilter === "pppoe" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
                        >
                            PPPoE <span className="opacity-70 ml-1">{pppoeCount}</span>
                        </button>
                    </div>
                )}
                <div className="relative flex-1 max-w-md">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input
                        type="text"
                        placeholder="Search name, phone, voucher, MAC..."
                        className="w-full pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-full text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition-all"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
            </div>

            {/* Users Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead className="bg-slate-50/70 text-slate-400 text-[11px] uppercase tracking-wider font-bold border-b border-slate-100">
                            <tr>
                                <th className="px-5 py-3.5">{isSuperAdmin ? "ISP / Company" : "Subscriber"}</th>
                                <th className="px-5 py-3.5">Phone &amp; Email</th>
                                <th className="px-5 py-3.5">Plan</th>
                                <th className="px-5 py-3.5">{isSuperAdmin ? "Status" : "Expiry"}</th>
                                {!isSuperAdmin && <th className="px-5 py-3.5">Last Online</th>}
                                {!isSuperAdmin && <th className="px-5 py-3.5">NAS</th>}
                                <th className="px-5 py-3.5 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                            {loading ? (
                                [1, 2, 3].map(i => (
                                    <tr key={i} className="animate-pulse">
                                        <td colSpan={6} className="px-6 py-6 h-14 bg-slate-50/20"></td>
                                    </tr>
                                ))
                            ) : filteredUsers.length > 0 ? (
                                filteredUsers.map((user) => {
                                    const exp = formatExpiry(user.expiry_date);
                                    const displayName = user.username || user.full_name || "Subscriber";
                                    const initials = displayName.slice(0, 2).toUpperCase();
                                    return (
                                        <tr key={user.id} className="hover:bg-slate-50/70 transition-colors group">
                                            <td className="px-5 py-3.5">
                                                <div className="flex items-center gap-3">
                                                    <div className={`w-8 h-8 rounded-full ${getAvatarColor(displayName)} flex items-center justify-center text-white font-bold text-[11px] shrink-0`}>
                                                        {initials}
                                                    </div>
                                                    <div>
                                                        {isSuperAdmin ? (
                                                            <p className="font-bold text-slate-900">{user.full_name || "Unnamed ISP"}</p>
                                                        ) : (
                                                            <Link
                                                                href={`/admin/users/${encodeURIComponent(user.id)}`}
                                                                className="font-bold text-slate-900 hover:text-blue-600 transition-colors"
                                                            >
                                                                {displayName}
                                                            </Link>
                                                        )}
                                                        {!isSuperAdmin && user.full_name && user.full_name !== displayName && (
                                                            <p className="text-[11px] text-slate-400">{user.full_name}</p>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-5 py-3.5 text-slate-700 font-medium">
                                                <div>{user.phone || "N/A"}</div>
                                                {user.email && <div className="text-[11px] text-slate-400">{user.email}</div>}
                                            </td>
                                            <td className="px-5 py-3.5">
                                                <span className="font-bold text-slate-800 uppercase">{user.plan || "Standard"}</span>
                                                {!isSuperAdmin && (
                                                    <span className="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 uppercase">
                                                        {user.record_type === "hotspot" ? "Hotspot" : "PPPoE"}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-5 py-3.5">
                                                {isSuperAdmin ? (
                                                    <button
                                                        onClick={() => handleToggleStatus(user)}
                                                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${user.status?.toLowerCase() === "active"
                                                            ? "bg-emerald-50 text-emerald-600 border-emerald-100"
                                                            : "bg-rose-50 text-rose-600 border-rose-100"
                                                        }`}
                                                    >
                                                        {user.status || "Inactive"}
                                                    </button>
                                                ) : (
                                                    <div>
                                                        <div className={exp.tone}>{exp.label}</div>
                                                        {exp.sub && <div className="text-[11px] text-slate-400">{exp.sub}</div>}
                                                    </div>
                                                )}
                                            </td>
                                            {!isSuperAdmin && (
                                                <td className="px-5 py-3.5">
                                                    {user.is_online ? (
                                                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                            Online
                                                        </span>
                                                    ) : (
                                                        <span className="text-slate-500 font-medium">
                                                            {formatLastOnline(user.last_online)}
                                                        </span>
                                                    )}
                                                </td>
                                            )}
                                            {!isSuperAdmin && (
                                                <td className="px-5 py-3.5 text-slate-600 font-medium">
                                                    {user.router_name || "—"}
                                                </td>
                                            )}
                                            <td className="px-5 py-3.5 text-right">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    {!isSuperAdmin && (
                                                        <Link
                                                            href={`/admin/users/${encodeURIComponent(user.id)}`}
                                                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-600 text-slate-700 hover:text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors"
                                                            title="View Details & Edit"
                                                        >
                                                            Details <ExternalLink size={11} />
                                                        </Link>
                                                    )}
                                                    <button
                                                        onClick={() => setEditingUser(user)}
                                                        className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-blue-600 transition-all"
                                                        title="Quick Edit"
                                                    >
                                                        <Edit2 size={14} />
                                                    </button>
                                                    <button
                                                        onClick={() => handleDelete(user.id)}
                                                        className="p-1.5 hover:bg-rose-50 rounded-lg text-slate-400 hover:text-red-500 transition-all"
                                                        title="Delete"
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            ) : (
                                <tr>
                                    <td colSpan={7} className="px-6 py-16 text-center space-y-3">
                                        <p className="text-slate-500 font-semibold">No subscribers yet.</p>
                                        {!isSuperAdmin && (
                                            <div className="flex items-center justify-center gap-2">
                                                <button
                                                    onClick={() => { setNewSub(EMPTY_FORM); setShowAddModal(true); }}
                                                    className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                                                >
                                                    Add subscriber
                                                </button>
                                                <button
                                                    onClick={() => { setCsvRows([]); setShowCsvModal(true); }}
                                                    className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                                                >
                                                    Import CSV
                                                </button>
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
                <div className="p-6 bg-slate-50/50 border-t border-slate-100 flex items-center justify-between text-sm">
                    <p className="text-slate-500 font-medium">Showing <span className="text-slate-900 font-bold">{filteredUsers.length}</span> of {users.length} total subscribers</p>
                    <div className="flex items-center gap-2">
                        <button disabled className="px-4 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-400 text-xs font-bold disabled:opacity-50">Previous</button>
                        <button disabled className="px-4 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-400 text-xs font-bold disabled:opacity-50">Next</button>
                    </div>
                </div>
            </div>

            {/* ═══════════ ADD NEW SUBSCRIBER MODAL ═══════════ */}
            {showAddModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200">
                        {/* Header */}
                        <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-5 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                                    <UserPlus size={20} className="text-white" />
                                </div>
                                <div>
                                    <h3 className="font-extrabold text-white text-lg">Add New Subscriber</h3>
                                    <p className="text-blue-100 text-xs">Fill in the details to register a new subscriber</p>
                                </div>
                            </div>
                            <button onClick={() => setShowAddModal(false)} className="p-2 hover:bg-white/20 rounded-xl text-white/80 hover:text-white transition-all">
                                <X size={20} />
                            </button>
                        </div>

                        {/* Error inside modal */}
                        {addError && (
                            <div className="mx-6 mt-4 bg-rose-50 border border-rose-200 text-rose-700 text-sm font-semibold p-3 rounded-xl flex items-center gap-2">
                                <Shield size={16} className="text-rose-500 shrink-0" />
                                {addError}
                            </div>
                        )}

                        {/* Form */}
                        <form onSubmit={handleAddSubscriber} className="p-6 space-y-4">
                            {/* Full Name */}
                            <div>
                                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                                    <User size={12} /> Full Name <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    id="input-add-name"
                                    type="text"
                                    required
                                    placeholder="e.g. John Kamau"
                                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-300 transition-all"
                                    value={newSub.full_name || ""}
                                    onChange={(e) => setNewSub({ ...newSub, full_name: e.target.value })}
                                />
                            </div>

                            {/* Phone & Email row */}
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                                        <Phone size={12} /> Phone <span className="text-rose-500">*</span>
                                    </label>
                                    <input
                                        id="input-add-phone"
                                        type="tel"
                                        required
                                        placeholder="0712345678"
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-300 transition-all"
                                        value={newSub.phone || ""}
                                        onChange={(e) => setNewSub({ ...newSub, phone: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                                        <Mail size={12} /> Email
                                    </label>
                                    <input
                                        id="input-add-email"
                                        type="email"
                                        placeholder="john@example.com"
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-300 transition-all"
                                        value={newSub.email || ""}
                                        onChange={(e) => setNewSub({ ...newSub, email: e.target.value })}
                                    />
                                </div>
                            </div>

                            {/* ID Number & Address row */}
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                                        <CreditCard size={12} /> ID Number
                                    </label>
                                    <input
                                        id="input-add-id-number"
                                        type="text"
                                        placeholder="National ID"
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-300 transition-all"
                                        value={newSub.id_number || ""}
                                        onChange={(e) => setNewSub({ ...newSub, id_number: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                                        <MapPin size={12} /> Address / Location
                                    </label>
                                    <input
                                        id="input-add-address"
                                        type="text"
                                        placeholder="Estate, Town"
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-300 transition-all"
                                        value={newSub.address || ""}
                                        onChange={(e) => setNewSub({ ...newSub, address: e.target.value })}
                                    />
                                </div>
                            </div>

                            {/* Connection Type, Username & Password (PPPoE / Hotspot) */}
                            <div className="grid grid-cols-3 gap-3">
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Type</label>
                                    <select
                                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                        value={newSub.connection_type || "pppoe"}
                                        onChange={(e) => setNewSub({ ...newSub, connection_type: e.target.value })}
                                    >
                                        <option value="pppoe">PPPoE</option>
                                        <option value="hotspot">Hotspot</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Username</label>
                                    <input
                                        type="text"
                                        placeholder="e.g. john_pppoe"
                                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                        value={newSub.username || ""}
                                        onChange={(e) => setNewSub({ ...newSub, username: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Password</label>
                                    <input
                                        type="text"
                                        placeholder="PPPoE secret"
                                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                        value={newSub.pppoe_password || ""}
                                        onChange={(e) => setNewSub({ ...newSub, pppoe_password: e.target.value })}
                                    />
                                </div>
                            </div>

                            {/* Plan & Expiry row */}
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Internet Plan</label>
                                    <input
                                        id="select-add-plan"
                                        type="text"
                                        placeholder="e.g. Home 10 Mbps"
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-300 transition-all"
                                        value={newSub.plan || ""}
                                        onChange={(e) => setNewSub({ ...newSub, plan: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Account Status</label>
                                    <select
                                        id="select-add-status"
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-300 transition-all"
                                        value={newSub.status || "Active"}
                                        onChange={(e) => setNewSub({ ...newSub, status: e.target.value })}
                                    >
                                        <option value="Active">Active</option>
                                        <option value="Inactive">Inactive</option>
                                    </select>
                                </div>
                            </div>

                            {/* Submit buttons */}
                            <div className="pt-4 flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setShowAddModal(false)}
                                    className="flex-1 px-4 py-2.5 border border-slate-200 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-50 transition-all"
                                >
                                    Cancel
                                </button>
                                <button
                                    id="btn-submit-subscriber"
                                    type="submit"
                                    disabled={isAdding}
                                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-bold hover:bg-blue-700 transition-all shadow-lg shadow-blue-500/20 disabled:opacity-50 active:scale-95"
                                >
                                    {isAdding ? <Loader2 size={18} className="animate-spin" /> : <UserPlus size={18} />}
                                    {isAdding ? "Creating..." : "Add Subscriber"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ═══════════ EDIT SUBSCRIBER MODAL ═══════════ */}
            {editingUser && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
                        <div className="bg-slate-50 px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                            <h3 className="font-extrabold text-slate-900">Edit Subscriber</h3>
                            <button onClick={() => setEditingUser(null)} className="p-2 hover:bg-white rounded-xl text-slate-400 hover:text-slate-600 transition-all">
                                <X size={20} />
                            </button>
                        </div>
                        <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Full Name</label>
                                <input
                                    type="text"
                                    required
                                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                    value={editingUser.full_name || ""}
                                    onChange={(e) => setEditingUser({ ...editingUser, full_name: e.target.value })}
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Phone Number</label>
                                <input
                                    type="text"
                                    required
                                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                    value={editingUser.phone || ""}
                                    onChange={(e) => setEditingUser({ ...editingUser, phone: e.target.value })}
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Internet Plan</label>
                                    <select
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                        value={editingUser.plan || "Basic"}
                                        onChange={(e) => setEditingUser({ ...editingUser, plan: e.target.value })}
                                    >
                                        <option value="Basic">Basic</option>
                                        <option value="Gold">Gold</option>
                                        <option value="Diamond">Diamond</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Account Status</label>
                                    <select
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                        value={editingUser.status || "Inactive"}
                                        onChange={(e) => setEditingUser({ ...editingUser, status: e.target.value })}
                                    >
                                        <option value="Active">Active</option>
                                        <option value="Inactive">Inactive</option>
                                    </select>
                                </div>
                            </div>
                            <div className="pt-4 flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setEditingUser(null)}
                                    className="flex-1 px-4 py-2.5 border border-slate-200 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-50 transition-all"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSaving}
                                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-bold hover:bg-blue-700 transition-all shadow-lg shadow-blue-500/20 disabled:opacity-50"
                                >
                                    {isSaving ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />}
                                    Save Changes
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ═══════════ IMPORT CSV MODAL ═══════════ */}
            {showCsvModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden animate-in zoom-in-95 duration-200">
                        <div className="bg-slate-50 px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                            <div>
                                <h3 className="font-black text-slate-900 text-base">Import Subscribers from CSV</h3>
                                <p className="text-xs text-slate-500">Bulk import PPPoE or Hotspot accounts from a spreadsheet.</p>
                            </div>
                            <button onClick={() => setShowCsvModal(false)} className="p-2 hover:bg-slate-200/60 rounded-xl text-slate-500">
                                <X size={18} />
                            </button>
                        </div>
                        <div className="p-6 space-y-4 text-xs">
                            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-bold text-slate-700">Expected CSV Columns</span>
                                    <button
                                        type="button"
                                        onClick={handleDownloadSampleCsv}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 font-bold text-slate-700"
                                    >
                                        <Download size={13} /> Download Sample CSV
                                    </button>
                                </div>
                                <p className="font-mono text-[11px] text-slate-500 break-all">
                                    name,first_name,last_name,email,phone,account_number,type,package,nas,expiry,password,comment
                                </p>
                            </div>

                            <label className="block border-2 border-dashed border-slate-200 hover:border-orange-400 rounded-2xl p-6 text-center cursor-pointer transition bg-slate-50/40">
                                <Upload size={24} className="mx-auto text-slate-400 mb-2" />
                                <p className="font-bold text-slate-700">Click to choose a `.csv` file</p>
                                <p className="text-[11px] text-slate-400 mt-0.5">Supports UTF-8 comma-separated files</p>
                                <input type="file" accept=".csv,text/csv" onChange={handleCsvFileChange} className="hidden" />
                            </label>

                            {csvRows.length > 0 && (
                                <div className="border border-slate-200 rounded-xl overflow-hidden">
                                    <div className="bg-slate-50 px-3 py-2 font-bold text-slate-700 border-b border-slate-200">
                                        Preview ({csvRows.length} rows ready to import)
                                    </div>
                                    <div className="max-h-44 overflow-auto">
                                        <table className="w-full text-left text-[11px]">
                                            <thead className="bg-slate-50 text-slate-500">
                                                <tr>
                                                    <th className="px-3 py-2">Username / Name</th>
                                                    <th className="px-3 py-2">Phone</th>
                                                    <th className="px-3 py-2">Type</th>
                                                    <th className="px-3 py-2">Package</th>
                                                    <th className="px-3 py-2">NAS</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {csvRows.slice(0, 10).map((r, i) => (
                                                    <tr key={i}>
                                                        <td className="px-3 py-1.5 font-bold">
                                                            {r.name ||
                                                                r.username ||
                                                                [r.first_name, r.last_name].filter(Boolean).join(" ") ||
                                                                r.full_name ||
                                                                r.phone ||
                                                                "Subscriber"}
                                                        </td>
                                                        <td className="px-3 py-1.5">{r.phone || "—"}</td>
                                                        <td className="px-3 py-1.5 uppercase">{r.type || "PPPOE"}</td>
                                                        <td className="px-3 py-1.5">{r.package || "—"}</td>
                                                        <td className="px-3 py-1.5">{r.nas || "—"}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}

                            {csvError && (
                                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold text-xs">
                                    {csvError}
                                </div>
                            )}

                            <div className="flex justify-end gap-2 pt-2">
                                <button type="button" onClick={() => setShowCsvModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-600">
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={csvRows.length === 0 || csvImporting}
                                    onClick={handleImportCsv}
                                    className="px-5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold flex items-center gap-2 disabled:opacity-50"
                                >
                                    {csvImporting && <Loader2 size={14} className="animate-spin" />}
                                    {csvImporting && csvProgress
                                        ? `Importing ${csvProgress.done} / ${csvProgress.total}...`
                                        : `Import ${csvRows.length > 0 ? `${csvRows.length} Subscriber(s)` : ""}`}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ═══════════ COMPENSATE MODAL ═══════════ */}
            {showCompensateModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
                    <form onSubmit={handleCompensateAll} className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-6 space-y-4">
                        <div className="flex items-center justify-between">
                            <h3 className="font-black text-slate-900 text-base">Compensate Active Subscribers</h3>
                            <button type="button" onClick={() => setShowCompensateModal(false)} className="text-slate-400 hover:text-slate-700"><X size={18} /></button>
                        </div>
                        <p className="text-xs text-slate-500">Extend expiry dates for all active PPPoE &amp; Hotspot subscribers (e.g. after downtime).</p>
                        <div>
                            <label className="block text-xs font-bold text-slate-600 mb-1">Extra Days to Add</label>
                            <input
                                type="number"
                                min="1"
                                max="90"
                                value={compDays}
                                onChange={(e) => setCompDays(Number(e.target.value))}
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-bold text-sm"
                            />
                        </div>
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setShowCompensateModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold">Cancel</button>
                            <button type="submit" disabled={compensating} className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold flex items-center gap-1.5">
                                {compensating && <Loader2 size={13} className="animate-spin" />}
                                Apply +{compDays} Day(s)
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}
