"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
    Users,
    CreditCard,
    LayoutDashboard,
    Settings,
    LogOut,
    Wifi,
    ShieldCheck,
    UserCog,
    Menu,
    X,
    Ticket,
    AlertOctagon,
    Percent,
    Lock,
    ArrowRight,
    Loader2,
    CheckCircle2,
    Boxes,
    Palette,
    Search,
    Bell,
    ExternalLink,
    User,
    Radio,
    Layers,
    Router,
    ChevronDown,
    ChevronRight,
    MessageSquare,
    Sparkles
} from "lucide-react";
import { createClient } from "@/lib/supabase";
import { getClientTenantContext } from "@/utils/tenant";

interface FreezeInfo {
    is_frozen: boolean;
    is_overdue: boolean;
    billing_month: string;
    gross_revenue: number;
    fee_due: number;
    overdue_amount: number;
    current_invoice?: any;
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
    const [isSidebarOpen, setIsSidebarOpen] = useState(true);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const pathname = usePathname();
    const router = useRouter();
    const supabase = createClient();
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        setMobileMenuOpen(false);
    }, [pathname]);

    const [userName, setUserName] = useState("ISP Admin");
    const [userEmail, setUserEmail] = useState("");
    const [userRole, setUserRole] = useState("Administrator");
    const [userInitials, setUserInitials] = useState("IA");
    const [profileMenuOpen, setProfileMenuOpen] = useState(false);
    const [quickSearch, setQuickSearch] = useState("");
    const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({
        devices: true,
        billing: true,
        vouchers: true,
    });
    const toggleSubmenu = (key: string) =>
        setOpenMenus((prev) => ({ ...prev, [key]: !prev[key] }));
    const [brandInfo, setBrandInfo] = useState<{ network_name: string; brand_logo_url: string; brand_color: string }>({
        network_name: "Admin Hub",
        brand_logo_url: "",
        brand_color: "#2563EB",
    });

    // System Freeze / Overdue State
    const [freezeInfo, setFreezeInfo] = useState<FreezeInfo | null>(null);
    const [freezePhone, setFreezePhone] = useState("");
    const [freezeGateway, setFreezeGateway] = useState<"payhero" | "mpesa">("payhero");
    const [payingFreeze, setPayingFreeze] = useState(false);
    const [freezeMsg, setFreezeMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

    const backendUrl =
        typeof window !== "undefined" &&
            window.location.hostname !== "localhost" &&
            window.location.hostname !== "127.0.0.1"
            ? "/backend-api"
            : process.env.NEXT_PUBLIC_BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

    const getToken = () => {
        if (typeof window !== "undefined") return localStorage.getItem("isp_token") || "";
        return "";
    };

    const checkFreezeStatus = async () => {
        try {
            const token = getToken();
            const res = await fetch(`${backendUrl}/subscriptions/revenue-billing`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                if (data.is_frozen || data.is_overdue) {
                    setFreezeInfo(data);
                } else {
                    setFreezeInfo(null);
                }
            }
        } catch (e) {
            // Silently handle in case backend is offline
        }
    };

    useEffect(() => {
        const checkUser = async () => {
            try {
                const token = getToken();

                // First attempt getUser()
                let user = null;
                try {
                    const userRes = token ? await supabase.auth.getUser(token) : await supabase.auth.getUser();
                    if (userRes?.data?.user) {
                        user = userRes.data.user;
                    }
                } catch (_) {
                    // Ignored: fallback to session below
                }

                if (!user) {
                    // Fallback to getSession() in case getUser() had signal abort
                    const sessionRes = await supabase.auth.getSession().catch(() => null);
                    if (sessionRes?.data?.session?.user) {
                        user = sessionRes.data.session.user;
                    }
                }

                const adminEmails = ['muneneoscar599@gmail.com', 'lordcommander334@gmail.com'];

                if (!user) {
                    if (!token) {
                        router.push("/login?error=Please+login+to+access+admin");
                    } else {
                        // User has token but Supabase client is hydrating: decode token payload
                        try {
                            const payloadBase64 = token.split('.')[1];
                            const decoded = JSON.parse(atob(payloadBase64));
                            if (decoded?.email) {
                                user = {
                                    id: decoded.sub,
                                    email: decoded.email,
                                    user_metadata: decoded.user_metadata || {}
                                } as any;
                            }
                        } catch (_) { }
                    }
                    if (!user) {
                        setLoading(false);
                        return;
                    }
                }

                const allowedAdminRoles = new Set(['admin', 'isp_owner', 'owner', 'super_admin']);
                const metaRole = String(user.user_metadata?.role || '').toLowerCase();
                const isSuperAdmin = adminEmails.includes((user.email || '').toLowerCase());
                let isAuthorized = isSuperAdmin || allowedAdminRoles.has(metaRole);
                let resolvedRole = metaRole;

                if (!isAuthorized && user.id) {
                    try {
                        const [{ data: profileRow }, { data: ownedTenant }] = await Promise.all([
                            supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
                            supabase.from('isp_tenants').select('id').eq('owner_id', user.id).maybeSingle(),
                        ]);
                        const profRole = String(profileRow?.role || '').toLowerCase();
                        if (allowedAdminRoles.has(profRole) || Boolean(ownedTenant?.id)) {
                            isAuthorized = true;
                            resolvedRole = profRole || (ownedTenant?.id ? 'isp_owner' : resolvedRole);
                        }
                    } catch (_) { }
                }

                if (!isAuthorized) {
                    router.push("/login?error=Unauthorized");
                    return;
                }

                // Populate user info dynamically
                const fullName = user.user_metadata?.full_name || user.user_metadata?.name || (user.email ? user.email.split('@')[0] : "ISP Admin");
                setUserName(fullName);
                setUserEmail(user.email || "");
                const initials = fullName.split(' ').filter(Boolean).map((n: string) => n[0]).join('').substring(0, 2).toUpperCase() || "IA";
                setUserInitials(initials);
                setUserRole(isSuperAdmin ? "Super Administrator" : ((resolvedRole === 'isp_owner' || resolvedRole === 'owner') ? "ISP Owner" : "Administrator"));

                // Sync auth token
                const sessionRes = await supabase.auth.getSession().catch(() => null);
                if (sessionRes?.data?.session?.access_token) {
                    localStorage.setItem("isp_token", sessionRes.data.session.access_token);
                }

                // Check overdue & freeze status
                checkFreezeStatus();

                // Load ISP custom branding
                try {
                    const { ispId } = await getClientTenantContext(supabase);
                    const storedIspId = typeof window !== "undefined" ? localStorage.getItem("impersonate_isp_id") : null;
                    const targetBrandIspId = storedIspId || ispId;
                    if (targetBrandIspId) {
                        const bRes = await fetch(`/api/branding?isp_id=${encodeURIComponent(targetBrandIspId)}`);
                        if (bRes.ok) {
                            const bJson = await bRes.json();
                            if (bJson.branding) {
                                setBrandInfo({
                                    network_name: bJson.branding.network_name || "Admin Hub",
                                    brand_logo_url: bJson.branding.brand_logo_url || "",
                                    brand_color: bJson.branding.brand_color || "#2563EB",
                                });
                            }
                        }
                    }
                } catch (_) { }
            } catch (err) {
                console.warn("Auth check warning:", err);
            } finally {
                setLoading(false);
            }
        };

        checkUser();

        // Listen for token refreshes and auth changes
        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event: any, session: any) => {
            if (session?.access_token) {
                localStorage.setItem("isp_token", session.access_token);
            }
        });

        // Check freeze status every 15 seconds
        const interval = setInterval(checkFreezeStatus, 15000);
        return () => {
            clearInterval(interval);
            subscription?.unsubscribe();
        };
    }, [router, supabase.auth]);

    const handleSettleFreeze = async () => {
        if (!freezePhone) {
            setFreezeMsg({ type: "error", text: "Please enter phone number to receive payment prompt." });
            return;
        }

        const amount = freezeInfo?.overdue_amount || freezeInfo?.fee_due || 0;
        setPayingFreeze(true);
        setFreezeMsg(null);

        try {
            const endpoint = freezeGateway === "payhero"
                ? `${backendUrl}/payhero/saas/pay`
                : `${backendUrl}/subscriptions/pay-commission`;

            const payload = freezeGateway === "payhero"
                ? {
                    amount: amount,
                    phone_number: freezePhone,
                    invoice_id: freezeInfo?.current_invoice?.id
                }
                : {
                    amount: amount,
                    phone_number: freezePhone,
                    invoice_id: freezeInfo?.current_invoice?.id,
                    gateway: "mpesa"
                };

            const res = await fetch(endpoint, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${getToken()}`
                },
                body: JSON.stringify(payload)
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || data.message || "Payment initiation failed.");

            setFreezeMsg({
                type: "success",
                text: `Payment prompt sent to ${freezePhone}. Please enter your PIN on your phone. System will automatically unfreeze once confirmed.`
            });

            // Poll rapidly every 3 seconds for unfreeze
            const pollInterval = setInterval(async () => {
                await checkFreezeStatus();
            }, 3000);

            setTimeout(() => clearInterval(pollInterval), 60000);
        } catch (err: any) {
            setFreezeMsg({ type: "error", text: err.message || "Failed to initiate payment." });
        } finally {
            setPayingFreeze(false);
        }
    };

    const navItems = [
        { label: "Overview", href: "/admin", icon: <LayoutDashboard size={18} /> },
        { label: "Subscribers", href: "/admin/users", icon: <Users size={18} /> },
        { label: "Support Tickets", href: "/admin/tickets", icon: <Ticket size={18} /> },
        { label: "Live sessions", href: "/admin/sessions", icon: <Radio size={18} /> },
        { label: "Plans", href: "/admin/network?tab=packages", icon: <Layers size={18} /> },
        { label: "Routers", href: "/admin/network", icon: <Router size={18} /> },
        { label: "Link MikroTik", href: "/admin/network/create", icon: <Sparkles size={18} /> },
        { label: "Equipment", href: "/admin/inventory", icon: <Boxes size={18} /> },
        { label: "Payments", href: "/admin/payments", icon: <CreditCard size={18} /> },
        { label: "Vouchers", href: "/admin/network?tab=vouchers", icon: <Ticket size={18} /> },
        { label: "Platform Billing (3%)", href: "/billing", icon: <Percent size={18} /> },
        { label: "SMS & Outreach", href: "/admin/settings?tab=notifications", icon: <MessageSquare size={18} /> },
        { label: "Payroll Control", href: "/admin/payroll", icon: <CreditCard size={18} /> },
        { label: "Staff Management", href: "/admin/employees", icon: <UserCog size={18} /> },
        { label: "Branding", href: "/admin/branding", icon: <Palette size={18} /> },
        { label: "Packages Page Design", href: "/admin/portal-design", icon: <Palette size={18} /> },
        { label: "Settings", href: "/admin/settings", icon: <Settings size={18} /> },
    ];

    const navSections = [
        {
            group: "",
            items: [{ label: "Overview", href: "/admin", icon: <LayoutDashboard size={17} /> }],
        },
        {
            group: "CUSTOMERS",
            items: [
                { label: "Subscribers", href: "/admin/users", icon: <Users size={17} /> },
                { label: "Tickets", href: "/admin/tickets", icon: <Ticket size={17} /> },
            ],
        },
        {
            group: "NETWORK",
            items: [
                { label: "Live sessions", href: "/admin/sessions", icon: <Radio size={17} /> },
                { label: "Plans", href: "/admin/network?tab=packages", icon: <Layers size={17} /> },
                {
                    key: "devices",
                    label: "Devices",
                    icon: <Wifi size={17} />,
                    children: [
                        { label: "Routers", href: "/admin/network" },
                        { label: "Link MikroTik", href: "/admin/network/create" },
                        { label: "Equipment", href: "/admin/inventory" },
                    ],
                },
            ],
        },
        {
            group: "FINANCE",
            items: [
                {
                    key: "billing",
                    label: "Billing",
                    icon: <CreditCard size={17} />,
                    children: [
                        { label: "Payments", href: "/admin/payments" },
                        { label: "Platform Fee (3%)", href: "/billing" },
                        { label: "Payroll", href: "/admin/payroll" },
                    ],
                },
                {
                    key: "vouchers",
                    label: "Vouchers",
                    icon: <Ticket size={17} />,
                    children: [
                        { label: "Vouchers & Rescue", href: "/admin/network?tab=vouchers" },
                    ],
                },
            ],
        },
        {
            group: "OUTREACH",
            items: [
                { label: "SMS & Alerts", href: "/admin/settings?tab=notifications", icon: <MessageSquare size={17} /> },
            ],
        },
        {
            group: "WORKSPACE",
            items: [
                { label: "Staff", href: "/admin/employees", icon: <UserCog size={17} /> },
                { label: "Branding", href: "/admin/branding", icon: <Palette size={17} /> },
                { label: "Packages Page Design", href: "/admin/portal-design", icon: <Palette size={17} /> },
                { label: "Settings", href: "/admin/settings", icon: <Settings size={17} /> },
            ],
        },
    ];

    const renderSidebarNav = (expanded: boolean, closeMobile?: () => void) => (
        <nav className="flex-1 p-3 flex flex-col gap-4 overflow-y-auto">
            {navSections.map((sec, idx) => (
                <div key={idx} className="space-y-1">
                    {sec.group && expanded && (
                        <p className="px-3 text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1.5">
                            {sec.group}
                        </p>
                    )}
                    {sec.items.map((item: any) => {
                        if (item.children) {
                            const isOpen = Boolean(openMenus[item.key]);
                            return (
                                <div key={item.key} className="space-y-0.5">
                                    <button
                                        type="button"
                                        onClick={() => toggleSubmenu(item.key)}
                                        className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition"
                                    >
                                        <span className="flex items-center gap-3">
                                            <span className="text-slate-400">{item.icon}</span>
                                            {expanded && <span>{item.label}</span>}
                                        </span>
                                        {expanded && (
                                            isOpen ? <ChevronDown size={13} className="text-slate-400" /> : <ChevronRight size={13} className="text-slate-400" />
                                        )}
                                    </button>
                                    {expanded && isOpen && (
                                        <div className="ml-8 space-y-0.5 border-l border-slate-200 pl-2.5">
                                            {item.children.map((sub: any) => {
                                                const active = pathname === sub.href;
                                                return (
                                                    <Link
                                                        key={sub.href}
                                                        href={sub.href}
                                                        onClick={closeMobile}
                                                        className={`block px-2.5 py-1.5 rounded-lg text-xs transition ${active
                                                                ? "bg-orange-50 text-orange-600 font-bold"
                                                                : "text-slate-500 hover:text-slate-900 hover:bg-slate-50 font-medium"
                                                            }`}
                                                    >
                                                        {sub.label}
                                                    </Link>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            );
                        }
                        const active = pathname === item.href;
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                onClick={closeMobile}
                                className={`flex items-center gap-3 px-3 py-2 rounded-xl text-xs transition-all ${active
                                        ? "bg-orange-500 text-white shadow-sm font-bold"
                                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-semibold"
                                    }`}
                            >
                                <span className={active ? "text-white" : "text-slate-400"}>{item.icon}</span>
                                {expanded && <span>{item.label}</span>}
                            </Link>
                        );
                    })}
                </div>
            ))}
        </nav>
    );

    if (loading) {
        return (
            <div className="flex h-screen items-center justify-center bg-slate-50">
                <div className="flex flex-col items-center gap-4">
                    <div className="h-12 w-12 animate-spin rounded-full border-4 border-blue-600 border-t-transparent"></div>
                    <p className="text-slate-600 font-medium">Authenticating Admin...</p>
                </div>
            </div>
        );
    }

    const isSystemFrozen = !!(freezeInfo && (freezeInfo.is_frozen || freezeInfo.is_overdue));

    return (
        <div className="flex min-h-screen bg-slate-50 text-slate-900 font-sans relative">
            {/* Mobile Drawer Backdrop */}
            {mobileMenuOpen && (
                <div
                    className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 md:hidden animate-in fade-in duration-200"
                    onClick={() => setMobileMenuOpen(false)}
                />
            )}

            {/* Mobile Drawer */}
            <aside
                className={`fixed top-0 bottom-0 left-0 w-72 max-w-[85vw] bg-white border-r border-slate-200 flex flex-col z-50 transition-transform duration-300 md:hidden ${mobileMenuOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"
                    }`}
            >
                <div className="p-5 flex items-center justify-between border-b border-slate-100">
                    <div className="flex items-center gap-3 min-w-0">
                        {brandInfo.brand_logo_url ? (
                            <img src={brandInfo.brand_logo_url} alt="Logo" className="w-9 h-9 rounded-xl object-contain bg-slate-50 border border-slate-200 p-0.5 shrink-0" />
                        ) : (
                            <img src="/emblem.png" alt="ISP My Net" className="w-9 h-9 rounded-xl object-contain bg-white border border-slate-200 p-0.5 shrink-0" />
                        )}
                        <span className="font-bold text-lg tracking-tight text-slate-900 truncate">{brandInfo.network_name}</span>
                    </div>
                    <button
                        onClick={() => setMobileMenuOpen(false)}
                        className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 transition-colors"
                        aria-label="Close Menu"
                    >
                        <X size={20} />
                    </button>
                </div>

                {renderSidebarNav(true, () => setMobileMenuOpen(false))}

                <div className="p-4 border-t border-slate-100">
                    <button
                        onClick={async () => {
                            if (typeof window !== "undefined") {
                                localStorage.removeItem("isp_token");
                            }
                            await supabase.auth.signOut();
                            router.push("/login");
                        }}
                        className="flex items-center gap-3 w-full p-3 rounded-xl text-red-500 hover:bg-red-50 transition-all font-medium text-sm"
                    >
                        <LogOut size={18} />
                        <span>Logout</span>
                    </button>
                </div>
            </aside>

            {/* Desktop Sidebar */}
            <aside
                className={`hidden md:flex ${isSidebarOpen ? "w-64" : "w-20"
                    } transition-all duration-300 bg-white border-r border-slate-200 flex-col fixed h-full z-40`}
            >
                <div className="p-6 flex items-center justify-between border-b border-slate-100">
                    <div className={`flex items-center gap-3 min-w-0 ${!isSidebarOpen && "hidden"}`}>
                        {brandInfo.brand_logo_url ? (
                            <img src={brandInfo.brand_logo_url} alt="Logo" className="w-8 h-8 rounded-lg object-contain bg-slate-50 border border-slate-200 p-0.5 shrink-0" />
                        ) : (
                            <img src="/emblem.png" alt="ISP My Net" className="w-8 h-8 rounded-lg object-contain bg-white border border-slate-200 p-0.5 shrink-0" />
                        )}
                        <span className="font-bold text-lg tracking-tight truncate">{brandInfo.network_name}</span>
                    </div>
                    <button
                        onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                        className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors"
                    >
                        {isSidebarOpen ? <X size={18} /> : <Menu size={18} />}
                    </button>
                </div>

                {renderSidebarNav(isSidebarOpen)}

                <div className="p-4 border-t border-slate-100">
                    <button
                        onClick={async () => {
                            if (typeof window !== "undefined") {
                                localStorage.removeItem("isp_token");
                            }
                            await supabase.auth.signOut();
                            router.push("/login");
                        }}
                        className="flex items-center gap-3 w-full p-3 rounded-xl text-red-500 hover:bg-red-50 transition-all font-medium"
                    >
                        <LogOut size={20} />
                        {isSidebarOpen && <span>Logout</span>}
                    </button>
                </div>
            </aside>

            {/* Main Content */}
            <main className={`flex-1 transition-all duration-300 ml-0 ${isSidebarOpen ? "md:ml-64" : "md:ml-20"} min-w-0 max-w-full overflow-x-hidden`}>
                {/* Top Header */}
                <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-4 sm:px-6 md:px-8 sticky top-0 z-30 shadow-sm">
                    <div className="flex items-center gap-2 sm:gap-4 min-w-0">
                        <button
                            onClick={() => setMobileMenuOpen(true)}
                            className="p-2 -ml-2 rounded-xl hover:bg-slate-100 text-slate-600 md:hidden transition-colors"
                            aria-label="Open Navigation"
                        >
                            <Menu size={22} />
                        </button>
                        <h1 className="text-base sm:text-lg font-bold text-slate-800 truncate">
                            {navItems.find(item => item.href === pathname)?.label || "Dashboard"}
                        </h1>
                        <span className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                            3% Revenue Plan
                        </span>
                    </div>

                    {/* Global Quick Search (Desktop) */}
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            const q = quickSearch.trim().toLowerCase();
                            if (!q) return;
                            if (q.includes("pay") || q.includes("mpesa") || q.includes("receipt")) router.push("/admin/payments");
                            else if (q.includes("rout") || q.includes("mikro") || q.includes("pack")) router.push("/admin/network");
                            else if (q.includes("brand") || q.includes("logo")) router.push("/admin/branding");
                            else if (q.includes("set")) router.push("/admin/settings");
                            else router.push("/admin/users");
                            setQuickSearch("");
                        }}
                        className="hidden lg:flex items-center relative w-72 xl:w-80 mx-4"
                    >
                        <Search size={14} className="absolute left-3 text-slate-400" />
                        <input
                            type="text"
                            value={quickSearch}
                            onChange={(e) => setQuickSearch(e.target.value)}
                            placeholder="Search subscribers, routers, payments..."
                            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                        />
                    </form>

                    <div className="flex items-center gap-2 sm:gap-3 shrink-0 relative">
                        <Link
                            href="/admin/tickets"
                            className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition"
                        >
                            Support <ExternalLink size={11} />
                        </Link>
                        <Link
                            href="/billing"
                            className="text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 px-2.5 sm:px-3 py-1.5 rounded-lg border border-blue-100 transition-all"
                        >
                            Billing
                        </Link>
                        <Link
                            href="/admin/settings?tab=notifications"
                            className="hidden sm:flex p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition"
                            title="SMS & Router Alerts"
                        >
                            <Bell size={16} />
                        </Link>

                        {/* User Avatar + Dropdown Menu */}
                        <button
                            type="button"
                            onClick={() => setProfileMenuOpen(!profileMenuOpen)}
                            className="w-9 h-9 rounded-full flex items-center justify-center text-white font-bold text-xs shadow-sm cursor-pointer transition hover:opacity-90"
                            style={{ backgroundColor: brandInfo.brand_color || "#2563EB" }}
                            title="Account Menu"
                        >
                            {userInitials}
                        </button>

                        {profileMenuOpen && (
                            <>
                                <div className="fixed inset-0 z-40" onClick={() => setProfileMenuOpen(false)} />
                                <div className="absolute right-0 top-12 w-64 bg-white rounded-2xl border border-slate-200 shadow-2xl py-2 z-50 text-xs">
                                    <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-3">
                                        <div
                                            className="w-9 h-9 rounded-full flex items-center justify-center text-white font-bold text-xs shrink-0"
                                            style={{ backgroundColor: brandInfo.brand_color || "#2563EB" }}
                                        >
                                            {userInitials}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="font-black text-slate-900 truncate">{brandInfo.network_name !== "Admin Hub" ? brandInfo.network_name : userName}</p>
                                            <p className="text-[11px] text-slate-400 truncate">{userEmail || userRole}</p>
                                        </div>
                                    </div>

                                    <div className="px-4 pt-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Account</div>
                                    <Link href="/admin/settings?tab=general" onClick={() => setProfileMenuOpen(false)} className="flex items-center gap-2.5 px-4 py-2 text-slate-700 hover:bg-slate-50 font-medium">
                                        <User size={14} className="text-slate-400" /> Profile
                                    </Link>
                                    <Link href="/admin/branding" onClick={() => setProfileMenuOpen(false)} className="flex items-center gap-2.5 px-4 py-2 text-slate-700 hover:bg-slate-50 font-medium">
                                        <Palette size={14} className="text-slate-400" /> Branding
                                    </Link>

                                    <div className="my-1 border-t border-slate-100" />
                                    <div className="px-4 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Workspace</div>
                                    <Link href="/admin/settings" onClick={() => setProfileMenuOpen(false)} className="flex items-center gap-2.5 px-4 py-2 text-slate-700 hover:bg-slate-50 font-medium">
                                        <Settings size={14} className="text-slate-400" /> Settings
                                    </Link>
                                    <Link href="/admin/employees" onClick={() => setProfileMenuOpen(false)} className="flex items-center gap-2.5 px-4 py-2 text-slate-700 hover:bg-slate-50 font-medium">
                                        <UserCog size={14} className="text-slate-400" /> Staff
                                    </Link>
                                    <Link href="/billing" onClick={() => setProfileMenuOpen(false)} className="flex items-center gap-2.5 px-4 py-2 text-slate-700 hover:bg-slate-50 font-medium">
                                        <CreditCard size={14} className="text-slate-400" /> Plan &amp; billing
                                    </Link>

                                    <div className="my-1 border-t border-slate-100" />
                                    <button
                                        onClick={async () => {
                                            setProfileMenuOpen(false);
                                            if (typeof window !== "undefined") localStorage.removeItem("isp_token");
                                            await supabase.auth.signOut();
                                            router.push("/login");
                                        }}
                                        className="w-full flex items-center gap-2.5 px-4 py-2 text-rose-600 hover:bg-rose-50 font-semibold text-left"
                                    >
                                        <LogOut size={14} /> Sign out
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </header>

                <div className="p-3 sm:p-6 md:p-8 max-w-full overflow-x-hidden">
                    {children}
                </div>
            </main>

            {/* ─── SYSTEM UNRESPONSIVE / OVERDUE LOCKOUT MODAL ─── */}
            {isSystemFrozen && (
                <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
                    <div className="w-full max-w-xl bg-slate-900 border-2 border-red-500/80 rounded-3xl p-8 shadow-2xl shadow-red-500/20 text-white animate-in zoom-in-95 duration-300">
                        {/* Red Warning Header */}
                        <div className="flex items-center gap-4 border-b border-white/10 pb-6">
                            <div className="w-14 h-14 rounded-2xl bg-red-600/30 border border-red-500 flex items-center justify-center text-red-400 shrink-0 shadow-lg shadow-red-600/20">
                                <AlertOctagon size={32} />
                            </div>
                            <div>
                                <span className="text-xs font-extrabold uppercase tracking-widest text-red-400 block">
                                    CRITICAL SERVICE LOCKOUT
                                </span>
                                <h2 className="text-2xl font-black tracking-tight text-white mt-0.5">
                                    System Unresponsive
                                </h2>
                            </div>
                        </div>

                        {/* Lockout Explanation */}
                        <div className="my-6 space-y-4">
                            <p className="text-slate-300 text-sm leading-relaxed">
                                Your My Net platform subscription is <strong className="text-red-400">overdue</strong>. In accordance with your 3% monthly revenue agreement, router automation, client activations, and staff controls are <strong className="text-white">temporarily unresponsive</strong> until settled.
                            </p>

                            {/* Financial breakdown card */}
                            <div className="bg-slate-800/80 border border-white/10 rounded-2xl p-5 flex items-center justify-between">
                                <div>
                                    <span className="text-xs text-slate-400 block font-medium">Billing Period</span>
                                    <span className="text-sm font-bold text-white">{freezeInfo?.billing_month || "Current Cycle"}</span>
                                    <span className="text-xs text-slate-400 block mt-1">ISP Gross Revenue</span>
                                    <span className="text-xs font-semibold text-slate-300">KES {(freezeInfo?.gross_revenue || 0).toLocaleString()}</span>
                                </div>
                                <div className="text-right">
                                    <span className="text-xs text-red-400 font-bold block uppercase tracking-wider">Amount Due (3%)</span>
                                    <span className="text-2xl font-black text-white">
                                        KES {(freezeInfo?.overdue_amount || freezeInfo?.fee_due || 0).toLocaleString()}
                                    </span>
                                </div>
                            </div>

                            {/* Gateway Selector */}
                            <div className="grid grid-cols-2 gap-3 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setFreezeGateway("payhero")}
                                    className={`p-3 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-2 ${freezeGateway === "payhero"
                                            ? "border-blue-500 bg-blue-600/20 text-white ring-1 ring-blue-500"
                                            : "border-white/10 text-slate-400 hover:bg-white/5"
                                        }`}
                                >
                                    Express STK Push
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setFreezeGateway("mpesa")}
                                    className={`p-3 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-2 ${freezeGateway === "mpesa"
                                            ? "border-emerald-500 bg-emerald-600/20 text-white ring-1 ring-emerald-500"
                                            : "border-white/10 text-slate-400 hover:bg-white/5"
                                        }`}
                                >
                                    Direct Paybill
                                </button>
                            </div>

                            {/* Phone Input & Trigger */}
                            <div className="flex gap-2 pt-1">
                                <input
                                    type="text"
                                    value={freezePhone}
                                    onChange={(e) => setFreezePhone(e.target.value)}
                                    placeholder="Enter M-Pesa phone (07... or 254...)"
                                    className="flex-1 px-4 py-3 bg-white/[0.06] border border-white/15 rounded-xl text-white placeholder-slate-500 text-sm focus:outline-none focus:border-red-500"
                                />
                                <button
                                    onClick={handleSettleFreeze}
                                    disabled={payingFreeze}
                                    className="px-6 py-3 bg-red-600 hover:bg-red-500 text-white rounded-xl font-bold text-sm shadow-lg shadow-red-600/40 flex items-center gap-2 disabled:opacity-50 transition-all shrink-0"
                                >
                                    {payingFreeze ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                        <>
                                            <span>Settle & Restore</span>
                                            <ArrowRight size={14} />
                                        </>
                                    )}
                                </button>
                            </div>

                            {freezeMsg && (
                                <div className={`p-3 rounded-xl text-xs font-medium ${freezeMsg.type === "success"
                                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                                        : "bg-red-500/20 text-red-300 border border-red-500/30"
                                    }`}>
                                    {freezeMsg.text}
                                </div>
                            )}
                        </div>

                        <div className="pt-2 text-center border-t border-white/10">
                            <span className="text-[11px] text-slate-400">
                                Need manual review? Contact My Net Platform Support: <span className="text-white font-medium">+254 706 656 544</span>
                            </span>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
