"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
    ArrowLeft,
    ArrowRight,
    Check,
    ChevronDown,
    ChevronRight,
    Copy,
    ExternalLink,
    Loader2,
    Mail,
    MessageCircle,
    Router,
    Send,
    ShieldAlert,
    Wifi,
} from "lucide-react";
import { createClient } from "@/lib/supabase";
import { getClientTenantContext } from "@/utils/tenant";
import { buildMikrotikHotspotScript, buildOneLineProvisionCommand, getCanonicalPortalUrl } from "@/utils/mikrotikScript";

export default function LinkMikroTikWizardPage() {
    const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
    const [deviceType, setDeviceType] = useState<"MikroTik" | "TP-Link Omada">("MikroTik");
    const [routerName, setRouterName] = useState("");
    const [host, setHost] = useState("");
    const [port, setPort] = useState(8728);
    const [username, setUsername] = useState("admin");
    const [password, setPassword] = useState("");
    const [location, setLocation] = useState("");

    const [saving, setSaving] = useState(false);
    const [createdRouter, setCreatedRouter] = useState<any>(null);
    const [scriptText, setScriptText] = useState("");
    const [portalUrl, setPortalUrl] = useState("");
    const [copied, setCopied] = useState(false);
    const [copiedOneLiner, setCopiedOneLiner] = useState(false);
    const [sendMenuOpen, setSendMenuOpen] = useState(false);
    const [openFaq, setOpenFaq] = useState<string | null>(null);
    const [enableHotspot, setEnableHotspot] = useState(true);
    const [enablePppoe, setEnablePppoe] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const supabase = createClient();

    const getApiBase = () => {
        if (typeof window !== "undefined" && window.location.hostname !== "localhost" && window.location.hostname !== "127.0.0.1") {
            return "/backend-api";
        }
        return process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
    };

    const buildFallbackScript = (rid: number, rname: string, pUrl: string, ispIdVal?: string | null) =>
        buildMikrotikHotspotScript(rid, rname, pUrl, ispIdVal);

    const handleStep1Submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!routerName.trim()) {
            setErrorMsg("Router Identity / Name is required.");
            return;
        }
        if (!host.trim()) {
            setErrorMsg("Router IP or Cloud DDNS Host is required.");
            return;
        }
        setErrorMsg(null);
        setSaving(true);

        try {
            const { ispId } = await getClientTenantContext(supabase);
            const storedIspId = typeof window !== "undefined" ? localStorage.getItem("impersonate_isp_id") : null;
            const targetIspId = storedIspId || ispId || null;

            const payload: any = {
                name: routerName.trim(),
                host: host.trim(),
                port: Number(port) || 8728,
                username: username.trim() || "admin",
                password: password,
                router_type: deviceType,
                hotspot_name: routerName.trim(),
                location: location.trim(),
            };
            if (targetIspId) payload.isp_id = targetIspId;

            let { data, error } = await supabase.from("mikrotik_routers").insert(payload).select().single();
            if (error && (error.message?.includes("column") || error.code === "PGRST204")) {
                const core: any = {
                    name: payload.name,
                    host: payload.host,
                    port: payload.port,
                    username: payload.username,
                    password: payload.password,
                };
                if (targetIspId && !error.message?.includes("isp_id")) core.isp_id = targetIspId;
                const fb = await supabase.from("mikrotik_routers").insert(core).select().single();
                data = fb.data;
                error = fb.error;
            }
            if (error) throw error;

            setCreatedRouter(data);
            const currentOrigin = typeof window !== "undefined" ? window.location.origin : "https://www.ispmynet.site";
            const generatedPortal = getCanonicalPortalUrl(data.id, currentOrigin);
            setPortalUrl(generatedPortal);

            // Try fetching authoritative script from backend, ignoring stale legacy URLs
            try {
                const res = await fetch(`${getApiBase()}/api/mikrotik/generate-script/${data.id}`);
                if (res.ok) {
                    const j = await res.json();
                    const backendScript: string = j.script || "";
                    const isFreshScript =
                        backendScript.includes("www.ispmynet.site") &&
                        backendScript.includes("walled-garden ip") &&
                        backendScript.includes("mynet-heartbeat") &&
                        backendScript.includes("html-directory-override") &&
                        !/isp-my-net-vkvs\.vercel\.app/i.test(backendScript);
                    setScriptText(isFreshScript ? backendScript : buildFallbackScript(data.id, data.name, generatedPortal, data.isp_id || targetIspId));
                } else {
                    setScriptText(buildFallbackScript(data.id, data.name, generatedPortal, data.isp_id || targetIspId));
                }
            } catch {
                setScriptText(buildFallbackScript(data.id, data.name, generatedPortal, data.isp_id || targetIspId));
            }

            setStep(2);
        } catch (err: any) {
            setErrorMsg(err.message || "Failed to register router.");
        } finally {
            setSaving(false);
        }
    };

    const oneLineCommand = createdRouter?.id ? buildOneLineProvisionCommand(createdRouter.id) : "";

    const copyOneLiner = () => {
        if (!oneLineCommand) return;
        navigator.clipboard?.writeText(oneLineCommand);
        setCopiedOneLiner(true);
        setTimeout(() => setCopiedOneLiner(false), 2500);
    };

    const copyCommand = () => {
        navigator.clipboard?.writeText(scriptText);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
    };

    const whatsappHref = `https://wa.me/?text=${encodeURIComponent(
        `MyNet MikroTik Setup Script for ${routerName} (#${createdRouter?.id || ""}):\n\n${scriptText}`
    )}`;
    const mailtoHref = `mailto:?subject=${encodeURIComponent(
        `MikroTik Script for ${routerName}`
    )}&body=${encodeURIComponent(scriptText)}`;

    return (
        <div className="max-w-3xl mx-auto space-y-6 pb-14 font-sans">
            {/* Breadcrumb */}
            <div className="flex items-center gap-2 text-xs text-slate-500">
                <Link href="/admin/network" className="hover:text-slate-900 font-medium flex items-center gap-1">
                    <ArrowLeft size={13} /> NAS / Routers
                </Link>
                <span>/</span>
                <span className="font-bold text-slate-800">Link MikroTik</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                Link a <span className="text-orange-500">MikroTik.</span>
            </h1>

            {/* 4-Step Progress Bar */}
            <div className="grid grid-cols-4 gap-2 bg-white p-3 rounded-2xl border border-slate-200 shadow-xs">
                {[
                    { n: 1, label: "Identity" },
                    { n: 2, label: "Provision" },
                    { n: 3, label: "Services" },
                    { n: 4, label: "Done" },
                ].map((s) => {
                    const done = step > s.n;
                    const active = step === s.n;
                    return (
                        <div key={s.n} className="flex items-center gap-2">
                            <span
                                className={`w-6 h-6 rounded-full text-xs font-black flex items-center justify-center shrink-0 ${
                                    done
                                        ? "bg-emerald-500 text-white"
                                        : active
                                        ? "bg-orange-500 text-white"
                                        : "border border-slate-300 text-slate-400"
                                }`}
                            >
                                {done ? "✓" : s.n}
                            </span>
                            <span className={`text-xs font-bold truncate ${active ? "text-slate-900" : done ? "text-emerald-600" : "text-slate-400"}`}>
                                {s.label}
                            </span>
                        </div>
                    );
                })}
            </div>

            {errorMsg && (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                    {errorMsg}
                </div>
            )}

            {/* STEP 1: IDENTITY */}
            {step === 1 && (
                <form onSubmit={handleStep1Submit} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-xs">
                    <div>
                        <h2 className="text-base font-black text-slate-900">Router identity</h2>
                        <p className="text-xs text-slate-500">Enter the name and API connection details for your router.</p>
                    </div>

                    <div className="space-y-2">
                        <label className="text-xs font-bold text-slate-600 block">Device</label>
                        <div className="flex flex-wrap gap-2">
                            {(["MikroTik", "TP-Link Omada"] as const).map((dt) => (
                                <button
                                    key={dt}
                                    type="button"
                                    onClick={() => setDeviceType(dt)}
                                    className={`px-4 py-2 rounded-full text-xs font-bold border transition ${
                                        deviceType === dt
                                            ? "border-orange-500 bg-orange-50 text-orange-700"
                                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                    }`}
                                >
                                    {deviceType === dt ? "✓ " : ""}{dt}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold text-slate-700">MikroTik identity / WiFi SSID *</label>
                            <input
                                type="text"
                                required
                                value={routerName}
                                onChange={(e) => setRouterName(e.target.value)}
                                placeholder="e.g. INFINITY"
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold text-slate-700">Location (optional)</label>
                            <input
                                type="text"
                                value={location}
                                onChange={(e) => setLocation(e.target.value)}
                                placeholder="e.g. Meru Town"
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold text-slate-700">IP Address / Cloud DDNS *</label>
                            <input
                                type="text"
                                required
                                value={host}
                                onChange={(e) => setHost(e.target.value)}
                                placeholder="Public IP or xxxx.sn.mynetname.net"
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono font-semibold"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold text-slate-700">API Port</label>
                            <input
                                type="number"
                                value={port}
                                onChange={(e) => setPort(Number(e.target.value))}
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono font-semibold"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold text-slate-700">API Username</label>
                            <input
                                type="text"
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold text-slate-700">API Password</label>
                            <input
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Router password"
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold"
                            />
                        </div>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                        <Link
                            href="/admin/network"
                            className="px-4 py-2.5 rounded-full border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
                        >
                            Cancel
                        </Link>
                        <button
                            type="submit"
                            disabled={saving}
                            className="px-6 py-2.5 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-black flex items-center gap-2 shadow-sm disabled:opacity-50"
                        >
                            {saving && <Loader2 size={14} className="animate-spin" />}
                            Continue <ArrowRight size={14} />
                        </button>
                    </div>
                </form>
            )}

            {/* STEP 2: PROVISION */}
            {step === 2 && (
                <div className="space-y-5">
                    <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-xs">
                        <div>
                            <h2 className="text-base font-black text-slate-900">Run this command on {routerName}</h2>
                            <p className="text-xs text-slate-500">
                                Open <strong>WinBox → New Terminal</strong>, paste the <strong>1-Line Auto-Setup Command</strong> below and press Enter (recommended — immune to Wi-Fi/bridge drops).
                            </p>
                        </div>

                        {oneLineCommand && (
                            <div className="p-4 rounded-xl bg-emerald-950 border border-emerald-800 space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-black uppercase tracking-wider text-emerald-400">
                                        Option 1 (Recommended): 1-Line Auto-Setup
                                    </span>
                                    <button
                                        type="button"
                                        onClick={copyOneLiner}
                                        className="px-3.5 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-black flex items-center gap-1.5"
                                    >
                                        {copiedOneLiner ? <Check size={13} /> : <Copy size={13} />}
                                        {copiedOneLiner ? "Copied!" : "Copy 1-Line Command"}
                                    </button>
                                </div>
                                <pre className="text-emerald-200 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap break-all leading-relaxed">
                                    {oneLineCommand}
                                </pre>
                            </div>
                        )}

                        <div className="space-y-2">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                Option 2: Full Script (Use if router does not have WAN internet yet)
                            </p>
                            <pre className="p-4 rounded-xl bg-slate-950 text-emerald-300 font-mono text-[11px] overflow-x-auto max-h-60 leading-relaxed">
                                {scriptText}
                            </pre>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 relative">
                            <button
                                type="button"
                                onClick={copyCommand}
                                className="px-4 py-2.5 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-black flex items-center gap-2 shadow-sm"
                            >
                                {copied ? <Check size={14} /> : <Copy size={14} />}
                                {copied ? "Copied!" : "Copy full script"}
                            </button>

                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => setSendMenuOpen(!sendMenuOpen)}
                                    className="px-4 py-2.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5"
                                >
                                    <Send size={13} /> Send to my computer <ChevronDown size={13} />
                                </button>
                                {sendMenuOpen && (
                                    <div className="absolute left-0 mt-2 w-48 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5 z-30 text-xs font-semibold">
                                        <a
                                            href={mailtoHref}
                                            onClick={() => setSendMenuOpen(false)}
                                            className="flex items-center gap-2 px-4 py-2 text-slate-700 hover:bg-slate-50"
                                        >
                                            <Mail size={13} /> Email to me
                                        </a>
                                        <a
                                            href={whatsappHref}
                                            target="_blank"
                                            rel="noreferrer"
                                            onClick={() => setSendMenuOpen(false)}
                                            className="flex items-center gap-2 px-4 py-2 text-slate-700 hover:bg-slate-50"
                                        >
                                            <MessageCircle size={13} /> Send via WhatsApp <ExternalLink size={11} />
                                        </a>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Troubleshooting FAQ */}
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2 shadow-xs">
                        <p className="text-xs font-black text-slate-800 mb-2">Router not connecting?</p>
                        {[
                            {
                                id: "ip",
                                title: "Private IP (192.168.x.x) shows Offline",
                                body: "The 1-Line Auto-Setup / Script above installs a 45-second outbound heartbeat so private-IP routers automatically stay Online without opening firewall ports.",
                            },
                            {
                                id: "login404",
                                title: "Captive portal shows MikroTik login or 404",
                                body: "Paste the 1-Line Auto-Setup Command above in WinBox → New Terminal. It detects flash storage automatically, waits for Hotspot HTML files to unpack, replaces login.html, and enables automatic self-healing.",
                            },
                        ].map((faq) => (
                            <div key={faq.id} className="border border-slate-200 rounded-xl overflow-hidden">
                                <button
                                    type="button"
                                    onClick={() => setOpenFaq(openFaq === faq.id ? null : faq.id)}
                                    className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-slate-700 hover:bg-slate-50 text-left"
                                >
                                    <span className="flex items-center gap-2">
                                        <ShieldAlert size={14} className="text-amber-500" /> {faq.title}
                                    </span>
                                    <ChevronRight size={14} className={`transition-transform ${openFaq === faq.id ? "rotate-90" : ""}`} />
                                </button>
                                {openFaq === faq.id && (
                                    <div className="px-4 pb-3 text-xs text-slate-500">{faq.body}</div>
                                )}
                            </div>
                        ))}
                    </div>

                    <div className="flex items-center justify-between">
                        <button
                            type="button"
                            onClick={() => setStep(1)}
                            className="px-4 py-2.5 rounded-full border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
                        >
                            &larr; Back
                        </button>
                        <button
                            type="button"
                            onClick={() => setStep(3)}
                            className="px-6 py-2.5 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-black shadow-sm"
                        >
                            Configure services &rarr;
                        </button>
                    </div>
                </div>
            )}

            {/* STEP 3: SERVICES */}
            {step === 3 && (
                <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-xs">
                    <div>
                        <h2 className="text-base font-black text-slate-900">Configure services on {routerName}</h2>
                        <p className="text-xs text-slate-500">Choose how subscribers connect on this router.</p>
                    </div>

                    <div className="space-y-3">
                        <div className="flex items-center justify-between p-4 rounded-xl border border-slate-200">
                            <div className="flex items-center gap-3">
                                <div className="p-2 rounded-lg bg-orange-50 text-orange-600"><Wifi size={18} /></div>
                                <div>
                                    <p className="text-xs font-black text-slate-900">Hotspot Captive Portal</p>
                                    <p className="text-[11px] text-slate-500">WiFi vouchers &amp; instant M-Pesa STK Push passes</p>
                                </div>
                            </div>
                            <input
                                type="checkbox"
                                checked={enableHotspot}
                                onChange={(e) => setEnableHotspot(e.target.checked)}
                                className="w-4 h-4 accent-orange-500"
                            />
                        </div>

                        <div className="flex items-center justify-between p-4 rounded-xl border border-slate-200">
                            <div className="flex items-center gap-3">
                                <div className="p-2 rounded-lg bg-purple-50 text-purple-600"><Router size={18} /></div>
                                <div>
                                    <p className="text-xs font-black text-slate-900">PPPoE Fixed Broadband</p>
                                    <p className="text-[11px] text-slate-500">Home &amp; office PPPoE fiber/wireless secrets</p>
                                </div>
                            </div>
                            <input
                                type="checkbox"
                                checked={enablePppoe}
                                onChange={(e) => setEnablePppoe(e.target.checked)}
                                className="w-4 h-4 accent-purple-600"
                            />
                        </div>
                    </div>

                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Your Captive Portal URL</p>
                        <p className="font-mono text-xs font-bold text-slate-800 break-all">{portalUrl}</p>
                    </div>

                    <div className="flex items-center justify-between pt-2">
                        <button
                            type="button"
                            onClick={() => setStep(2)}
                            className="px-4 py-2.5 rounded-full border border-slate-200 bg-white text-xs font-bold text-slate-700"
                        >
                            &larr; Back
                        </button>
                        <button
                            type="button"
                            onClick={() => setStep(4)}
                            className="px-6 py-2.5 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-black"
                        >
                            Complete Setup &rarr;
                        </button>
                    </div>
                </div>
            )}

            {/* STEP 4: DONE */}
            {step === 4 && (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4 shadow-xs">
                    <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                        <Check size={24} />
                    </div>
                    <h2 className="text-xl font-black text-slate-900">{routerName} is linked!</h2>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                        Your router (#{createdRouter?.id}) is registered. Create packages for it and test your captive portal link right away.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                        <Link
                            href="/admin/network?tab=packages"
                            className="px-5 py-2.5 rounded-full bg-orange-500 hover:bg-orange-600 text-white text-xs font-black"
                        >
                            Create Packages &rarr;
                        </Link>
                        <Link
                            href="/admin/network"
                            className="px-5 py-2.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                        >
                            View All Routers
                        </Link>
                    </div>
                </div>
            )}
        </div>
    );
}
