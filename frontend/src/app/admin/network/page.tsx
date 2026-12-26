"use client";

import React, { useState, useEffect } from "react";
import {
    Wifi,
    Server,
    Cpu,
    Plus,
    RefreshCw,
    Signal,
    X,
    Check,
    Loader2,
    Trash2,
    MapPin,
    Link2,
    Copy,
    QrCode,
    Terminal,
    Sparkles,
    Ticket,
    Search,
    AlertCircle,
    CheckCircle2,
    Clock,
    Zap,
    Send,
    ExternalLink,
    HelpCircle,
    PhoneCall,
    Pencil,
    ToggleLeft,
    ToggleRight,
    Power,
    Key,
    Bell
} from "lucide-react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import { getClientTenantContext } from "@/utils/tenant";
import { authHeaders, fetchSetupInfo } from "@/lib/authFetch";
import { buildMikrotikHotspotScript, buildOneLineProvisionCommand, getCanonicalPortalUrl } from "@/utils/mikrotikScript";

type DurationUnit = "Minutes" | "Hours" | "Days" | "Weeks" | "Months" | "Years";

const DURATION_MULTIPLIER: Record<DurationUnit, number> = {
    Minutes: 1,
    Hours: 60,
    Days: 1440,
    Weeks: 10080,
    Months: 43200,
    Years: 525600,
};

const DURATION_PRESETS: Array<{ label: string; value: number; unit: DurationUnit }> = [
    { label: "30m", value: 30, unit: "Minutes" },
    { label: "1h", value: 1, unit: "Hours" },
    { label: "3h", value: 3, unit: "Hours" },
    { label: "12h", value: 12, unit: "Hours" },
    { label: "24h", value: 24, unit: "Hours" },
    { label: "7d", value: 7, unit: "Days" },
    { label: "30d", value: 30, unit: "Days" },
];

function computeDurationFields(rawVal: string | number, unit: DurationUnit) {
    const strVal = String(rawVal ?? "");
    const parsed = strVal.trim() === "" ? 1 : Math.max(1, Math.floor(Number(strVal) || 1));
    const unitLabel = parsed === 1 ? unit.slice(0, -1) : unit;
    return {
        durationValue: strVal === "" ? ("" as number | "") : parsed,
        durationUnit: unit,
        duration_label: `${parsed} ${unitLabel}`,
        duration_minutes: parsed * (DURATION_MULTIPLIER[unit] || 60),
    };
}

function isPrivateLanHost(host?: string | null): boolean {
    if (!host) return false;
    return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(host.trim());
}

export default function NetworkPage() {
    const [activeTab, setActiveTab] = useState<"routers" | "packages" | "vouchers" | "subscribers">("routers");
    const [nodes, setNodes] = useState<any[]>([]);
    const [packages, setPackages] = useState<any[]>([]);
    const [vouchers, setVouchers] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchPhone, setSearchPhone] = useState("");
    const [selectedRouterFilter, setSelectedRouterFilter] = useState<string>("all");
    const [packageSearch, setPackageSearch] = useState("");
    const [packageRouterFilter, setPackageRouterFilter] = useState("all");
    const [packageSortBy, setPackageSortBy] = useState<"newest" | "price_asc" | "price_desc">("price_asc");
    const [newlyCreatedPackageId, setNewlyCreatedPackageId] = useState<number | null>(null);

    // Modals
    const [showAddModal, setShowAddModal] = useState(false);
    const [showRescueModal, setShowRescueModal] = useState(false);
    const [showAddPackageModal, setShowAddPackageModal] = useState(false);
    const [showEditPackageModal, setShowEditPackageModal] = useState(false);
    const [showScriptModal, setShowScriptModal] = useState<any | null>(null);
    const [showQrModal, setShowQrModal] = useState<any | null>(null);

    // Form States
    const [isSaving, setIsSaving] = useState(false);
    const [testingConnection, setTestingConnection] = useState(false);
    const [testResult, setTestResult] = useState<{ success?: boolean; message?: string } | null>(null);
    const [copiedLink, setCopiedLink] = useState<string | null>(null);
    const [deletingRouterId, setDeletingRouterId] = useState<number | null>(null);

    // New Router Form State
    const [newNode, setNewNode] = useState({
        name: "",
        host: "",
        port: 8728,
        username: "admin",
        password: "",
        router_type: "MikroTik",
        hotspot_name: "",
        dns_name: "",
        location: "",
    });

    // Rescue Voucher Form State
    const [rescueForm, setRescueForm] = useState({
        phone_number: "",
        router_id: "",
        package_id: "",
        mpesa_receipt: "",
        notes: "",
    });
    const [rescueResult, setRescueResult] = useState<any | null>(null);
    const [isRescuing, setIsRescuing] = useState(false);

    // Free / VIP Voucher (e.g. Landlord) Form State
    const [showFreeVoucherModal, setShowFreeVoucherModal] = useState(false);
    const [freeVoucherForm, setFreeVoucherForm] = useState({
        recipient: "Landlord",
        phone_number: "",
        router_id: "",
        duration_minutes: 43200, // 30 Days default
        speed_limit: "10M/10M",
    });
    const [freeVoucherResult, setFreeVoucherResult] = useState<any | null>(null);
    const [isGeneratingFree, setIsGeneratingFree] = useState(false);

    // New Package Form State
    const [newPackage, setNewPackage] = useState({
        name: "",
        price: 50,
        durationValue: 24 as number | "",
        durationUnit: "Hours" as DurationUnit,
        duration_label: "24 Hours",
        duration_minutes: 1440,
        speed_limit: "5M/5M",
        device_limit: 1,
        router_id: "",
        packageType: "hotspot" as "hotspot" | "pppoe",
        availability: "live" as "live" | "hidden" | "off",
        burst_limit: "",
        burst_threshold: "",
        burst_time: "",
    });

    const updateNewPkgDuration = (val: string | number, unit: DurationUnit) => {
        setNewPackage((prev) => ({
            ...prev,
            ...computeDurationFields(val, unit),
        }));
    };

    // Edit Package Form State
    const [editPackage, setEditPackage] = useState<{
        id: any;
        name: string;
        price: number;
        durationValue: number | "";
        durationUnit: DurationUnit;
        duration_label: string;
        duration_minutes: number;
        speed_limit: string;
        device_limit: number;
        router_id: string;
        is_active: boolean;
    }>({
        id: null,
        name: "",
        price: 50,
        durationValue: 24,
        durationUnit: "Hours",
        duration_label: "24 Hours",
        duration_minutes: 1440,
        speed_limit: "5M/5M",
        device_limit: 1,
        router_id: "",
        is_active: true,
    });

    const updateEditPkgDuration = (val: string | number, unit: DurationUnit) => {
        setEditPackage((prev) => ({
            ...prev,
            ...computeDurationFields(val, unit),
        }));
    };

    const supabase = createClient();
    const [setupInfo, setSetupInfo] = useState<{ setupKey: string; syncToken: string } | null>(null);
    useEffect(() => {
        setSetupInfo(null);
        if (showScriptModal?.id) fetchSetupInfo(supabase, showScriptModal.id).then(setSetupInfo).catch(() => {});
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showScriptModal?.id]);
    const getApiBase = () => {
        if (typeof window !== "undefined") {
            const host = window.location.hostname;
            if (host !== "localhost" && host !== "127.0.0.1") {
                return "/backend-api";
            }
            return process.env.NEXT_PUBLIC_BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
        }
        return process.env.NEXT_PUBLIC_BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
    };
    const API_BASE = getApiBase();

    const fetchAllData = async () => {
        setLoading(true);
        try {
            const { isSuperAdmin, ispId } = await getClientTenantContext(supabase);

            // 1. Fetch Routers
            const { data: routerData } = await supabase
                .from("mikrotik_routers")
                .select("*")
                .order("created_at", { ascending: false });
            const scopedRouters = (!isSuperAdmin && ispId)
                ? (routerData || []).filter((r: any) => r.isp_id && String(r.isp_id) === String(ispId))
                : (routerData || []);
            setNodes(scopedRouters);

            // Trigger real-time TCP reachability check for routers
            if (scopedRouters.length > 0) {
                fetch(`${API_BASE}/api/mikrotik/routers/live-status`)
                    .then((r) => (r.ok ? r.json() : null))
                    .then((liveData) => {
                        if (liveData?.routers) {
                            const statusMap = new Map(liveData.routers.map((lr: any) => [lr.id, lr]));
                            setNodes((prev) =>
                                prev.map((n) => {
                                    const live: any = statusMap.get(n.id);
                                    return live ? { ...n, status: live.status, latency_ms: live.latency_ms, last_seen: live.last_seen } : n;
                                })
                            );
                        }
                    })
                    .catch(() => {});
            }

            // 2. Fetch Packages via server API (bypasses RLS) with ISP scoping
            let allPkgData: any[] = [];
            try {
                // Fetch packages for each of this ISP's routers via server route
                if (!isSuperAdmin && scopedRouters.length > 0) {
                    const pkgPromises = scopedRouters.map(async (r: any) => {
                        const res = await fetch(`/api/packages?router_id=${r.id}`);
                        if (res.ok) {
                            const json = await res.json();
                            return json.packages || [];
                        }
                        return [];
                    });
                    const results = await Promise.all(pkgPromises);
                    const seen = new Set<string>();
                    for (const pkgList of results) {
                        for (const p of pkgList) {
                            if (!seen.has(String(p.id))) {
                                seen.add(String(p.id));
                                allPkgData.push(p);
                            }
                        }
                    }
                } else {
                    // Super Admin: fetch all packages
                    const res = await fetch(`/api/packages`);
                    if (res.ok) {
                        const json = await res.json();
                        allPkgData = json.packages || [];
                    }
                }
            } catch (pkgErr) {
                console.warn("Server /api/packages failed, falling back to Supabase:", pkgErr);
                const { data: pkgData } = await supabase
                    .from("hotspot_packages")
                    .select("*")
                    .order("price", { ascending: true });
                allPkgData = pkgData || [];
            }

            allPkgData.sort((a: any, b: any) => (a.price || 0) - (b.price || 0));
            setPackages(allPkgData);

            // 3. Fetch Vouchers
            const { data: voucherData } = await supabase
                .from("hotspot_vouchers")
                .select("*")
                .order("created_at", { ascending: false })
                .limit(100);
            const scopedVouchers = (!isSuperAdmin && ispId)
                ? (voucherData || []).filter((v: any) => v.isp_id && String(v.isp_id) === String(ispId))
                : (voucherData || []);
            setVouchers(scopedVouchers);
        } catch (err) {
            console.error("Error loading network data:", err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (typeof window !== "undefined") {
            const tab = new URLSearchParams(window.location.search).get("tab");
            if (tab === "packages" || tab === "vouchers" || tab === "subscribers" || tab === "routers") {
                setActiveTab(tab);
            }
        }
        fetchAllData();
    }, []);

    const getPortalUrl = (routerId?: number) => {
        if (typeof window === "undefined") return getCanonicalPortalUrl(routerId);
        return getCanonicalPortalUrl(routerId, window.location.origin);
    };

    const handleCopy = async (text: string, key: string) => {
        try {
            if (navigator?.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
                setCopiedLink(key);
                setTimeout(() => setCopiedLink(null), 3000);
                return;
            }
        } catch {
            // fallback to execCommand below
        }

        try {
            const textArea = document.createElement("textarea");
            textArea.value = text;
            textArea.style.position = "fixed";
            textArea.style.left = "-999999px";
            textArea.style.top = "-999999px";
            document.body.appendChild(textArea);
            textArea.focus();
            textArea.select();
            document.execCommand("copy");
            document.body.removeChild(textArea);
            setCopiedLink(key);
            setTimeout(() => setCopiedLink(null), 3000);
        } catch (err) {
            console.error("Copy failed:", err);
        }
    };

    const handleTestConnection = async () => {
        setTestingConnection(true);
        setTestResult(null);
        try {
            const res = await fetch(`${API_BASE}/api/mikrotik/test-connection`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    host: newNode.host,
                    port: newNode.port,
                    username: newNode.username,
                    password: newNode.password,
                }),
            });
            const data = await res.json();
            if (res.ok && data.status === "success") {
                setTestResult({ success: true, message: data.message });
            } else {
                setTestResult({ success: false, message: data.message || "Connection failed. Please check IP & Port." });
            }
        } catch (err: any) {
            const isLocalhost = API_BASE.includes("localhost") || API_BASE.includes("127.0.0.1");
            const hint = typeof window !== "undefined" && window.location.protocol === "https:" && isLocalhost
                ? " (Backend is set to localhost while running on HTTPS. Please configure NEXT_PUBLIC_BACKEND_URL in Vercel to your deployed backend, or test locally at http://localhost:3000)."
                : "";
            setTestResult({ success: false, message: `Could not reach backend API (${API_BASE}): ${err.message}${hint}` });
        } finally {
            setTestingConnection(false);
        }
    };

    const handleAddNode = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSaving(true);
        try {
            const { ispId } = await getClientTenantContext(supabase);
            const storedIspId = typeof window !== "undefined" ? localStorage.getItem("impersonate_isp_id") : null;
            const targetIspId = storedIspId || ispId || null;

            const insertPayload: any = {
                name: newNode.name,
                host: newNode.host,
                port: newNode.port,
                username: newNode.username,
                password: newNode.password,
                router_type: newNode.router_type,
                hotspot_name: newNode.hotspot_name,
                dns_name: newNode.dns_name,
                location: newNode.location,
            };
            if (targetIspId) insertPayload.isp_id = targetIspId;

            const { data, error } = await supabase.from("mikrotik_routers").insert(insertPayload).select();

            if (error) {
                // If Supabase schema has not run the hotspot_schema.sql migration yet, insert core fields
                if (error.message?.includes("column") || error.code === "PGRST204") {
                    const corePayload: any = {
                        name: newNode.name,
                        host: newNode.host,
                        port: newNode.port,
                        username: newNode.username,
                        password: newNode.password,
                    };
                    if (targetIspId && !error.message?.includes("isp_id")) {
                        corePayload.isp_id = targetIspId;
                    }
                    const fallbackRes = await supabase.from("mikrotik_routers").insert(corePayload).select();
                    if (fallbackRes.error) throw fallbackRes.error;
                    alert("Router saved with core credentials!\n\nNotice: Please run 'hotspot_schema.sql' in your Supabase SQL Editor to enable full hotspot branding and custom captive domain columns.");
                } else {
                    throw error;
                }
            }

            setShowAddModal(false);
            setNewNode({
                name: "",
                host: "",
                port: 8728,
                username: "admin",
                password: "",
                router_type: "MikroTik",
                hotspot_name: "",
                dns_name: "",
                location: ""
            });
            setTestResult(null);
            fetchAllData();
        } catch (err: any) {
            alert("Failed to add router: " + err.message);
        } finally {
            setIsSaving(false);
        }
    };

    const handleDeleteNode = async (id: number, name: string) => {
        if (!window.confirm(`Are you sure you want to remove "${name}" from the network?`)) return;
        setDeletingRouterId(id);
        try {
            let deleted = false;
            let errorMsg = "";

            // 1. Primary: Same-origin Next.js server route handler (works directly on Vercel & local without CORS/RLS hurdles)
            try {
                const res = await fetch(`/api/routers?id=${id}`, { method: "DELETE" });
                if (res.ok) {
                    deleted = true;
                } else {
                    const data = await res.json().catch(() => ({}));
                    if (data?.error) errorMsg = data.error;
                }
            } catch (e: any) {
                console.warn("Next.js API route delete failed, falling back:", e);
            }

            // 2. Fallback: Python FastAPI backend endpoint
            if (!deleted) {
                try {
                    const res = await fetch(`${API_BASE}/api/mikrotik/routers/${id}`, { method: "DELETE" });
                    if (res.ok) {
                        deleted = true;
                    }
                } catch (e: any) {
                    console.warn("FastAPI backend delete failed, falling back to direct DB:", e);
                }
            }

            // 3. Fallback: Direct Supabase client
            if (!deleted) {
                const { data, error } = await supabase.from("mikrotik_routers").delete().eq("id", id).select();
                if (error) throw error;
                if (data && data.length > 0) {
                    deleted = true;
                }
            }

            if (deleted) {
                setNodes((prev) => prev.filter((n) => n.id !== id));
            } else {
                throw new Error(errorMsg || "Could not delete router from database. Please verify your Supabase permissions.");
            }
        } catch (err: any) {
            console.error("Failed to delete router:", err);
            alert("Failed to delete router: " + (err.message || String(err)));
        } finally {
            setDeletingRouterId(null);
        }
    };

    const handleAddPackage = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSaving(true);
        try {
            const { ispId } = await getClientTenantContext(supabase);
            const storedIspId = typeof window !== "undefined" ? localStorage.getItem("impersonate_isp_id") : null;
            const targetIspId = storedIspId || ispId || null;

            const payload: any = {
                name: newPackage.name,
                price: Number(newPackage.price),
                duration_label: newPackage.duration_label,
                duration_minutes: Number(newPackage.duration_minutes),
                speed_limit: newPackage.speed_limit,
                device_limit: Number(newPackage.device_limit),
                is_active: newPackage.availability !== "off",
            };
            if (targetIspId) payload.isp_id = targetIspId;
            if (newPackage.router_id) {
                payload.router_id = Number(newPackage.router_id);
            }

            let savedPackage: any = null;

            // 1. Server-side API route (handles admin permissions cleanly on Vercel)
            try {
                const res = await fetch("/api/packages", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload),
                });
                if (res.ok) {
                    const data = await res.json();
                    if (data?.package) {
                        savedPackage = data.package;
                    }
                }
            } catch (err) {
                console.warn("Server API package creation fallback:", err);
            }

            // 2. Direct Supabase fallback
            if (!savedPackage) {
                let { data, error } = await supabase.from("hotspot_packages").insert(payload).select().single();
                if (error && error.message?.includes("isp_id") && payload.isp_id !== undefined) {
                    const { isp_id: _dropped, ...fallbackPayload } = payload;
                    const fb = await supabase.from("hotspot_packages").insert(fallbackPayload).select().single();
                    data = fb.data;
                    error = fb.error;
                }
                if (error) throw error;
                savedPackage = data;
            }

            setShowAddPackageModal(false);
            setNewPackage({
                name: "",
                price: 50,
                durationValue: 24,
                durationUnit: "Hours",
                duration_label: "24 Hours",
                duration_minutes: 1440,
                speed_limit: "5M/5M",
                device_limit: 1,
                router_id: "",
                packageType: "hotspot",
                availability: "live",
                burst_limit: "",
                burst_threshold: "",
                burst_time: "",
            });

            if (savedPackage) {
                setNewlyCreatedPackageId(savedPackage.id);
                setPackageSortBy("newest"); // Automatically show newly created package at top
                setPackages((prev) => [savedPackage, ...prev.filter((p) => p.id !== savedPackage.id)]);
                setTimeout(() => setNewlyCreatedPackageId(null), 5000);
            } else {
                fetchAllData();
            }
        } catch (err: any) {
            console.error("Failed to create package:", err);
            const msg = err.message || err.details || err.hint || (typeof err === "object" ? JSON.stringify(err) : String(err));
            alert("Failed to create package: " + msg);
        } finally {
            setIsSaving(false);
        }
    };

    const handleEditPackage = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSaving(true);
        try {
            const payload: any = {
                name: editPackage.name,
                price: Number(editPackage.price),
                duration_label: editPackage.duration_label,
                duration_minutes: Number(editPackage.duration_minutes),
                speed_limit: editPackage.speed_limit,
                device_limit: Number(editPackage.device_limit),
                is_active: editPackage.is_active,
            };
            if (editPackage.router_id) {
                payload.router_id = Number(editPackage.router_id);
            } else {
                payload.router_id = null;
            }

            let updatedPackage: any = null;
            try {
                const res = await fetch("/api/packages", {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ id: editPackage.id, ...payload }),
                });
                if (res.ok) {
                    const data = await res.json();
                    if (data?.package) updatedPackage = data.package;
                }
            } catch (_) {}

            if (!updatedPackage) {
                const { data, error } = await supabase.from("hotspot_packages").update(payload).eq("id", editPackage.id).select().single();
                if (error) throw error;
                updatedPackage = data;
            }

            setShowEditPackageModal(false);
            if (updatedPackage) {
                setPackages((prev) => prev.map((p) => (p.id === updatedPackage.id ? updatedPackage : p)));
            } else {
                fetchAllData();
            }
        } catch (err: any) {
            console.error("Failed to update package:", err);
            const msg = err.message || err.details || err.hint || (typeof err === "object" ? JSON.stringify(err) : String(err));
            alert("Failed to update package: " + msg);
        } finally {
            setIsSaving(false);
        }
    };

    const handleDeletePackage = async (id: number, name: string) => {
        if (!window.confirm(`Are you sure you want to delete the package "${name}"? This cannot be undone.`)) return;
        try {
            let deleted = false;
            try {
                const res = await fetch(`/api/packages?id=${id}`, { method: "DELETE" });
                if (res.ok) deleted = true;
            } catch (_) {}

            if (!deleted) {
                const { error } = await supabase.from("hotspot_packages").delete().eq("id", id);
                if (error) throw error;
            }
            setPackages((prev) => prev.filter((p) => p.id !== id));
        } catch (err: any) {
            console.error("Failed to delete package:", err);
            const msg = err.message || err.details || err.hint || (typeof err === "object" ? JSON.stringify(err) : String(err));
            alert("Failed to delete package: " + msg);
        }
    };

    const handleTogglePackageActive = async (pkg: any) => {
        try {
            const newStatus = !pkg.is_active;
            let updated = false;
            try {
                const res = await fetch("/api/packages", {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ id: pkg.id, is_active: newStatus }),
                });
                if (res.ok) updated = true;
            } catch (_) {}

            if (!updated) {
                const { error } = await supabase
                    .from("hotspot_packages")
                    .update({ is_active: newStatus })
                    .eq("id", pkg.id);
                if (error) throw error;
            }
            setPackages(packages.map((p) => (p.id === pkg.id ? { ...p, is_active: newStatus } : p)));
        } catch (err: any) {
            console.error("Failed to toggle package:", err);
            const msg = err.message || err.details || err.hint || (typeof err === "object" ? JSON.stringify(err) : String(err));
            alert("Failed to toggle package: " + msg);
        }
    };

    const openEditPackageModal = (pkg: any) => {
        const mins = Number(pkg.duration_minutes ?? 60);
        let dVal = mins;
        let dUnit: "Minutes" | "Hours" | "Days" | "Weeks" | "Months" | "Years" = "Minutes";
        if (mins >= 525600 && mins % 525600 === 0) { dVal = mins / 525600; dUnit = "Years"; }
        else if (mins >= 43200 && mins % 43200 === 0) { dVal = mins / 43200; dUnit = "Months"; }
        else if (mins >= 10080 && mins % 10080 === 0) { dVal = mins / 10080; dUnit = "Weeks"; }
        else if (mins >= 1440 && mins % 1440 === 0) { dVal = mins / 1440; dUnit = "Days"; }
        else if (mins >= 60 && mins % 60 === 0) { dVal = mins / 60; dUnit = "Hours"; }

        setEditPackage({
            id: pkg.id,
            name: pkg.name || "",
            price: pkg.price ?? 0,
            durationValue: Math.max(1, dVal),
            durationUnit: dUnit,
            duration_label: pkg.duration_label || "",
            duration_minutes: mins,
            speed_limit: pkg.speed_limit || "5M/5M",
            device_limit: pkg.device_limit ?? 1,
            router_id: pkg.router_id ? String(pkg.router_id) : "",
            is_active: pkg.is_active !== false,
        });
        setShowEditPackageModal(true);
    };

    const handleRescueVoucher = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsRescuing(true);
        setRescueResult(null);

        try {
            const selectedPkg = packages.find(p => p.id === Number(rescueForm.package_id));
            const selectedRouter = nodes.find(r => r.id === Number(rescueForm.router_id));

            const response = await fetch(`${API_BASE}/api/mikrotik/vouchers/rescue`, {
                method: "POST",
                headers: { "Content-Type": "application/json", ...(await authHeaders(supabase)) },
                body: JSON.stringify({
                    phone_number: rescueForm.phone_number,
                    router_id: rescueForm.router_id ? Number(rescueForm.router_id) : null,
                    package_id: rescueForm.package_id ? Number(rescueForm.package_id) : null,
                    package_name: selectedPkg?.name || "Manual Hotspot Pass",
                    duration_minutes: selectedPkg?.duration_minutes || 1440,
                    price: selectedPkg?.price || 0,
                    speed_limit: selectedPkg?.speed_limit || "5M/5M",
                    mpesa_receipt: rescueForm.mpesa_receipt || "ADMIN-ALLOCATION",
                    notes: rescueForm.notes || "Admin allocated delayed/lost voucher package",
                    allocated_by: "admin"
                })
            });

            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.detail || "Failed to allocate voucher");
            }

            setRescueResult(data);
            fetchAllData();
        } catch (err: any) {
            alert("Rescue allocation error: " + err.message);
        } finally {
            setIsRescuing(false);
        }
    };

    const handleGenerateFreeVoucher = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsGeneratingFree(true);
        setFreeVoucherResult(null);

        try {
            const label = freeVoucherForm.recipient.trim() || "VIP";
            const phone = freeVoucherForm.phone_number.trim() || "FREE-VIP";
            const randomPart = Math.random().toString(36).substring(2, 6).toUpperCase() + "-" + Math.random().toString(36).substring(2, 6).toUpperCase();
            const code = `FREE-${randomPart}`;
            const now = new Date();
            const expiresAt = new Date(now.getTime() + Number(freeVoucherForm.duration_minutes) * 60000).toISOString();

            const { ispId } = await getClientTenantContext(supabase);
            const storedIspId = typeof window !== "undefined" ? localStorage.getItem("impersonate_isp_id") : null;
            const targetIspId = storedIspId || ispId || null;

            const payload: any = {
                code,
                router_id: freeVoucherForm.router_id ? Number(freeVoucherForm.router_id) : null,
                package_name: `Free VIP (${label})`,
                price: 0,
                phone_number: phone,
                mpesa_receipt: code,
                status: "active",
                duration_minutes: Number(freeVoucherForm.duration_minutes),
                speed_limit: freeVoucherForm.speed_limit || "10M/10M",
                allocated_by: "admin",
                notes: `Complimentary free access for ${label}`,
                used_at: now.toISOString(),
                expires_at: expiresAt,
            };
            if (targetIspId) payload.isp_id = targetIspId;

            const { data, error } = await supabase.from("hotspot_vouchers").insert([payload]).select().single();
            if (error) throw new Error(error.message);

            setFreeVoucherResult({ voucher: data || payload });
            fetchAllData();
        } catch (err: any) {
            alert("Failed to generate free voucher: " + err.message);
        } finally {
            setIsGeneratingFree(false);
        }
    };

    const filteredVouchers = vouchers.filter(v => {
        const matchesPhone = searchPhone ? v.phone_number?.includes(searchPhone) || v.code?.toLowerCase().includes(searchPhone.toLowerCase()) : true;
        const matchesRouter = selectedRouterFilter === "all" ? true : String(v.router_id) === selectedRouterFilter;
        return matchesPhone && matchesRouter;
    });

    const filteredPackages = packages
        .filter((pkg) => {
            const matchesSearch = packageSearch
                ? (pkg.name || "").toLowerCase().includes(packageSearch.toLowerCase()) ||
                  (pkg.duration_label || "").toLowerCase().includes(packageSearch.toLowerCase()) ||
                  (pkg.speed_limit || "").toLowerCase().includes(packageSearch.toLowerCase()) ||
                  String(pkg.price).includes(packageSearch)
                : true;
            const matchesRouter =
                packageRouterFilter === "all"
                    ? true
                    : packageRouterFilter === "global"
                    ? !pkg.router_id
                    : String(pkg.router_id) === packageRouterFilter;
            return matchesSearch && matchesRouter;
        })
        .sort((a, b) => {
            if (packageSortBy === "newest") {
                return (b.id || 0) - (a.id || 0);
            }
            if (packageSortBy === "price_desc") {
                return (b.price || 0) - (a.price || 0);
            }
            return (a.price || 0) - (b.price || 0);
        });

    return (
        <div className="space-y-8 animate-in fade-in duration-500">
            {/* Header */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                    <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-3">
                        <Wifi className="text-blue-600 w-7 h-7 sm:w-8 sm:h-8" />
                        MikroTik & Hotspot Hub
                    </h2>
                    <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
                        Link MikroTik routers to billing, generate captive portal links, manage packages, and rescue lost payments.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto">
                    <button
                        onClick={() => fetchAllData()}
                        className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-50 transition-all shadow-sm"
                        title="Refresh All Data"
                    >
                        <RefreshCw size={18} className={loading ? "animate-spin" : ""} />
                    </button>
                    <Link
                        href="/admin/settings?tab=notifications"
                        className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2.5 bg-slate-900 text-white rounded-xl font-bold text-xs sm:text-sm hover:bg-slate-800 transition-all shadow-md whitespace-nowrap"
                    >
                        <Bell size={16} />
                        Offline SMS Alerts
                    </Link>
                    <button
                        onClick={() => {
                            setFreeVoucherResult(null);
                            setShowFreeVoucherModal(true);
                        }}
                        className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2.5 bg-emerald-600 text-white rounded-xl font-bold text-xs sm:text-sm hover:bg-emerald-700 transition-all shadow-md shadow-emerald-600/20 whitespace-nowrap"
                    >
                        <Key size={16} />
                        Free / VIP Voucher
                    </button>
                    <button
                        onClick={() => {
                            setRescueResult(null);
                            setShowRescueModal(true);
                        }}
                        className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2.5 bg-amber-500 text-white rounded-xl font-bold text-xs sm:text-sm hover:bg-amber-600 transition-all shadow-md shadow-amber-500/20 whitespace-nowrap"
                    >
                        <Sparkles size={16} />
                        Rescue Package
                    </button>
                    <Link
                        href="/admin/network/create"
                        className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 bg-orange-500 text-white rounded-xl font-bold text-xs sm:text-sm hover:bg-orange-600 transition-all shadow-md shadow-orange-500/20 whitespace-nowrap"
                    >
                        <Plus size={16} />
                        Add router (Wizard)
                    </Link>
                    <button
                        onClick={() => setShowAddModal(true)}
                        className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 bg-blue-600 text-white rounded-xl font-bold text-xs sm:text-sm hover:bg-blue-700 transition-all shadow-md shadow-blue-500/20 whitespace-nowrap"
                    >
                        <Plus size={16} />
                        Quick Link
                    </button>
                </div>
            </div>

            {/* Navigation Tabs */}
            <div className="flex items-center gap-1.5 sm:gap-2 p-1.5 bg-slate-200/60 rounded-2xl overflow-x-auto max-w-full no-scrollbar">
                <button
                    onClick={() => setActiveTab("routers")}
                    className={`flex items-center gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all whitespace-nowrap shrink-0 ${
                        activeTab === "routers"
                            ? "bg-white text-blue-600 shadow-md shadow-slate-200"
                            : "text-slate-600 hover:text-slate-900"
                    }`}
                >
                    <Server size={16} />
                    Connected Routers ({nodes.length})
                </button>
                <button
                    onClick={() => setActiveTab("packages")}
                    className={`flex items-center gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all whitespace-nowrap shrink-0 ${
                        activeTab === "packages"
                            ? "bg-white text-blue-600 shadow-md shadow-slate-200"
                            : "text-slate-600 hover:text-slate-900"
                    }`}
                >
                    <Zap size={16} />
                    Hotspot Packages ({packages.length})
                </button>
                <button
                    onClick={() => setActiveTab("vouchers")}
                    className={`flex items-center gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all whitespace-nowrap shrink-0 ${
                        activeTab === "vouchers"
                            ? "bg-white text-blue-600 shadow-md shadow-slate-200"
                            : "text-slate-600 hover:text-slate-900"
                    }`}
                >
                    <Ticket size={16} />
                    Vouchers & Rescue ({vouchers.length})
                </button>
                <button
                    onClick={() => setActiveTab("subscribers")}
                    className={`flex items-center gap-2 px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all whitespace-nowrap shrink-0 ${
                        activeTab === "subscribers"
                            ? "bg-white text-emerald-600 shadow-md shadow-slate-200"
                            : "text-slate-600 hover:text-slate-900"
                    }`}
                >
                    <Signal size={16} className={vouchers.filter(v => v.expires_at && new Date(v.expires_at).getTime() > Date.now() && (v.status === 'active' || v.status === 'rescued')).length > 0 ? "text-emerald-500 animate-pulse" : ""} />
                    Live Subscribers ({vouchers.filter(v => v.expires_at && new Date(v.expires_at).getTime() > Date.now() && (v.status === 'active' || v.status === 'rescued')).length} Online)
                </button>
            </div>

            {/* TAB 1: CONNECTED MIKROTIK ROUTERS */}
            {activeTab === "routers" && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    <div className="lg:col-span-2 space-y-6">
                        {loading ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {[1, 2].map((i) => (
                                    <div key={i} className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm animate-pulse h-64"></div>
                                ))}
                            </div>
                        ) : nodes.length > 0 ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                {nodes.map((node) => {
                                    const portalLink = getPortalUrl(node.id);
                                    return (
                                        <div
                                            key={node.id}
                                            className="bg-white p-6 rounded-3xl border border-slate-100 shadow-xl shadow-slate-100/50 hover:border-blue-200 transition-all flex flex-col justify-between"
                                        >
                                            <div>
                                                <div className="flex items-start justify-between">
                                                    <div className="flex items-center gap-3">
                                                        <div className="p-3.5 rounded-2xl bg-blue-50 text-blue-600">
                                                            <Server size={24} />
                                                        </div>
                                                        <div>
                                                            <h4 className="font-extrabold text-slate-800 text-lg tracking-tight">
                                                                {node.name}
                                                            </h4>
                                                            <p className="text-xs font-bold text-slate-400">
                                                                {node.host}:{node.port}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div className="flex flex-col items-end gap-1">
                                                        <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 ${
                                                            node.status === "offline"
                                                                ? "bg-rose-50 text-rose-600 border border-rose-200"
                                                                : "bg-emerald-50 text-emerald-600 border border-emerald-200"
                                                        }`}>
                                                            <span className={`w-2 h-2 rounded-full ${node.status === "offline" ? "bg-rose-500" : "bg-emerald-500 animate-pulse"}`} />
                                                            {node.status === "offline" ? "Offline" : "Online"}
                                                        </span>
                                                        {node.last_seen && (
                                                            <span className="text-[10px] text-slate-400 font-medium">
                                                                Seen {new Date(node.last_seen).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                            </span>
                                                        )}
                                                        {node.status === "offline" && isPrivateLanHost(node.host) && (
                                                            <span className="text-[10px] text-amber-600 font-bold text-right">
                                                                Private IP — run Script for Heartbeat
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="mt-6 p-3.5 bg-blue-50/50 rounded-2xl border border-blue-100/60 space-y-1">
                                                    <div className="flex items-center justify-between text-xs font-bold text-blue-700">
                                                        <span>Hotspot SSID</span>
                                                        <span className="text-slate-800">{node.hotspot_name && node.hotspot_name !== "MyNet Hotspot WiFi" ? node.hotspot_name : (node.name || "Hotspot WiFi")}</span>
                                                    </div>
                                                    <div className="flex items-center justify-between text-xs font-bold text-blue-700">
                                                        <span>Captive Redirect</span>
                                                        <span className="text-slate-800 font-mono text-[11px]">
                                                            {node.dns_name && node.dns_name !== "hotspot.mynet.local" ? node.dns_name : "IP Gateway (10.5.50.1)"}
                                                        </span>
                                                    </div>
                                                </div>

                                                {/* Generated Portal Link Box */}
                                                <div className="mt-4 p-3 bg-slate-50 rounded-2xl border border-slate-200/60">
                                                    <div className="flex items-center justify-between mb-1.5">
                                                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1">
                                                            <Link2 size={12} className="text-blue-600" />
                                                            Hotspot Purchase Link
                                                        </span>
                                                        <a
                                                            href={portalLink}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="text-[11px] font-bold text-blue-600 hover:underline flex items-center gap-1"
                                                        >
                                                            Open <ExternalLink size={11} />
                                                        </a>
                                                    </div>
                                                    <div className="flex items-center justify-between gap-2 bg-white px-3 py-1.5 rounded-xl border border-slate-200">
                                                        <span className="text-xs font-mono text-slate-600 truncate">{portalLink}</span>
                                                        <button
                                                            onClick={() => handleCopy(portalLink, `router-${node.id}`)}
                                                            className="p-1 text-slate-400 hover:text-blue-600 transition-colors"
                                                            title="Copy Hotspot Link"
                                                        >
                                                            {copiedLink === `router-${node.id}` ? (
                                                                <Check size={16} className="text-emerald-600" />
                                                            ) : (
                                                                <Copy size={16} />
                                                            )}
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between">
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        onClick={() => setShowQrModal({ ...node, portalUrl: portalLink })}
                                                        className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-all"
                                                        title="View QR Code"
                                                    >
                                                        <QrCode size={18} />
                                                    </button>
                                                    <button
                                                        onClick={() => setShowScriptModal(node)}
                                                        className="flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all"
                                                        title="Generate RouterOS Script"
                                                    >
                                                        <Terminal size={14} /> Script
                                                    </button>
                                                </div>

                                                <div className="flex items-center gap-2">
                                                    <button
                                                        onClick={() => handleDeleteNode(node.id, node.name)}
                                                        disabled={deletingRouterId === node.id}
                                                        className="p-2 text-slate-300 hover:text-rose-600 disabled:opacity-50 transition-colors"
                                                        title="Delete Router"
                                                    >
                                                        {deletingRouterId === node.id ? (
                                                            <Loader2 size={18} className="animate-spin text-rose-500" />
                                                        ) : (
                                                            <Trash2 size={18} />
                                                        )}
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="bg-white rounded-3xl border border-slate-100 p-16 text-center shadow-sm">
                                <Server size={48} className="text-slate-200 mx-auto mb-4" />
                                <h3 className="font-black text-slate-700 text-lg">No MikroTik Routers Linked Yet</h3>
                                <p className="text-slate-400 text-sm mt-1 max-w-md mx-auto">
                                    Click &quot;Link New MikroTik&quot; to connect your RouterOS device and generate your custom captive portal buy link.
                                </p>
                                <button
                                    onClick={() => setShowAddModal(true)}
                                    className="mt-6 inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-xl font-bold text-sm hover:bg-blue-700 transition-all shadow-md shadow-blue-500/20"
                                >
                                    <Plus size={18} /> Link MikroTik Now
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Right Side Guide Card */}
                    <div className="space-y-6">
                        <div className="bg-gradient-to-br from-blue-600 to-indigo-700 text-white rounded-3xl p-8 shadow-xl shadow-blue-600/10 space-y-5">
                            <div className="w-12 h-12 bg-white/10 rounded-2xl flex items-center justify-center backdrop-blur-sm">
                                <Zap className="w-6 h-6 text-yellow-300" />
                            </div>
                            <h3 className="font-extrabold text-xl">How Hotspot Linking Works</h3>
                            <ul className="space-y-3 text-sm text-blue-100 leading-relaxed font-medium">
                                <li className="flex items-start gap-2">
                                    <span className="bg-white/20 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs font-bold mt-0.5 shrink-0">1</span>
                                    <span>Click <strong>Link MikroTik</strong> and enter your Router Name (used as WiFi SSID), IP/DDNS, and API credentials.</span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <span className="bg-white/20 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs font-bold mt-0.5 shrink-0">2</span>
                                    <span>Open <strong>Script (&gt;_)</strong> on your router card and paste the RouterOS script into <strong>WinBox → New Terminal</strong> (sets up hotspot IP <code>10.5.50.1</code>, walled garden &amp; auto-login).</span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <span className="bg-white/20 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs font-bold mt-0.5 shrink-0">3</span>
                                    <span>No <code>.local</code> DNS is needed — phones redirect directly by gateway IP to your cloud <strong>Hotspot Portal URL</strong>.</span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <span className="bg-white/20 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs font-bold mt-0.5 shrink-0">4</span>
                                    <span>Customers connect to WiFi, pay via <strong>M-Pesa</strong>, and get activated immediately (or reconnect with their M-Pesa code)!</span>
                                </li>
                            </ul>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 2: HOTSPOT PACKAGES */}
            {activeTab === "packages" && (
                <div className="space-y-6">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                        <div>
                            <div className="flex items-center gap-2">
                                <h3 className="text-xl font-black text-slate-800">Available Hotspot Packages</h3>
                                <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-blue-100 text-blue-700">
                                    {packages.length} Total
                                </span>
                            </div>
                            <p className="text-slate-500 text-sm mt-0.5">
                                Packages shown to customers on the captive portal buy page ({filteredPackages.length} shown).
                            </p>
                        </div>
                        <button
                            onClick={() => setShowAddPackageModal(true)}
                            className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white rounded-xl font-bold text-sm hover:bg-blue-700 transition-all shadow-md shadow-blue-500/20 whitespace-nowrap"
                        >
                            <Plus size={18} /> Add New Package
                        </button>
                    </div>

                    {/* Filter and Search Bar for Packages */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200/70 shadow-sm">
                        <div className="flex-1 relative">
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
                            <input
                                type="text"
                                placeholder="Search packages by name, duration, speed or price..."
                                value={packageSearch}
                                onChange={(e) => setPackageSearch(e.target.value)}
                                className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                            />
                            {packageSearch && (
                                <button
                                    onClick={() => setPackageSearch("")}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                                >
                                    ✕
                                </button>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <select
                                value={packageRouterFilter}
                                onChange={(e) => setPackageRouterFilter(e.target.value)}
                                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none"
                            >
                                <option value="all">All Routers ({packages.length})</option>
                                <option value="global">Global (All Routers)</option>
                                {nodes.map((node) => (
                                    <option key={node.id} value={String(node.id)}>
                                        {node.name}
                                    </option>
                                ))}
                            </select>

                            <select
                                value={packageSortBy}
                                onChange={(e) => setPackageSortBy(e.target.value as any)}
                                className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none"
                            >
                                <option value="newest">Sort: Newest First</option>
                                <option value="price_asc">Sort: Price: Low to High</option>
                                <option value="price_desc">Sort: Price: High to Low</option>
                            </select>
                        </div>
                    </div>

                    {filteredPackages.length > 0 ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            {filteredPackages.map((pkg) => (
                                <div
                                    key={pkg.id}
                                    className={`bg-white p-6 rounded-3xl border shadow-xl shadow-slate-100/50 hover:shadow-2xl transition-all relative overflow-hidden group ${
                                        newlyCreatedPackageId === pkg.id
                                            ? "ring-2 ring-emerald-500 border-emerald-300 shadow-emerald-500/20"
                                            : pkg.is_active === false
                                            ? "border-slate-200 opacity-70"
                                            : "border-slate-100"
                                    }`}
                                >
                                    {newlyCreatedPackageId === pkg.id && (
                                        <div className="absolute top-0 left-0 right-0 bg-emerald-500 text-white text-[10px] font-black uppercase text-center py-0.5 tracking-widest">
                                            Newly Created Package
                                        </div>
                                    )}
                                    {/* Edit / Delete / Toggle Actions Bar */}
                                    <div className="absolute top-3 right-3 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-200">
                                        <button
                                            onClick={() => openEditPackageModal(pkg)}
                                            className="p-1.5 bg-blue-50 hover:bg-blue-100 text-blue-600 rounded-lg transition-all"
                                            title="Edit Package"
                                        >
                                            <Pencil size={14} />
                                        </button>
                                        <button
                                            onClick={() => handleTogglePackageActive(pkg)}
                                            className={`p-1.5 rounded-lg transition-all ${
                                                pkg.is_active !== false
                                                    ? "bg-amber-50 hover:bg-amber-100 text-amber-600"
                                                    : "bg-emerald-50 hover:bg-emerald-100 text-emerald-600"
                                            }`}
                                            title={pkg.is_active !== false ? "Deactivate Package" : "Activate Package"}
                                        >
                                            <Power size={14} />
                                        </button>
                                        <button
                                            onClick={() => handleDeletePackage(pkg.id, pkg.name)}
                                            className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-500 rounded-lg transition-all"
                                            title="Delete Package"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>

                                    <div className="flex items-start justify-between mb-4">
                                        <div>
                                            <span className="px-3 py-1 bg-blue-50 text-blue-600 rounded-full text-xs font-black uppercase tracking-wider">
                                                {pkg.duration_label}
                                            </span>
                                            <h4 className="text-xl font-black text-slate-900 mt-2">{pkg.name}</h4>
                                        </div>
                                        <div className="text-right">
                                            <span className="text-2xl font-black text-slate-900">KES {pkg.price}</span>
                                        </div>
                                    </div>

                                    <div className="space-y-2 py-4 border-y border-slate-100 text-xs font-bold text-slate-600">
                                        <div className="flex items-center justify-between">
                                            <span>Speed Limit</span>
                                            <span className="text-slate-900 font-extrabold">{pkg.speed_limit || "5M/5M"}</span>
                                        </div>
                                        <div className="flex items-center justify-between">
                                            <span>Duration</span>
                                            <span className="text-slate-900 font-extrabold">{pkg.duration_minutes} Mins</span>
                                        </div>
                                        <div className="flex items-center justify-between">
                                            <span>Device Limit</span>
                                            <span className="text-slate-900 font-extrabold">{pkg.device_limit || 1} Device</span>
                                        </div>
                                        <div className="flex items-center justify-between">
                                            <span>Assigned Router</span>
                                            <span className="text-slate-900 font-extrabold">
                                                {pkg.router_id ? nodes.find(n => n.id === pkg.router_id)?.name || `Router #${pkg.router_id}` : "Global (All Routers)"}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="mt-4 flex items-center justify-between text-xs">
                                        {pkg.is_active !== false ? (
                                            <span className="flex items-center gap-1.5 font-bold text-emerald-600">
                                                <CheckCircle2 size={14} /> Active
                                            </span>
                                        ) : (
                                            <span className="flex items-center gap-1.5 font-bold text-slate-400">
                                                <Power size={14} /> Inactive
                                            </span>
                                        )}
                                        <div className="flex items-center gap-3">
                                            <button
                                                onClick={() => openEditPackageModal(pkg)}
                                                className="font-bold text-slate-500 hover:text-blue-600 hover:underline flex items-center gap-1"
                                            >
                                                <Pencil size={12} /> Edit
                                            </button>
                                            <button
                                                onClick={() => {
                                                    setRescueForm({
                                                        phone_number: "",
                                                        router_id: pkg.router_id ? String(pkg.router_id) : (nodes[0]?.id ? String(nodes[0].id) : ""),
                                                        package_id: String(pkg.id),
                                                        mpesa_receipt: "",
                                                        notes: `Direct allocation of ${pkg.name}`
                                                    });
                                                    setShowRescueModal(true);
                                                }}
                                                className="font-bold text-blue-600 hover:underline"
                                            >
                                                Rescue/Issue This Package →
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="bg-white rounded-3xl border border-slate-200/70 p-12 text-center shadow-sm">
                            <Zap size={40} className="text-slate-300 mx-auto mb-3" />
                            <h4 className="font-bold text-slate-700 text-base">No Matching Hotspot Packages</h4>
                            <p className="text-slate-400 text-xs mt-1 max-w-sm mx-auto">
                                No packages matched your search or router filter. Try clearing your filters or create a new package.
                            </p>
                            <button
                                onClick={() => {
                                    setPackageSearch("");
                                    setPackageRouterFilter("all");
                                }}
                                className="mt-4 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-all"
                            >
                                Clear Filters
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* TAB 3: VOUCHERS & RESCUE STATION */}
            {activeTab === "vouchers" && (
                <div className="space-y-6">
                    {/* Filters & Search Bar */}
                    <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
                        <div className="flex items-center gap-3 w-full sm:w-auto flex-1 max-w-md">
                            <div className="relative w-full">
                                <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="text"
                                    placeholder="Search by Phone (e.g. 254712...) or Voucher Code..."
                                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                    value={searchPhone}
                                    onChange={(e) => setSearchPhone(e.target.value)}
                                />
                            </div>
                        </div>

                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
                            <select
                                className="w-full sm:w-auto px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-700 focus:outline-none"
                                value={selectedRouterFilter}
                                onChange={(e) => setSelectedRouterFilter(e.target.value)}
                            >
                                <option value="all">All MikroTik Routers</option>
                                {nodes.map((n) => (
                                    <option key={n.id} value={String(n.id)}>{n.name}</option>
                                ))}
                            </select>

                            <button
                                onClick={() => {
                                    setRescueResult(null);
                                    setShowRescueModal(true);
                                }}
                                className="w-full sm:w-auto justify-center flex items-center gap-2 px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl text-sm transition-all shadow-md shadow-amber-500/20 whitespace-nowrap"
                            >
                                <Sparkles size={18} />
                                Allocate Lost Package
                            </button>
                        </div>
                    </div>

                    {/* Vouchers Table */}
                    <div className="bg-white rounded-3xl border border-slate-100 shadow-xl shadow-slate-100/50 overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-100 text-[11px] font-black text-slate-400 uppercase tracking-wider">
                                        <th className="py-4 px-6">Voucher Code</th>
                                        <th className="py-4 px-6">Customer Phone</th>
                                        <th className="py-4 px-6">Package & Speed</th>
                                        <th className="py-4 px-6">Router Node</th>
                                        <th className="py-4 px-6">Status</th>
                                        <th className="py-4 px-6">M-Pesa / Source</th>
                                        <th className="py-4 px-6">Issued At</th>
                                        <th className="py-4 px-6 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-sm font-medium text-slate-700">
                                    {filteredVouchers.length > 0 ? (
                                        filteredVouchers.map((v) => (
                                            <tr key={v.id} className="hover:bg-slate-50/80 transition-colors">
                                                <td className="py-4 px-6 font-mono font-bold text-blue-600">
                                                    <div className="flex items-center gap-2">
                                                        <span>{v.code}</span>
                                                        <button
                                                            onClick={() => handleCopy(v.code, `vcode-${v.id}`)}
                                                            className="text-slate-400 hover:text-blue-600"
                                                            title="Copy Code"
                                                        >
                                                            {copiedLink === `vcode-${v.id}` ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                                                        </button>
                                                    </div>
                                                </td>
                                                <td className="py-4 px-6 font-bold text-slate-900">{v.phone_number}</td>
                                                <td className="py-4 px-6">
                                                    <span className="font-bold text-slate-800">{v.package_name}</span>
                                                    <span className="block text-xs text-slate-400">{v.speed_limit} • KES {v.price}</span>
                                                </td>
                                                <td className="py-4 px-6 font-semibold text-slate-600">
                                                    {v.router_name || (v.router_id ? `Router #${v.router_id}` : "Global")}
                                                </td>
                                                <td className="py-4 px-6">
                                                    <span
                                                        className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider ${
                                                            v.status === "rescued"
                                                                ? "bg-amber-100 text-amber-800"
                                                                : v.status === "active"
                                                                ? "bg-emerald-100 text-emerald-800"
                                                                : "bg-slate-100 text-slate-600"
                                                        }`}
                                                    >
                                                        {v.status || "active"}
                                                    </span>
                                                </td>
                                                <td className="py-4 px-6 font-mono text-xs text-slate-500">
                                                    {v.mpesa_receipt || "ADMIN-ALLOCATION"}
                                                </td>
                                                <td className="py-4 px-6 text-xs text-slate-400">
                                                    {v.created_at ? new Date(v.created_at).toLocaleString() : "Just now"}
                                                </td>
                                                <td className="py-4 px-6 text-right">
                                                    <button
                                                        onClick={() => {
                                                            const smsText = `Your MyNet Hotspot Voucher: Code is ${v.code} for ${v.package_name}. Connect to WiFi and log in!`;
                                                            handleCopy(smsText, `sms-${v.id}`);
                                                            alert("Voucher SMS copied to clipboard!\n\n" + smsText);
                                                        }}
                                                        className="px-3 py-1.5 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-xl text-xs font-bold transition-colors"
                                                    >
                                                        Copy SMS
                                                    </button>
                                                </td>
                                            </tr>
                                        ))
                                    ) : (
                                        <tr>
                                            <td colSpan={8} className="py-12 text-center text-slate-400 font-bold">
                                                No vouchers found matching your search.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 4: LIVE SUBSCRIBERS (ONLINE & OFFLINE) */}
            {activeTab === "subscribers" && (() => {
                const nowMs = Date.now();
                const filteredVouchers = vouchers.filter((v) => {
                    const matchPhone = !searchPhone || (v.phone_number && v.phone_number.includes(searchPhone)) || (v.code && v.code.toLowerCase().includes(searchPhone.toLowerCase()));
                    const matchRouter = selectedRouterFilter === "all" || String(v.router_id) === String(selectedRouterFilter);
                    return matchPhone && matchRouter;
                });

                const onlineList = filteredVouchers.filter((v) => {
                    if (!v.expires_at) return false;
                    const exp = new Date(v.expires_at).getTime();
                    return exp > nowMs && (v.status === "active" || v.status === "rescued");
                });

                const offlineList = filteredVouchers.filter((v) => {
                    if (!v.expires_at) return true;
                    const exp = new Date(v.expires_at).getTime();
                    return exp <= nowMs || v.status === "expired";
                });

                const totalRev = vouchers.reduce((acc, v) => acc + (Number(v.price) || 0), 0);

                return (
                    <div className="space-y-6">
                        {/* Live KPI Cards */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                            <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm flex items-center gap-4">
                                <div className="p-4 rounded-2xl bg-emerald-50 text-emerald-600">
                                    <Signal size={28} className="animate-pulse" />
                                </div>
                                <div>
                                    <p className="text-xs font-black uppercase tracking-wider text-slate-400">Online Subscribers</p>
                                    <h3 className="text-3xl font-black text-slate-800 mt-1">{onlineList.length}</h3>
                                    <p className="text-xs font-bold text-emerald-600 mt-0.5">Paid & Currently Browsing</p>
                                </div>
                            </div>

                            <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm flex items-center gap-4">
                                <div className="p-4 rounded-2xl bg-slate-100 text-slate-500">
                                    <Clock size={28} />
                                </div>
                                <div>
                                    <p className="text-xs font-black uppercase tracking-wider text-slate-400">Offline / Expired</p>
                                    <h3 className="text-3xl font-black text-slate-800 mt-1">{offlineList.length}</h3>
                                    <p className="text-xs font-bold text-slate-500 mt-0.5">Package Time Ended</p>
                                </div>
                            </div>

                            <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm flex items-center gap-4">
                                <div className="p-4 rounded-2xl bg-blue-50 text-blue-600">
                                    <Zap size={28} />
                                </div>
                                <div>
                                    <p className="text-xs font-black uppercase tracking-wider text-slate-400">Hotspot Revenue</p>
                                    <h3 className="text-3xl font-black text-slate-800 mt-1">KES {totalRev.toLocaleString()}</h3>
                                    <p className="text-xs font-bold text-blue-600 mt-0.5">From {vouchers.length} Total Passes</p>
                                </div>
                            </div>
                        </div>

                        {/* Search & Filter Bar */}
                        <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
                            <div className="flex items-center gap-3 w-full sm:w-auto flex-1 max-w-md">
                                <div className="relative w-full">
                                    <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input
                                        type="text"
                                        placeholder="Search by Phone (e.g. 0712...) or Voucher..."
                                        className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                        value={searchPhone}
                                        onChange={(e) => setSearchPhone(e.target.value)}
                                    />
                                </div>
                            </div>

                            <div className="flex items-center gap-3 w-full sm:w-auto">
                                <select
                                    value={selectedRouterFilter}
                                    onChange={(e) => setSelectedRouterFilter(e.target.value)}
                                    className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-700 focus:outline-none"
                                >
                                    <option value="all">All Routers ({nodes.length})</option>
                                    {nodes.map((n) => (
                                        <option key={n.id} value={String(n.id)}>{n.name}</option>
                                    ))}
                                </select>
                                <button
                                    onClick={fetchAllData}
                                    className="p-2.5 bg-slate-50 hover:bg-slate-100 text-slate-600 rounded-xl border border-slate-200 transition-colors"
                                    title="Refresh subscriber status"
                                >
                                    <RefreshCw size={18} />
                                </button>
                            </div>
                        </div>

                        {/* Active (Online) Subscribers Table */}
                        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
                            <div className="p-5 border-b border-slate-100 bg-emerald-50/40 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                                    <h4 className="font-extrabold text-slate-800 text-base">🟢 Currently Online Subscribers (Paid & Using)</h4>
                                    <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-emerald-100 text-emerald-800">
                                        {onlineList.length} Active
                                    </span>
                                </div>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="border-b border-slate-100 bg-slate-50/60 text-slate-400 font-bold text-xs uppercase tracking-wider">
                                            <th className="py-4 px-6">Phone Number</th>
                                            <th className="py-4 px-6">Package</th>
                                            <th className="py-4 px-6">Paid</th>
                                            <th className="py-4 px-6">Router</th>
                                            <th className="py-4 px-6">Time Remaining</th>
                                            <th className="py-4 px-6">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 text-sm font-medium text-slate-600">
                                        {onlineList.length > 0 ? (
                                            onlineList.map((v) => {
                                                const expMs = new Date(v.expires_at).getTime();
                                                const diffMins = Math.max(0, Math.floor((expMs - nowMs) / 60000));
                                                const timeFormatted = diffMins > 60 ? `${Math.floor(diffMins / 60)}h ${diffMins % 60}m` : `${diffMins}m`;

                                                return (
                                                    <tr key={v.id} className="hover:bg-slate-50/80 transition-colors">
                                                        <td className="py-4 px-6 font-extrabold text-slate-900 flex items-center gap-2">
                                                            <PhoneCall size={16} className="text-emerald-500" />
                                                            {v.phone_number || "Anonymous User"}
                                                        </td>
                                                        <td className="py-4 px-6 font-bold text-slate-700">{v.package_name}</td>
                                                        <td className="py-4 px-6 font-black text-slate-900">KES {v.price}</td>
                                                        <td className="py-4 px-6 text-slate-500 font-bold">{v.router_name || "INFINITY"}</td>
                                                        <td className="py-4 px-6 font-mono text-emerald-600 font-black">
                                                            {timeFormatted} left
                                                        </td>
                                                        <td className="py-4 px-6">
                                                            <span className="px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center gap-1.5 w-fit">
                                                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                                                Online
                                                            </span>
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                        ) : (
                                            <tr>
                                                <td colSpan={6} className="py-12 text-center text-slate-400 font-bold">
                                                    No subscribers currently online. Once a user pays for a package, they will appear here live!
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        {/* Offline / Expired Subscribers Table */}
                        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
                            <div className="p-5 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                                    <h4 className="font-extrabold text-slate-700 text-base">⚪ Offline Subscribers (Expired)</h4>
                                    <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-slate-200 text-slate-700">
                                        {offlineList.length} Expired
                                    </span>
                                </div>
                            </div>

                            <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="border-b border-slate-100 bg-slate-50/60 text-slate-400 font-bold text-xs uppercase tracking-wider">
                                            <th className="py-4 px-6">Phone Number</th>
                                            <th className="py-4 px-6">Previous Package</th>
                                            <th className="py-4 px-6">Amount Paid</th>
                                            <th className="py-4 px-6">Router</th>
                                            <th className="py-4 px-6">Expired At</th>
                                            <th className="py-4 px-6">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 text-sm font-medium text-slate-600">
                                        {offlineList.length > 0 ? (
                                            offlineList.slice(0, 15).map((v) => (
                                                <tr key={v.id} className="hover:bg-slate-50/80 transition-colors opacity-75">
                                                    <td className="py-4 px-6 font-bold text-slate-800">{v.phone_number || "Unknown"}</td>
                                                    <td className="py-4 px-6 text-slate-600">{v.package_name}</td>
                                                    <td className="py-4 px-6 font-bold text-slate-700">KES {v.price}</td>
                                                    <td className="py-4 px-6 text-slate-500">{v.router_name || "INFINITY"}</td>
                                                    <td className="py-4 px-6 text-slate-400 text-xs font-mono">
                                                        {v.expires_at ? new Date(v.expires_at).toLocaleString() : "Exhausted"}
                                                    </td>
                                                    <td className="py-4 px-6">
                                                        <span className="px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-slate-100 text-slate-500 border border-slate-200">
                                                            Offline
                                                        </span>
                                                    </td>
                                                </tr>
                                            ))
                                        ) : (
                                            <tr>
                                                <td colSpan={6} className="py-10 text-center text-slate-400 font-bold">
                                                    No expired subscribers yet.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* MODAL 1: ADD MIKROTIK ROUTER */}
            {showAddModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-xl overflow-hidden animate-in zoom-in-95 duration-200">
                        <div className="bg-slate-50 px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                            <h3 className="font-extrabold text-slate-900 text-lg flex items-center gap-2">
                                <Server className="text-blue-600" size={20} />
                                Link MikroTik to Billing System
                            </h3>
                            <button onClick={() => setShowAddModal(false)} className="p-2 hover:bg-white rounded-xl text-slate-400 hover:text-slate-600 transition-all">
                                <X size={20} />
                            </button>
                        </div>
                        <form onSubmit={handleAddNode} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Router Name / Alias</label>
                                <input
                                    type="text"
                                    required
                                    placeholder="e.g. Town-Center-MikroTik-01"
                                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                    value={newNode.name}
                                    onChange={(e) => setNewNode({ ...newNode, name: e.target.value })}
                                />
                            </div>

                            <div className="grid grid-cols-3 gap-4">
                                <div className="col-span-2">
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">IP Address / Host</label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="e.g. 192.168.88.1 or your DDNS/Public IP"
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                        value={newNode.host}
                                        onChange={(e) => setNewNode({ ...newNode, host: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">API Port</label>
                                    <input
                                        type="number"
                                        required
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                        value={newNode.port}
                                        onChange={(e) => setNewNode({ ...newNode, port: parseInt(e.target.value) || 8728 })}
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">RouterOS Username</label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="admin"
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                        value={newNode.username}
                                        onChange={(e) => setNewNode({ ...newNode, username: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">RouterOS Password</label>
                                    <input
                                        type="password"
                                        required
                                        placeholder="••••••••"
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                        value={newNode.password}
                                        onChange={(e) => setNewNode({ ...newNode, password: e.target.value })}
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Hotspot Name (SSID)</label>
                                    <input
                                        type="text"
                                        placeholder="Defaults to Router Name"
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                        value={newNode.hotspot_name}
                                        onChange={(e) => setNewNode({ ...newNode, hotspot_name: e.target.value })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Captive Redirect (Optional)</label>
                                    <input
                                        type="text"
                                        placeholder="Blank = IP Gateway (10.5.50.1)"
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                        value={newNode.dns_name}
                                        onChange={(e) => setNewNode({ ...newNode, dns_name: e.target.value })}
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Physical Location</label>
                                <input
                                    type="text"
                                    placeholder="e.g. Main Plaza, 2nd Floor"
                                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                    value={newNode.location}
                                    onChange={(e) => setNewNode({ ...newNode, location: e.target.value })}
                                />
                            </div>

                            {/* Test Connection Button & Result */}
                            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold text-slate-700">Verify Network Link</span>
                                    <button
                                        type="button"
                                        onClick={handleTestConnection}
                                        disabled={testingConnection || !newNode.host}
                                        className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-800 text-xs font-bold rounded-xl transition-all shadow-sm disabled:opacity-50 flex items-center gap-1.5"
                                    >
                                        {testingConnection ? <Loader2 size={14} className="animate-spin" /> : <Signal size={14} />}
                                        Test API Connection
                                    </button>
                                </div>
                                {testResult && (
                                    <div
                                        className={`p-3 rounded-xl text-xs font-medium ${
                                            testResult.success
                                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                                : "bg-rose-50 text-rose-700 border border-rose-200"
                                        }`}
                                    >
                                        {testResult.message}
                                    </div>
                                )}
                            </div>

                            <div className="pt-4 flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setShowAddModal(false)}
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
                                    Link MikroTik
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL 2B: GENERATE FREE / VIP VOUCHER (LANDLORD) */}
            {showFreeVoucherModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
                        <div className="bg-emerald-600 text-white px-6 py-4 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-2">
                                <Key size={22} className="text-emerald-200" />
                                <div>
                                    <h3 className="font-black text-lg leading-tight">Generate Free / VIP Voucher</h3>
                                    <p className="text-xs text-emerald-100 font-medium">Create a complimentary pass (e.g. for Landlord or Staff) — KES 0</p>
                                </div>
                            </div>
                            <button onClick={() => setShowFreeVoucherModal(false)} className="p-1.5 hover:bg-emerald-700 rounded-xl text-white transition-all">
                                <X size={20} />
                            </button>
                        </div>

                        {!freeVoucherResult ? (
                            <form onSubmit={handleGenerateFreeVoucher} className="p-6 space-y-4 overflow-y-auto">
                                <div>
                                    <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                        Recipient Name / Label *
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="e.g. Landlord, Caretaker, VIP Guest"
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                                        value={freeVoucherForm.recipient}
                                        onChange={(e) => setFreeVoucherForm({ ...freeVoucherForm, recipient: e.target.value })}
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                            Free Duration *
                                        </label>
                                        <select
                                            className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                                            value={freeVoucherForm.duration_minutes}
                                            onChange={(e) => setFreeVoucherForm({ ...freeVoucherForm, duration_minutes: Number(e.target.value) })}
                                        >
                                            <option value={1440}>24 Hours (1 Day)</option>
                                            <option value={10080}>7 Days (1 Week)</option>
                                            <option value={43200}>30 Days (1 Month)</option>
                                            <option value={129600}>90 Days (3 Months)</option>
                                            <option value={525600}>365 Days (1 Year)</option>
                                        </select>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                            Speed Limit
                                        </label>
                                        <select
                                            className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                                            value={freeVoucherForm.speed_limit}
                                            onChange={(e) => setFreeVoucherForm({ ...freeVoucherForm, speed_limit: e.target.value })}
                                        >
                                            <option value="5M/5M">5M/5M</option>
                                            <option value="10M/10M">10M/10M</option>
                                            <option value="20M/20M">20M/20M</option>
                                            <option value="50M/50M">50M/50M</option>
                                        </select>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                            Target Router
                                        </label>
                                        <select
                                            className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                                            value={freeVoucherForm.router_id}
                                            onChange={(e) => setFreeVoucherForm({ ...freeVoucherForm, router_id: e.target.value })}
                                        >
                                            <option value="">Global / Any Router</option>
                                            {nodes.map((node) => (
                                                <option key={node.id} value={String(node.id)}>
                                                    {node.name}
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                            Phone (Optional)
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="e.g. 0712345678"
                                            className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                                            value={freeVoucherForm.phone_number}
                                            onChange={(e) => setFreeVoucherForm({ ...freeVoucherForm, phone_number: e.target.value })}
                                        />
                                    </div>
                                </div>

                                <div className="pt-4 flex gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setShowFreeVoucherModal(false)}
                                        className="flex-1 px-4 py-2.5 border border-slate-200 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-50 transition-all"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isGeneratingFree}
                                        className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition-all shadow-lg shadow-emerald-600/20 disabled:opacity-50"
                                    >
                                        {isGeneratingFree ? <Loader2 size={18} className="animate-spin" /> : <Key size={18} />}
                                        Generate Free Voucher
                                    </button>
                                </div>
                            </form>
                        ) : (
                            <div className="p-6 text-center space-y-5">
                                <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
                                    <Check size={32} />
                                </div>
                                <div>
                                    <h4 className="text-xl font-black text-slate-900">Free Voucher Ready!</h4>
                                    <p className="text-sm text-slate-500 mt-1">
                                        Give this code to <strong>{freeVoucherForm.recipient}</strong> to enter in the <strong>M-Pesa Code</strong> tab on the hotspot portal.
                                    </p>
                                </div>

                                <div className="p-4 bg-slate-900 text-white rounded-2xl border border-slate-800">
                                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 block mb-1">
                                        FREE VIP ACCESS CODE
                                    </span>
                                    <div className="text-2xl font-mono font-black tracking-widest text-emerald-400">
                                        {freeVoucherResult.voucher?.code}
                                    </div>
                                </div>

                                <div className="flex gap-3">
                                    <button
                                        onClick={() => handleCopy(freeVoucherResult.voucher?.code || "", "free-code")}
                                        className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-sm flex items-center justify-center gap-2"
                                    >
                                        {copiedLink === "free-code" ? <Check size={16} /> : <Copy size={16} />}
                                        {copiedLink === "free-code" ? "Copied!" : "Copy Code"}
                                    </button>
                                    <button
                                        onClick={() => setShowFreeVoucherModal(false)}
                                        className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-sm"
                                    >
                                        Done
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* MODAL 2: RESCUE / ALLOCATE LOST PACKAGE */}
            {showRescueModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
                        <div className="bg-amber-500 text-white px-6 py-4 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-2">
                                <Sparkles size={22} className="text-yellow-200" />
                                <div>
                                    <h3 className="font-black text-lg leading-tight">Rescue / Allocate Delayed Package</h3>
                                    <p className="text-xs text-amber-100 font-medium">Issue active hotspot voucher for customers with pending/delayed payments</p>
                                </div>
                            </div>
                            <button onClick={() => setShowRescueModal(false)} className="p-1.5 hover:bg-amber-600 rounded-xl text-white transition-all">
                                <X size={20} />
                            </button>
                        </div>

                        {!rescueResult ? (
                            <form onSubmit={handleRescueVoucher} className="p-6 space-y-4 overflow-y-auto">
                                <div>
                                    <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                        Customer M-Pesa Phone Number *
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="e.g. 0712345678 or 254712345678"
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                                        value={rescueForm.phone_number}
                                        onChange={(e) => setRescueForm({ ...rescueForm, phone_number: e.target.value })}
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                            Select Package *
                                        </label>
                                        <select
                                            required
                                            className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                                            value={rescueForm.package_id}
                                            onChange={(e) => setRescueForm({ ...rescueForm, package_id: e.target.value })}
                                        >
                                            <option value="">-- Choose Package --</option>
                                            {packages.map((pkg) => (
                                                <option key={pkg.id} value={String(pkg.id)}>
                                                    {pkg.name} (KES {pkg.price} - {pkg.duration_label})
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                            Target MikroTik Router
                                        </label>
                                        <select
                                            className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                                            value={rescueForm.router_id}
                                            onChange={(e) => setRescueForm({ ...rescueForm, router_id: e.target.value })}
                                        >
                                            <option value="">Global / Any Router</option>
                                            {nodes.map((node) => (
                                                <option key={node.id} value={String(node.id)}>
                                                    {node.name}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                        M-Pesa Receipt / Code (Optional)
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="e.g. QKH827X91J or Delayed Payment"
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                                        value={rescueForm.mpesa_receipt}
                                        onChange={(e) => setRescueForm({ ...rescueForm, mpesa_receipt: e.target.value })}
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                        Notes / Reason
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="e.g. Paid KES 100 via M-Pesa, SMS delayed"
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                                        value={rescueForm.notes}
                                        onChange={(e) => setRescueForm({ ...rescueForm, notes: e.target.value })}
                                    />
                                </div>

                                <div className="pt-4 flex gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setShowRescueModal(false)}
                                        className="flex-1 px-4 py-2.5 border border-slate-200 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-50 transition-all"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isRescuing}
                                        className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-sm font-bold transition-all shadow-lg shadow-amber-500/20 disabled:opacity-50"
                                    >
                                        {isRescuing ? <Loader2 size={18} className="animate-spin" /> : <Zap size={18} />}
                                        Generate & Rescue Voucher
                                    </button>
                                </div>
                            </form>
                        ) : (
                            <div className="p-6 space-y-6 animate-in zoom-in-95">
                                <div className="text-center space-y-2">
                                    <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-2">
                                        <CheckCircle2 size={32} />
                                    </div>
                                    <h4 className="text-2xl font-black text-slate-900">Voucher Allocated!</h4>
                                    <p className="text-slate-500 text-sm font-medium">
                                        Active package issued for <strong>{rescueResult.voucher?.phone_number}</strong>
                                    </p>
                                </div>

                                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-bold text-slate-500">Voucher Code:</span>
                                        <span className="text-xl font-mono font-black text-blue-600 tracking-wider">
                                            {rescueResult.code}
                                        </span>
                                    </div>
                                    <div className="flex items-center justify-between text-xs font-bold">
                                        <span className="text-slate-500">Package:</span>
                                        <span className="text-slate-900">{rescueResult.voucher?.package_name}</span>
                                    </div>
                                    <div className="flex items-center justify-between text-xs font-bold">
                                        <span className="text-slate-500">Speed Limit:</span>
                                        <span className="text-slate-900">{rescueResult.voucher?.speed_limit}</span>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider">
                                        Ready-to-Send SMS Message:
                                    </label>
                                    <div className="p-3 bg-blue-50 border border-blue-100 rounded-xl text-xs text-blue-900 font-mono whitespace-pre-line">
                                        {rescueResult.sms_template}
                                    </div>
                                    <button
                                        onClick={() => handleCopy(rescueResult.sms_template, "sms-template")}
                                        className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 transition-all"
                                    >
                                        {copiedLink === "sms-template" ? <Check size={16} /> : <Copy size={16} />}
                                        Copy SMS to Send via WhatsApp / Phone
                                    </button>
                                </div>

                                <button
                                    onClick={() => {
                                        setRescueResult(null);
                                        setShowRescueModal(false);
                                    }}
                                    className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-sm transition-all"
                                >
                                    Done
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* MODAL 3: ADD PACKAGE (Clean Sectioned Form) */}
            {showAddPackageModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-slate-50 rounded-3xl shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
                        <div className="bg-white px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
                            <div>
                                <h3 className="font-black text-slate-900 text-lg">Create Internet Package</h3>
                                <p className="text-xs text-slate-500">Pick duration unit &amp; speed — label and minutes calculate automatically.</p>
                            </div>
                            <button onClick={() => setShowAddPackageModal(false)} className="p-2 hover:bg-slate-100 rounded-xl text-slate-400">
                                <X size={20} />
                            </button>
                        </div>
                        <form onSubmit={handleAddPackage} className="p-5 space-y-4 overflow-y-auto">
                            {/* Section 1: Identity */}
                            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
                                <p className="text-xs font-black text-slate-800">Identity</p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-600 mb-1">Name *</label>
                                        <input
                                            type="text"
                                            required
                                            placeholder="e.g. Home 10 Mbps or 1 Day Unlimited"
                                            className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                            value={newPackage.name}
                                            onChange={(e) => setNewPackage({ ...newPackage, name: e.target.value })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-600 mb-1">Type *</label>
                                        <select
                                            className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                            value={newPackage.packageType}
                                            onChange={(e) => setNewPackage({ ...newPackage, packageType: e.target.value as "hotspot" | "pppoe" })}
                                        >
                                            <option value="hotspot">Hotspot</option>
                                            <option value="pppoe">PPPoE</option>
                                        </select>
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-600 mb-1.5">Availability</label>
                                    <div className="grid grid-cols-3 gap-2">
                                        {([
                                            { id: "live", title: "Live", desc: "Visible to customers" },
                                            { id: "hidden", title: "Hidden", desc: "Admin assign only" },
                                            { id: "off", title: "Off", desc: "Disabled" },
                                        ] as const).map((opt) => (
                                            <button
                                                key={opt.id}
                                                type="button"
                                                onClick={() => setNewPackage({ ...newPackage, availability: opt.id })}
                                                className={`text-left p-2.5 rounded-xl border transition ${
                                                    newPackage.availability === opt.id
                                                        ? "border-blue-600 bg-blue-50/60"
                                                        : "border-slate-200 bg-white hover:bg-slate-50"
                                                }`}
                                            >
                                                <p className="text-xs font-black text-slate-900">{opt.title}</p>
                                                <p className="text-[10px] text-slate-500">{opt.desc}</p>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {/* Section 2: Pricing & Duration */}
                            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                                <p className="text-xs font-black text-slate-800">Pricing</p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-600 mb-1">Price (Ksh) *</label>
                                        <input
                                            type="number"
                                            min="0"
                                            required
                                            className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                            value={newPackage.price}
                                            onChange={(e) => setNewPackage({ ...newPackage, price: Number(e.target.value) })}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-600 mb-1">Duration *</label>
                                        <div className="flex gap-2">
                                            <input
                                                type="number"
                                                min="1"
                                                required
                                                className="w-24 px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                                value={newPackage.durationValue}
                                                onChange={(e) => updateNewPkgDuration(e.target.value, newPackage.durationUnit)}
                                            />
                                            <select
                                                className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                                value={newPackage.durationUnit}
                                                onChange={(e) => updateNewPkgDuration(newPackage.durationValue, e.target.value as DurationUnit)}
                                            >
                                                <option value="Minutes">Minutes</option>
                                                <option value="Hours">Hours</option>
                                                <option value="Days">Days</option>
                                                <option value="Weeks">Weeks</option>
                                                <option value="Months">Months</option>
                                                <option value="Years">Years</option>
                                            </select>
                                        </div>
                                        <div className="flex flex-wrap gap-1 mt-1.5">
                                            {DURATION_PRESETS.map((preset) => (
                                                <button
                                                    key={preset.label}
                                                    type="button"
                                                    onClick={() => updateNewPkgDuration(preset.value, preset.unit)}
                                                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition ${
                                                        newPackage.duration_minutes === preset.value * DURATION_MULTIPLIER[preset.unit]
                                                            ? "bg-blue-600 text-white border-blue-600"
                                                            : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                                                    }`}
                                                >
                                                    {preset.label}
                                                </button>
                                            ))}
                                        </div>
                                        <p className="text-[10px] text-slate-400 mt-1">
                                            Saves as <span className="font-bold text-slate-600">{newPackage.duration_label}</span> ({newPackage.duration_minutes} mins)
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* Section 3: Speed */}
                            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                                <p className="text-xs font-black text-slate-800">Speed</p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-600 mb-1">Rate-limit *</label>
                                        <input
                                            type="text"
                                            required
                                            placeholder="5M/5M"
                                            className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                            value={newPackage.speed_limit}
                                            onChange={(e) => setNewPackage({ ...newPackage, speed_limit: e.target.value })}
                                        />
                                        <p className="text-[10px] text-slate-400 mt-1">Upload/Download, e.g. 2M/10M is 2M up, 10M down.</p>
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-bold text-slate-600 mb-1">Devices per account *</label>
                                        <input
                                            type="number"
                                            required
                                            min="1"
                                            className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                            value={newPackage.device_limit}
                                            onChange={(e) => setNewPackage({ ...newPackage, device_limit: Number(e.target.value) })}
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Section 4: NAS Restriction */}
                            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
                                <p className="text-xs font-black text-slate-800">NAS restriction <span className="font-normal text-slate-400">optional</span></p>
                                <select
                                    className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                    value={newPackage.router_id}
                                    onChange={(e) => setNewPackage({ ...newPackage, router_id: e.target.value })}
                                >
                                    <option value="">All Routers (Every NAS)</option>
                                    {nodes.map((node) => (
                                        <option key={node.id} value={String(node.id)}>{node.name}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="pt-2 flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setShowAddPackageModal(false)}
                                    className="flex-1 px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-100"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSaving}
                                    className="flex-1 px-4 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-bold hover:bg-blue-700 transition-all shadow-md shadow-blue-500/20 disabled:opacity-50"
                                >
                                    Save Package
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* MODAL: EDIT PACKAGE */}
            {showEditPackageModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
                        <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-6 py-4 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-2">
                                <Pencil size={20} />
                                <div>
                                    <h3 className="font-black text-lg leading-tight">Edit Package</h3>
                                    <p className="text-xs text-blue-200 font-medium">Update pricing, speed, duration &amp; limits</p>
                                </div>
                            </div>
                            <button onClick={() => setShowEditPackageModal(false)} className="p-1.5 hover:bg-white/20 rounded-xl text-white transition-all">
                                <X size={20} />
                            </button>
                        </div>
                        <form onSubmit={handleEditPackage} className="p-6 space-y-4 overflow-y-auto">
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Package Name</label>
                                <input
                                    type="text"
                                    required
                                    placeholder="e.g. 6 Hours Student Pass"
                                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                    value={editPackage.name}
                                    onChange={(e) => setEditPackage({ ...editPackage, name: e.target.value })}
                                />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Price (KES)</label>
                                    <input
                                        type="number"
                                        min="0"
                                        required
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                        value={editPackage.price}
                                        onChange={(e) => setEditPackage({ ...editPackage, price: Number(e.target.value) })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Duration</label>
                                    <div className="flex gap-2">
                                        <input
                                            type="number"
                                            min="1"
                                            required
                                            className="w-20 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                            value={editPackage.durationValue}
                                            onChange={(e) => updateEditPkgDuration(e.target.value, editPackage.durationUnit)}
                                        />
                                        <select
                                            className="flex-1 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                            value={editPackage.durationUnit}
                                            onChange={(e) => updateEditPkgDuration(editPackage.durationValue, e.target.value as DurationUnit)}
                                        >
                                            <option value="Minutes">Minutes</option>
                                            <option value="Hours">Hours</option>
                                            <option value="Days">Days</option>
                                            <option value="Weeks">Weeks</option>
                                            <option value="Months">Months</option>
                                            <option value="Years">Years</option>
                                        </select>
                                    </div>
                                    <div className="flex flex-wrap gap-1 mt-1.5">
                                        {DURATION_PRESETS.map((preset) => (
                                            <button
                                                key={preset.label}
                                                type="button"
                                                onClick={() => updateEditPkgDuration(preset.value, preset.unit)}
                                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition ${
                                                    editPackage.duration_minutes === preset.value * DURATION_MULTIPLIER[preset.unit]
                                                        ? "bg-blue-600 text-white border-blue-600"
                                                        : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                                                }`}
                                            >
                                                {preset.label}
                                            </button>
                                        ))}
                                    </div>
                                    <p className="text-[10px] text-slate-400 mt-1">
                                        Saves as <span className="font-bold text-slate-600">{editPackage.duration_label}</span> ({editPackage.duration_minutes} mins)
                                    </p>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Speed Limit</label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="e.g. 5M/5M"
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                        value={editPackage.speed_limit}
                                        onChange={(e) => setEditPackage({ ...editPackage, speed_limit: e.target.value })}
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Device Limit</label>
                                    <input
                                        type="number"
                                        required
                                        min="1"
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                        value={editPackage.device_limit}
                                        onChange={(e) => setEditPackage({ ...editPackage, device_limit: Number(e.target.value) })}
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Target Router</label>
                                    <select
                                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                                        value={editPackage.router_id}
                                        onChange={(e) => setEditPackage({ ...editPackage, router_id: e.target.value })}
                                    >
                                        <option value="">Global (All Routers)</option>
                                        {nodes.map((node) => (
                                            <option key={node.id} value={String(node.id)}>{node.name}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            {/* Active/Inactive Toggle */}
                            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <span className="text-sm font-bold text-slate-700">Package Status</span>
                                        <p className="text-xs text-slate-500 mt-0.5">
                                            {editPackage.is_active ? "Visible to customers on the captive portal" : "Hidden from the captive portal buy page"}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setEditPackage({ ...editPackage, is_active: !editPackage.is_active })}
                                        className={`relative w-12 h-7 rounded-full transition-all duration-300 ${
                                            editPackage.is_active ? "bg-emerald-500" : "bg-slate-300"
                                        }`}
                                    >
                                        <span
                                            className={`absolute top-0.5 w-6 h-6 bg-white rounded-full shadow-md transition-all duration-300 ${
                                                editPackage.is_active ? "left-[22px]" : "left-0.5"
                                            }`}
                                        />
                                    </button>
                                </div>
                            </div>

                            <div className="pt-4 flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setShowEditPackageModal(false)}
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

            {/* MODAL 4: ROUTEROS CONFIGURATION SCRIPT */}
            {showScriptModal && (() => {
                const routerScript = buildMikrotikHotspotScript(
                    showScriptModal.id,
                    showScriptModal.name,
                    getPortalUrl(showScriptModal.id),
                    showScriptModal.isp_id,
                    setupInfo?.syncToken
                );
                const oneLineCmd = buildOneLineProvisionCommand(showScriptModal.id, setupInfo?.setupKey);
                return (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-slate-900 text-slate-100 rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden animate-in zoom-in-95 duration-200 border border-slate-800">
                        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Terminal className="text-emerald-400" size={20} />
                                <h3 className="font-black text-white text-base">
                                    RouterOS Hotspot Script for {showScriptModal.name}
                                </h3>
                            </div>
                            <button onClick={() => setShowScriptModal(null)} className="p-2 hover:bg-slate-800 rounded-xl text-slate-400">
                                <X size={20} />
                            </button>
                        </div>
                        <div className="p-6 space-y-4">
                            <div className="p-4 bg-emerald-950/60 rounded-2xl border border-emerald-700/60 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-black uppercase tracking-wider text-emerald-400">
                                        Recommended: 1-Line Auto-Setup Command
                                    </span>
                                    <button
                                        onClick={() => handleCopy(oneLineCmd, "router-one-liner")}
                                        className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded-full text-[11px] flex items-center gap-1.5"
                                    >
                                        {copiedLink === "router-one-liner" ? <Check size={13} /> : <Copy size={13} />}
                                        {copiedLink === "router-one-liner" ? "Copied!" : "Copy 1-Line Command"}
                                    </button>
                                </div>
                                <pre className="text-emerald-200 font-mono text-[11px] whitespace-pre-wrap break-all leading-relaxed">
{oneLineCmd}
                                </pre>
                            </div>
                            <p className="text-xs text-slate-400">
                                Or copy the Full Script below and paste it into WinBox Terminal (replaces MikroTik login.html with your package store and enables Walled Garden).
                            </p>
                            <pre className="p-4 bg-slate-950 rounded-2xl border border-slate-800/80 text-emerald-400 font-mono text-xs overflow-x-auto max-h-60 whitespace-pre leading-relaxed">
{routerScript}
                            </pre>
                            <div className="flex gap-3 pt-2">
                                <button
                                    onClick={() => handleCopy(routerScript, "router-script")}
                                    className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2"
                                >
                                    {copiedLink === "router-script" ? <Check size={16} /> : <Copy size={16} />}
                                    {copiedLink === "router-script" ? "Copied Full Script!" : "Copy Full Script to Clipboard"}
                                </button>
                                <button
                                    onClick={() => setShowScriptModal(null)}
                                    className="px-6 py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl text-xs"
                                >
                                    Close
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
                );
            })()}

            {/* MODAL 5: QR CODE MODAL */}
            {showQrModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
                    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-200 text-center p-8 space-y-6">
                        <div className="space-y-1">
                            <h3 className="font-extrabold text-xl text-slate-900">{showQrModal.name}</h3>
                            <p className="text-xs text-slate-500 font-bold">Hotspot Captive Portal Signage</p>
                        </div>

                        {/* Generates a QR Code image using dynamic public API */}
                        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 inline-block mx-auto">
                            <img
                                src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(showQrModal.portalUrl)}`}
                                alt="Hotspot QR Code"
                                className="w-48 h-48 rounded-xl shadow-inner mx-auto"
                            />
                        </div>

                        <p className="text-xs font-mono text-slate-500 break-all px-2">
                            {showQrModal.portalUrl}
                        </p>

                        <div className="flex gap-2">
                            <button
                                onClick={() => handleCopy(showQrModal.portalUrl, "qr-link")}
                                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
                            >
                                {copiedLink === "qr-link" ? <Check size={16} /> : <Copy size={16} />}
                                Copy Link
                            </button>
                            <button
                                onClick={() => setShowQrModal(null)}
                                className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
