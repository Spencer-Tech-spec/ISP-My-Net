"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
    Bell,
    Building,
    CreditCard,
    Database,
    Globe,
    KeyRound,
    MessageSquare,
    Palette,
    Router,
    Search,
    User,
    Wifi,
} from "lucide-react";

interface SettingsSidebarProps {
    activeKey: string;
    onSelectTab?: (tabId: string) => void;
}

export default function SettingsSidebar({ activeKey, onSelectTab }: SettingsSidebarProps) {
    const [query, setQuery] = useState("");

    const groups = [
        {
            group: "GENERAL",
            items: [
                { key: "branding", label: "Branding", desc: "Identity, logo, colors", icon: <Palette size={15} />, href: "/admin/branding" },
                { key: "general", label: "Company & Domain", desc: "Network name & domain info", icon: <Globe size={15} />, tabId: "general" },
            ],
        },
        {
            group: "NETWORK",
            items: [
                { key: "hardware", label: "PPPoE & Routers", desc: "Fixed-line subscribers & OLT", icon: <Router size={15} />, tabId: "hardware" },
                { key: "hotspot", label: "Hotspot", desc: "Captive portal, packages & vouchers", icon: <Wifi size={15} />, href: "/admin/network" },
            ],
        },
        {
            group: "BILLING & MESSAGING",
            items: [
                { key: "payments", label: "Payments", desc: "Paybill, Till, PayHero & Daraja", icon: <Database size={15} />, tabId: "payments" },
                { key: "billing", label: "Fees & Plan (3%)", desc: "Platform commission & invoices", icon: <CreditCard size={15} />, href: "/billing" },
                { key: "communications", label: "Communications", desc: "SMS gateway & prepaid wallet", icon: <MessageSquare size={15} />, tabId: "notifications" },
            ],
        },
        {
            group: "NOTIFICATIONS",
            items: [
                { key: "notifications", label: "Operator alerts", desc: "Router offline & recovery SMS", icon: <Bell size={15} />, tabId: "notifications" },
            ],
        },
        {
            group: "ACCOUNT",
            items: [
                { key: "profile", label: "Profile", desc: "Your name & contact", icon: <User size={15} />, tabId: "general" },
                { key: "security", label: "Password & 2FA", desc: "Sign-in security", icon: <KeyRound size={15} />, tabId: "security" },
                { key: "org", label: "Organization", desc: "ISP tenant details", icon: <Building size={15} />, tabId: "general" },
            ],
        },
    ];

    const filtered = groups
        .map((g) => ({
            ...g,
            items: g.items.filter((it) => {
                const q = query.trim().toLowerCase();
                if (!q) return true;
                return it.label.toLowerCase().includes(q) || it.desc.toLowerCase().includes(q);
            }),
        }))
        .filter((g) => g.items.length > 0);

    return (
        <aside className="lg:w-72 shrink-0 bg-white rounded-2xl border border-slate-200 p-4 space-y-5 h-fit shadow-xs">
            <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Find a setting..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
            </div>

            <div className="space-y-4">
                {filtered.map((g) => (
                    <div key={g.group} className="space-y-1">
                        <p className="px-2 text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1">
                            {g.group}
                        </p>
                        {g.items.map((item) => {
                            const isActive = activeKey === item.key;
                            const targetHref = item.href || `/admin/settings?tab=${item.tabId || "general"}`;

                            if (onSelectTab && item.tabId && !item.href) {
                                return (
                                    <button
                                        key={`${g.group}-${item.key}`}
                                        type="button"
                                        onClick={() => onSelectTab(item.tabId!)}
                                        className={`w-full flex items-start gap-3 px-2.5 py-2 rounded-xl text-left transition-all ${
                                            isActive
                                                ? "bg-slate-100 text-slate-900"
                                                : "text-slate-600 hover:bg-slate-50"
                                        }`}
                                    >
                                        <div className={`mt-0.5 ${isActive ? "text-slate-900" : "text-slate-400"}`}>
                                            {item.icon}
                                        </div>
                                        <div className="min-w-0">
                                            <p className={`text-xs ${isActive ? "font-black text-slate-900" : "font-bold text-slate-700"}`}>
                                                {item.label}
                                            </p>
                                            <p className="text-[11px] text-slate-400 truncate">{item.desc}</p>
                                        </div>
                                    </button>
                                );
                            }

                            return (
                                <Link
                                    key={`${g.group}-${item.key}`}
                                    href={targetHref}
                                    className={`w-full flex items-start gap-3 px-2.5 py-2 rounded-xl text-left transition-all ${
                                        isActive
                                            ? "bg-slate-100 text-slate-900"
                                            : "text-slate-600 hover:bg-slate-50"
                                    }`}
                                >
                                    <div className={`mt-0.5 ${isActive ? "text-slate-900" : "text-slate-400"}`}>
                                        {item.icon}
                                    </div>
                                    <div className="min-w-0">
                                        <p className={`text-xs ${isActive ? "font-black text-slate-900" : "font-bold text-slate-700"}`}>
                                            {item.label}
                                        </p>
                                        <p className="text-[11px] text-slate-400 truncate">{item.desc}</p>
                                    </div>
                                </Link>
                            );
                        })}
                    </div>
                ))}
            </div>
        </aside>
    );
}
