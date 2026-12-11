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
    X,
} from "lucide-react";

interface SettingsSidebarProps {
    activeKey: string;
    onSelectTab?: (tabId: string) => void;
}

interface SidebarItem {
    key: string;
    label: string;
    desc: string;
    icon: React.ReactNode;
    href?: string;
    tabId?: string;
}

export default function SettingsSidebar({ activeKey, onSelectTab }: SettingsSidebarProps) {
    const [query, setQuery] = useState("");

    const groups: { group: string; items: SidebarItem[] }[] = [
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
                { key: "hotspot", label: "Hotspot", desc: "Captive portal, packages & vouchers", icon: <Wifi size={15} />, tabId: "hotspot" },
            ],
        },
        {
            group: "BILLING & MESSAGING",
            items: [
                { key: "payments", label: "Payments", desc: "Paybill, Till, PayHero & Daraja", icon: <Database size={15} />, tabId: "payments" },
                { key: "billing", label: "Fees & Plan (3%)", desc: "Platform commission & invoices", icon: <CreditCard size={15} />, tabId: "billing" },
                { key: "communications", label: "Communications", desc: "SMS gateway & prepaid wallet", icon: <MessageSquare size={15} />, tabId: "communications" },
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
                { key: "profile", label: "Profile", desc: "Your name & contact", icon: <User size={15} />, tabId: "profile" },
                { key: "security", label: "Password & 2FA", desc: "Sign-in security", icon: <KeyRound size={15} />, tabId: "security" },
                { key: "org", label: "Organization", desc: "ISP tenant details", icon: <Building size={15} />, tabId: "org" },
            ],
        },
    ];

    const q = query.trim().toLowerCase();
    const filtered = groups
        .map((g) => ({
            ...g,
            items: g.items.filter((it) => {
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
                    className="w-full pl-8 pr-7 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                />
                {query && (
                    <button
                        type="button"
                        onClick={() => setQuery("")}
                        aria-label="Clear setting filter"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                        <X size={13} />
                    </button>
                )}
            </div>

            <div className="space-y-4">
                {filtered.length === 0 ? (
                    <p className="px-2 py-4 text-xs text-slate-400 text-center">No matching settings found.</p>
                ) : (
                    filtered.map((g) => (
                        <div key={g.group} className="space-y-1">
                            <p className="px-2 text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1">
                                {g.group}
                            </p>
                            {g.items.map((item) => {
                                const isActive = activeKey === item.key;
                                const targetHref = item.href || `/admin/settings?tab=${item.tabId || item.key}`;
                                const baseClass = `w-full flex items-start gap-3 px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer ${
                                    isActive
                                        ? "bg-purple-50 border border-purple-200 text-purple-950 shadow-2xs"
                                        : "border border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                                }`;

                                const content = (
                                    <>
                                        <div className={`mt-0.5 shrink-0 ${isActive ? "text-purple-600" : "text-slate-400"}`}>
                                            {item.icon}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className={`text-xs ${isActive ? "font-black text-purple-950" : "font-bold text-slate-700"}`}>
                                                {item.label}
                                            </p>
                                            <p className={`text-[11px] truncate ${isActive ? "text-purple-600/80" : "text-slate-400"}`}>
                                                {item.desc}
                                            </p>
                                        </div>
                                    </>
                                );

                                if (onSelectTab && item.tabId && !item.href) {
                                    return (
                                        <button
                                            key={`${g.group}-${item.key}`}
                                            type="button"
                                            onClick={() => onSelectTab(item.tabId!)}
                                            className={baseClass}
                                        >
                                            {content}
                                        </button>
                                    );
                                }

                                return (
                                    <Link
                                        key={`${g.group}-${item.key}`}
                                        href={targetHref}
                                        className={baseClass}
                                    >
                                        {content}
                                    </Link>
                                );
                            })}
                        </div>
                    ))
                )}
            </div>
        </aside>
    );
}
