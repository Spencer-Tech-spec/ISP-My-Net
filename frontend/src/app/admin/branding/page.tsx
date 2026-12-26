"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
    Check,
    ExternalLink,
    Image as ImageIcon,
    Loader2,
    Palette,
    Phone,
    Save,
    ShieldCheck,
    Sparkles,
    Trash2,
    Upload,
    Wifi,
} from "lucide-react";
import { createClient } from "@/lib/supabase";
import { authHeaders } from "@/lib/authFetch";
import { getClientTenantContext } from "@/utils/tenant";
import SettingsSidebar from "@/components/SettingsSidebar";

const PRESET_COLORS = [
    { name: "Royal Purple", hex: "#7C3AED" },
    { name: "Vibrant Orange", hex: "#EA580C" },
    { name: "Emerald Green", hex: "#10B981" },
    { name: "Electric Blue", hex: "#3B82F6" },
    { name: "Deep Slate", hex: "#0F172A" },
];

const FONT_OPTIONS = [
    "Plus Jakarta Sans",
    "Inter",
    "Hanken Grotesk",
    "DM Sans",
    "System UI",
];

export default function BrandingPage() {
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [ispId, setIspId] = useState<string | null>(null);
    const [authUser, setAuthUser] = useState<{ id: string; email?: string } | null>(null);
    const [isSuperAdminUser, setIsSuperAdminUser] = useState(false);
    const [tenantOptions, setTenantOptions] = useState<{ id: string; company_name: string; owner_email?: string }[]>([]);
    const [toast, setToast] = useState<{ type: "success" | "warn" | "error"; text: string } | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const [brand, setBrand] = useState({
        network_name: "",
        brand_logo_url: "",
        brand_color: "#7C3AED",
        brand_font: "Plus Jakarta Sans",
        support_phone: "",
        support_email: "",
        require_terms: false,
        terms_text: "By connecting, you agree to use this WiFi service responsibly.",
    });

    const supabase = createClient();

    const loadBrandingForTarget = async (targetId: string | null, userObj?: { id: string; email?: string } | null) => {
        const params = new URLSearchParams();
        if (targetId) params.set("isp_id", targetId);
        if (userObj?.id) params.set("owner_id", userObj.id);
        if (userObj?.email) params.set("email", userObj.email);
        if (!params.toString()) return;

        const res = await fetch(`/api/branding?${params.toString()}`);
        if (res.ok) {
            const json = await res.json();
            if (json.branding) {
                if (json.branding.isp_id) setIspId(json.branding.isp_id);
                setBrand((prev) => ({
                    ...prev,
                    ...json.branding,
                }));
            }
        }
    };

    useEffect(() => {
        const loadBranding = async () => {
            setLoading(true);
            try {
                const { isSuperAdmin, ispId: resolvedId, user } = await getClientTenantContext(supabase);
                setIsSuperAdminUser(isSuperAdmin);
                if (user) setAuthUser({ id: user.id, email: user.email });

                const storedIspId = typeof window !== "undefined" ? localStorage.getItem("impersonate_isp_id") : null;
                let targetId = storedIspId || resolvedId;

                if (isSuperAdmin) {
                    const listRes = await fetch("/api/branding?list=true", { headers: await authHeaders(supabase) });
                    if (listRes.ok) {
                        const listJson = await listRes.json();
                        const list = listJson.tenants || [];
                        setTenantOptions(list);
                        if (!targetId && list.length > 0) {
                            targetId = list[0].id;
                        }
                    }
                }

                if (targetId) setIspId(targetId);
                await loadBrandingForTarget(targetId, user);
            } catch (e) {
                console.error("Failed to load branding:", e);
            } finally {
                setLoading(false);
            }
        };
        loadBranding();
    }, [supabase]);

    useEffect(() => {
        if (toast) {
            const t = setTimeout(() => setToast(null), 5000);
            return () => clearTimeout(t);
        }
    }, [toast]);

    const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (file.size > 1.5 * 1024 * 1024) {
            setToast({ type: "error", text: "Logo file must be under 1.5 MB." });
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === "string") {
                setBrand((prev) => ({ ...prev, brand_logo_url: reader.result as string }));
            }
        };
        reader.readAsDataURL(file);
    };

    const handleSave = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        setSaving(true);
        setToast(null);
        try {
            const res = await fetch("/api/branding", {
                method: "POST",
                headers: { "Content-Type": "application/json", ...(await authHeaders(supabase)) },
                body: JSON.stringify({
                    isp_id: ispId || undefined,
                    owner_id: authUser?.id || undefined,
                    owner_email: authUser?.email || undefined,
                    ...brand,
                }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Failed to save brand settings");

            const savedIspId = data.branding?.isp_id || ispId;
            if (savedIspId) {
                setIspId(savedIspId);
                if (typeof window !== "undefined") {
                    localStorage.setItem(`isp_brand_${savedIspId}`, JSON.stringify(brand));
                    window.dispatchEvent(new Event("isp-branding-updated"));
                }
            }

            setToast({
                type: data.partial ? "warn" : "success",
                text: data.message || "Captive portal design saved immediately (100% free)!",
            });
        } catch (err: any) {
            setToast({ type: "error", text: err.message || "Could not save branding." });
        } finally {
            setSaving(false);
        }
    };

    const handleTenantSwitch = async (newId: string) => {
        setIspId(newId);
        if (typeof window !== "undefined") {
            localStorage.setItem("impersonate_isp_id", newId);
        }
        await loadBrandingForTarget(newId, authUser);
    };

    if (loading) {
        return (
            <div className="flex h-[60vh] items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
            </div>
        );
    }

    return (
        <div className="space-y-6 pb-12 font-sans animate-in fade-in duration-300">
            <div className="flex items-center gap-2 text-xs text-slate-500">
                <Link href="/admin/settings" className="hover:text-slate-900 font-medium">Settings</Link>
                <span>/</span>
                <span className="font-bold text-slate-800">Branding</span>
            </div>

            <div className="flex flex-col lg:flex-row gap-6">
                <SettingsSidebar activeKey="branding" />

                <div className="flex-1 min-w-0 space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                        Your <span style={{ color: brand.brand_color }}>brand.</span>
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                        Customize your ISP name, logo, accent color, support contact, and portal terms.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <Link
                        href={ispId ? `/hotspot?isp_id=${encodeURIComponent(ispId)}` : "/hotspot"}
                        target="_blank"
                        className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5"
                    >
                        <ExternalLink size={14} /> Preview Live Portal
                    </Link>
                    <Link
                        href="/admin/network"
                        className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5"
                    >
                        <ExternalLink size={14} /> Captive Links
                    </Link>
                    <button
                        type="button"
                        onClick={() => handleSave()}
                        disabled={saving}
                        className="px-5 py-2.5 rounded-xl text-white text-xs font-black tracking-wide shadow-md transition flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                        style={{ backgroundColor: brand.brand_color || "#7C3AED" }}
                    >
                        {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                        {saving ? "Saving..." : "Save Branding Free"}
                    </button>
                </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <Sparkles size={15} />
                    </div>
                    <div>
                        <p className="text-xs font-black text-emerald-900">
                            Captive Portal Designer — 100% Free &amp; Included (KES 0)
                        </p>
                        <p className="text-[11px] text-emerald-700">
                            Design your portal freely and save immediately with zero charges. Only your end customers pay for internet packages.
                        </p>
                    </div>
                </div>
                {isSuperAdminUser && tenantOptions.length > 0 && (
                    <select
                        value={ispId || ""}
                        onChange={(e) => handleTenantSwitch(e.target.value)}
                        className="px-3 py-1.5 rounded-xl border border-emerald-300 bg-white text-xs font-bold text-slate-800"
                    >
                        {tenantOptions.map((t) => (
                            <option key={t.id} value={t.id}>
                                ISP: {t.company_name || t.owner_email || t.id}
                            </option>
                        ))}
                    </select>
                )}
            </div>

            {toast && (
                <div className={`p-4 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
                    toast.type === "success"
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : toast.type === "warn"
                        ? "bg-amber-50 border-amber-200 text-amber-800"
                        : "bg-rose-50 border-rose-200 text-rose-700"
                }`}>
                    <Check size={16} />
                    <span>{toast.text}</span>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left 2 cols: Form Cards */}
                <form onSubmit={handleSave} className="lg:col-span-2 space-y-6">
                    {/* 1. Identity */}
                    <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-xs">
                        <div>
                            <h2 className="text-base font-black text-slate-900">Identity</h2>
                            <p className="text-xs text-slate-500">
                                Used on your captive portal, vouchers, invoices, and admin workspace.
                            </p>
                        </div>

                        {/* Logo & Network Name row */}
                        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                            <div
                                onClick={() => fileInputRef.current?.click()}
                                className="w-20 h-20 rounded-2xl border-2 border-dashed border-slate-200 hover:border-purple-400 bg-slate-50 flex flex-col items-center justify-center cursor-pointer overflow-hidden shrink-0 transition"
                                title="Click to upload logo"
                            >
                                {brand.brand_logo_url ? (
                                    <img
                                        src={brand.brand_logo_url}
                                        alt="Brand Logo"
                                        className="w-full h-full object-contain p-1.5"
                                    />
                                ) : (
                                    <div className="text-center p-2">
                                        <Upload size={18} className="mx-auto text-slate-400" />
                                        <span className="text-[10px] font-bold text-slate-400 block mt-1">Logo</span>
                                    </div>
                                )}
                            </div>
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                                onChange={handleLogoUpload}
                                className="hidden"
                            />

                            <div className="flex-1 w-full space-y-1.5">
                                <label className="text-xs font-bold text-slate-700">Network name</label>
                                <input
                                    type="text"
                                    value={brand.network_name}
                                    onChange={(e) => setBrand({ ...brand, network_name: e.target.value })}
                                    placeholder="e.g. INFINITY NETWORKS"
                                    className="w-full px-4 py-2.5 rounded-xl bg-white border border-slate-200 focus:ring-2 focus:ring-purple-500/20 outline-none font-bold text-slate-900 text-sm"
                                />
                                <p className="text-[11px] text-slate-400">
                                    Shown wherever subscribers see your brand.{" "}
                                    {brand.brand_logo_url && (
                                        <button
                                            type="button"
                                            onClick={() => setBrand({ ...brand, brand_logo_url: "" })}
                                            className="text-rose-500 hover:underline font-semibold inline-flex items-center gap-1 ml-1"
                                        >
                                            <Trash2 size={11} /> Remove logo
                                        </button>
                                    )}
                                </p>
                            </div>
                        </div>

                        {/* Brand Colour & Font */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                            <div className="space-y-2">
                                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                                    <Palette size={13} /> Brand colour
                                </label>
                                <div className="flex items-center gap-2">
                                    <input
                                        type="color"
                                        value={brand.brand_color}
                                        onChange={(e) => setBrand({ ...brand, brand_color: e.target.value })}
                                        className="w-10 h-10 rounded-xl border border-slate-200 cursor-pointer p-0.5 bg-white"
                                    />
                                    <input
                                        type="text"
                                        value={brand.brand_color}
                                        onChange={(e) => setBrand({ ...brand, brand_color: e.target.value })}
                                        className="flex-1 px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs font-bold text-slate-800 uppercase"
                                    />
                                </div>
                                <div className="flex items-center gap-1.5 pt-1">
                                    {PRESET_COLORS.map((c) => (
                                        <button
                                            key={c.hex}
                                            type="button"
                                            title={c.name}
                                            onClick={() => setBrand({ ...brand, brand_color: c.hex })}
                                            className={`w-6 h-6 rounded-full border-2 transition ${
                                                brand.brand_color.toUpperCase() === c.hex ? "border-slate-900 scale-110" : "border-white shadow-xs"
                                            }`}
                                            style={{ backgroundColor: c.hex }}
                                        />
                                    ))}
                                </div>
                            </div>

                            <div className="space-y-2">
                                <label className="text-xs font-bold text-slate-700">Font</label>
                                <select
                                    value={brand.brand_font}
                                    onChange={(e) => setBrand({ ...brand, brand_font: e.target.value })}
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800"
                                >
                                    {FONT_OPTIONS.map((f) => (
                                        <option key={f} value={f}>{f}</option>
                                    ))}
                                </select>
                                <p className="text-[11px] text-slate-400">
                                    Applied across your operator dashboard and captive portal.
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* 2. Support Contact */}
                    <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-xs">
                        <div>
                            <h2 className="text-base font-black text-slate-900">Support contact</h2>
                            <p className="text-xs text-slate-500">
                                Surfaced on the captive portal and in SMS receipts so customers know how to reach you.
                            </p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-slate-700">Support phone</label>
                                <input
                                    type="text"
                                    value={brand.support_phone}
                                    onChange={(e) => setBrand({ ...brand, support_phone: e.target.value })}
                                    placeholder="+254712345678"
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-800"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold text-slate-700">Support email</label>
                                <input
                                    type="email"
                                    value={brand.support_email}
                                    onChange={(e) => setBrand({ ...brand, support_email: e.target.value })}
                                    placeholder="support@yourisp.co.ke"
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-800"
                                />
                            </div>
                        </div>
                    </div>

                    {/* 3. Terms & Conditions */}
                    <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-xs">
                        <div className="flex items-center justify-between gap-4">
                            <div>
                                <h2 className="text-base font-black text-slate-900">Terms &amp; conditions</h2>
                                <p className="text-xs text-slate-500">
                                    When enabled, subscribers must accept your T&amp;C before paying or signing in.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setBrand({ ...brand, require_terms: !brand.require_terms })}
                                className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
                                    brand.require_terms ? "bg-emerald-500" : "bg-slate-300"
                                }`}
                            >
                                <span
                                    className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                                        brand.require_terms ? "translate-x-5" : "translate-x-0"
                                    }`}
                                />
                            </button>
                        </div>

                        {brand.require_terms && (
                            <div className="space-y-1.5 pt-2">
                                <label className="text-xs font-bold text-slate-700">Portal acceptance text</label>
                                <textarea
                                    rows={2}
                                    value={brand.terms_text}
                                    onChange={(e) => setBrand({ ...brand, terms_text: e.target.value })}
                                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700"
                                />
                            </div>
                        )}
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1">
                        <span className="text-xs font-semibold text-emerald-700">
                            Saves directly to your live hotspot captive portal at zero fee.
                        </span>
                        <button
                            type="submit"
                            disabled={saving}
                            className="px-6 py-3 rounded-xl text-white text-xs font-black tracking-wide shadow-md transition flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                            style={{ backgroundColor: brand.brand_color || "#7C3AED" }}
                        >
                            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                            {saving ? "Saving Portal..." : "Save Captive Portal Now"}
                        </button>
                    </div>
                </form>

                {/* Right Col: Live Captive Portal Preview */}
                <div className="space-y-4">
                    <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs sticky top-24 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                                <ImageIcon size={13} /> Captive Portal Preview
                            </p>
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-black uppercase">
                                Customer View
                            </span>
                        </div>
                        <div
                            className="rounded-2xl bg-[#0B1020] text-white p-4 space-y-4 border border-slate-800"
                            style={{ fontFamily: brand.brand_font }}
                        >
                            {/* Portal Header */}
                            <div className="flex items-center gap-3 pb-3 border-b border-white/10">
                                {brand.brand_logo_url ? (
                                    <img
                                        src={brand.brand_logo_url}
                                        alt="Preview Logo"
                                        className="w-10 h-10 rounded-xl object-contain bg-white p-1"
                                    />
                                ) : (
                                    <div
                                        className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                                        style={{ backgroundColor: brand.brand_color }}
                                    >
                                        <Wifi size={18} className="text-white" />
                                    </div>
                                )}
                                <div className="min-w-0">
                                    <p className="font-black text-sm truncate">
                                        {brand.network_name || "Your ISP Name"}
                                    </p>
                                    <p className="text-[10px] text-emerald-400 font-semibold">● WiFi Hotspot Connected</p>
                                </div>
                            </div>

                            {/* Sample Package */}
                            <div
                                className="p-3 rounded-xl border-2 bg-white/5"
                                style={{ borderColor: brand.brand_color }}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span
                                        className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full text-white"
                                        style={{ backgroundColor: brand.brand_color }}
                                    >
                                        SAMPLE PACKAGE
                                    </span>
                                    <span className="text-[9px] text-slate-400">Preview only</span>
                                </div>
                                <p className="font-bold text-xs mt-1.5">Unlimited 1 Day</p>
                                <p className="font-black text-base mt-0.5">Your Package Price</p>
                            </div>

                            {brand.require_terms && (
                                <label className="flex items-start gap-2 text-[10px] text-slate-300">
                                    <input type="checkbox" checked readOnly className="mt-0.5" />
                                    <span>{brand.terms_text}</span>
                                </label>
                            )}

                            <div
                                className="w-full py-2.5 rounded-xl text-xs font-black text-white text-center opacity-95 select-none"
                                style={{ backgroundColor: brand.brand_color }}
                            >
                                Subscriber Pay Button Preview
                            </div>

                            {(brand.support_phone || brand.support_email) && (
                                <div className="pt-2 border-t border-white/10 text-[10px] text-slate-400 flex items-center justify-between">
                                    <span className="flex items-center gap-1">
                                        <Phone size={10} /> {brand.support_phone || brand.support_email}
                                    </span>
                                    <ShieldCheck size={12} className="text-emerald-400" />
                                </div>
                            )}
                        </div>

                        <button
                            type="button"
                            onClick={() => handleSave()}
                            disabled={saving}
                            className="w-full py-2.5 rounded-xl text-white text-xs font-black tracking-wide shadow-sm transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                            style={{ backgroundColor: brand.brand_color || "#7C3AED" }}
                        >
                            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                            {saving ? "Saving..." : "Save Portal Design (Free)"}
                        </button>
                    </div>
                </div>
            </div>
                </div>
            </div>
        </div>
    );
}
