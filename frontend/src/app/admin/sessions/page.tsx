"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Loader2, Radio, RefreshCw, Search } from "lucide-react";
import { createClient } from "@/lib/supabase";
import { getClientTenantContext } from "@/utils/tenant";

export default function LiveSessionsPage() {
    const [sessions, setSessions] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [typeFilter, setTypeFilter] = useState<"all" | "pppoe" | "hotspot">("all");
    const [search, setSearch] = useState("");

    const fetchSessions = useCallback(async () => {
        setLoading(true);
        try {
            const supabase = createClient();
            const { isSuperAdmin, ispId } = await getClientTenantContext(supabase);
            const url = isSuperAdmin
                ? "/api/subscribers"
                : `/api/subscribers?isp_id=${encodeURIComponent(ispId || "")}`;
            const res = await fetch(url);
            if (res.ok) {
                const json = await res.json();
                const allSubs = json.subscribers || [];
                setSessions(allSubs.filter((s: any) => Boolean(s.is_online)));
            }
        } catch (err) {
            console.error("Failed to fetch live sessions:", err);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchSessions();
    }, [fetchSessions]);

    const pppoeSessions = sessions.filter((s) => s.record_type !== "hotspot");
    const hotspotSessions = sessions.filter((s) => s.record_type === "hotspot");

    const filtered = sessions.filter((s) => {
        if (typeFilter === "pppoe" && s.record_type === "hotspot") return false;
        if (typeFilter === "hotspot" && s.record_type !== "hotspot") return false;
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return (
            String(s.username || s.full_name || "").toLowerCase().includes(q) ||
            String(s.phone || "").toLowerCase().includes(q) ||
            String(s.ip_address || "").toLowerCase().includes(q) ||
            String(s.mac_address || "").toLowerCase().includes(q) ||
            String(s.router_name || "").toLowerCase().includes(q)
        );
    });

    return (
        <div className="space-y-6 font-sans pb-10">
            {/* Breadcrumb & Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                        <Link href="/admin/users" className="hover:text-slate-900 flex items-center gap-1 font-medium">
                            <ArrowLeft size={13} /> Users
                        </Link>
                        <span>/</span>
                        <span className="font-bold text-slate-800">Active users</span>
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                        Currently <span className="text-orange-500">online.</span>
                    </h1>
                </div>
                <button
                    onClick={fetchSessions}
                    className="w-fit flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                >
                    <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh Sessions
                </button>
            </div>

            {/* 4-KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 bg-white rounded-2xl border border-slate-200 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 shadow-xs">
                <div className="p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">ONLINE</p>
                    <p className="text-2xl font-black text-slate-900 mt-1">{sessions.length}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">currently connected</p>
                </div>
                <div className="p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">PPPOE SESSIONS</p>
                    <p className="text-2xl font-black text-slate-900 mt-1">{pppoeSessions.length}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">active fiber / PPPoE</p>
                </div>
                <div className="p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">HOTSPOT SESSIONS</p>
                    <p className="text-2xl font-black text-slate-900 mt-1">{hotspotSessions.length}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">active WiFi passes</p>
                </div>
                <div className="p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">SESSION HEALTH</p>
                    <p className="text-2xl font-black text-emerald-600 mt-1">{sessions.length > 0 ? "Active" : "Standby"}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">across connected NAS</p>
                </div>
            </div>

            {/* Filter Pills & Search */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 bg-white p-1 rounded-full border border-slate-200 w-fit">
                    <button
                        onClick={() => setTypeFilter("all")}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition ${typeFilter === "all" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
                    >
                        All <span className="opacity-70 ml-1">{sessions.length}</span>
                    </button>
                    <button
                        onClick={() => setTypeFilter("pppoe")}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition ${typeFilter === "pppoe" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
                    >
                        PPPoE <span className="opacity-70 ml-1">{pppoeSessions.length}</span>
                    </button>
                    <button
                        onClick={() => setTypeFilter("hotspot")}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition ${typeFilter === "hotspot" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
                    >
                        Hotspot <span className="opacity-70 ml-1">{hotspotSessions.length}</span>
                    </button>
                </div>

                <div className="relative w-full sm:w-80">
                    <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search name, phone, username, IP..."
                        className="w-full pl-9 pr-4 py-2 rounded-full bg-white border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                    />
                </div>
            </div>

            {/* Active Sessions Table / Empty State */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                {loading ? (
                    <div className="py-16 flex items-center justify-center">
                        <Loader2 className="h-7 w-7 animate-spin text-orange-500" />
                    </div>
                ) : filtered.length === 0 ? (
                    <div className="py-16 text-center space-y-2">
                        <Radio className="w-8 h-8 mx-auto text-slate-300" />
                        <p className="text-xs font-semibold text-slate-500">No subscribers are online right now.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50/70 text-slate-400 text-[11px] uppercase tracking-wider font-bold border-b border-slate-100">
                                <tr>
                                    <th className="px-5 py-3.5">Subscriber</th>
                                    <th className="px-5 py-3.5">Type</th>
                                    <th className="px-5 py-3.5">Plan</th>
                                    <th className="px-5 py-3.5">NAS / Router</th>
                                    <th className="px-5 py-3.5">IP / MAC</th>
                                    <th className="px-5 py-3.5">Expires</th>
                                    <th className="px-5 py-3.5 text-right">Details</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {filtered.map((s) => (
                                    <tr key={s.id} className="hover:bg-slate-50/60">
                                        <td className="px-5 py-3.5">
                                            <div className="flex items-center gap-2">
                                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                                                <div>
                                                    <p className="font-bold text-slate-900">{s.username || s.full_name}</p>
                                                    <p className="text-[11px] text-slate-400">{s.phone}</p>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-5 py-3.5 uppercase font-bold text-[11px] text-slate-600">
                                            {s.record_type === "hotspot" ? "Hotspot" : "PPPoE"}
                                        </td>
                                        <td className="px-5 py-3.5 font-semibold text-slate-800">{s.plan}</td>
                                        <td className="px-5 py-3.5 text-slate-600">{s.router_name || "—"}</td>
                                        <td className="px-5 py-3.5 font-mono text-[11px] text-slate-600">
                                            {s.ip_address || s.mac_address || "Dynamic"}
                                        </td>
                                        <td className="px-5 py-3.5 text-slate-600">
                                            {s.expiry_date ? new Date(s.expiry_date).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "Unlimited"}
                                        </td>
                                        <td className="px-5 py-3.5 text-right">
                                            <Link
                                                href={`/admin/users/${encodeURIComponent(s.id)}`}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-orange-500 hover:text-white text-slate-700 font-bold transition"
                                            >
                                                Inspect <ExternalLink size={11} />
                                            </Link>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
