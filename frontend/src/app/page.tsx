"use client";
import Link from "next/link";
import { useState } from "react";
import {
  Wifi,
  CreditCard,
  Bot,
  Users,
  BarChart3,
  PhoneCall,
  Wrench,
  MessageSquare,
  ArrowRight,
  Menu,
  X,
  Check,
  Search,
  LayoutDashboard,
  Radio,
  Layers,
  Router,
  Palette,
  Calculator,
  CheckCircle2,
} from "lucide-react";

const NAV_LINKS = [
  { href: "#features", label: "Features" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#pricing", label: "Pricing" },
];

const FEATURES = [
  {
    icon: Wifi,
    title: "MikroTik & SmartOLT",
    desc: "Control Hotspot and PPPoE routers and monitor fiber OLT devices from one place.",
  },
  {
    icon: CreditCard,
    title: "M-Pesa Auto-Billing",
    desc: "Automated STK push and Paybill/Till matching activates subscribers immediately.",
  },
  {
    icon: Palette,
    title: "Free Captive Portal",
    desc: "Upload your logo, pick your brand color, and publish your WiFi portal at zero cost.",
  },
  {
    icon: Users,
    title: "Staff & Permissions",
    desc: "Role-based access for owners, managers, technicians, cashiers, and support agents.",
  },
  {
    icon: BarChart3,
    title: "Live Revenue & Invoices",
    desc: "Track daily and monthly mobile and voucher payments with clean reconciliation.",
  },
  {
    icon: PhoneCall,
    title: "Router Offline Alerts",
    desc: "Instant SMS notifications when any MikroTik router goes offline or recovers.",
  },
  {
    icon: Wrench,
    title: "Tickets & Dispatch",
    desc: "Assign subscriber issues, dispatch technicians, and resolve outages faster.",
  },
  {
    icon: Bot,
    title: "AI Support Assistant",
    desc: "Handle common customer voucher and connection questions automatically 24/7.",
  },
];

const STEPS = [
  {
    step: "01",
    title: "Create your ISP workspace",
    desc: "Register in two minutes with zero upfront or monthly subscription fees.",
  },
  {
    step: "02",
    title: "Link MikroTik & M-Pesa",
    desc: "Add your Paybill or Till settlement details and paste the generated RouterOS script.",
  },
  {
    step: "03",
    title: "Customize portal & go live",
    desc: "Brand your captive portal free, publish packages, and collect payments automatically.",
  },
];

export default function HomePage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [estimatedRevenue, setEstimatedRevenue] = useState(250000);

  return (
    <div className="min-h-screen bg-[#0d0f0e] text-zinc-100 font-sans overflow-x-hidden max-w-full selection:bg-emerald-600/30">
      {/* Top Announcement Bar */}
      <div className="bg-white text-zinc-900 border-b border-zinc-200 px-4 sm:px-6 py-2.5 text-xs sm:text-sm">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 truncate">
            <span className="font-bold text-zinc-950">My Net Cloud</span>
            <span className="text-zinc-500 hidden sm:inline">
              3% pay-as-you-earn ISP billing &amp; free custom captive portal.
            </span>
          </div>
          <Link
            href="/signup?plan=revenue_share_3"
            className="font-semibold text-zinc-900 hover:text-emerald-700 inline-flex items-center gap-1 shrink-0 transition-colors"
          >
            Get started <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Navigation */}
      <header className="sticky top-0 z-50 bg-[#0d0f0e]/95 backdrop-blur-md border-b border-white/[0.07]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <img src="/icon.svg" alt="My Net logo" className="w-8 h-8 rounded-lg" />
            <div className="leading-none">
              <span className="text-base font-bold tracking-tight text-white block">MY NET</span>
              <span className="text-[10px] tracking-widest uppercase text-zinc-500 font-medium">
                Billing System
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-8">
            {NAV_LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="text-sm text-zinc-400 hover:text-white transition-colors font-medium"
              >
                {l.label}
              </Link>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-3">
            <Link
              href="/login"
              className="text-sm font-medium text-zinc-300 hover:text-white px-3.5 py-2 transition-colors"
            >
              Sign in
            </Link>
            <Link
              href="/signup?plan=revenue_share_3"
              className="text-sm font-semibold bg-[#16a34a] hover:bg-[#15803d] text-white px-4 py-2 rounded-lg transition-colors"
            >
              Get started
            </Link>
          </div>

          <button
            className="md:hidden p-2 text-zinc-300 hover:text-white rounded-lg"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="Toggle Menu"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-40 pt-24 bg-[#0d0f0e]/98 flex flex-col gap-4 p-6 md:hidden">
          {NAV_LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="text-base font-medium text-zinc-200 hover:text-white py-2.5 border-b border-white/10"
              onClick={() => setMenuOpen(false)}
            >
              {l.label}
            </Link>
          ))}
          <div className="pt-4 flex flex-col gap-3">
            <Link
              href="/login"
              className="text-center font-semibold text-zinc-200 py-3 bg-[#171a18] rounded-lg border border-white/10"
              onClick={() => setMenuOpen(false)}
            >
              Sign in
            </Link>
            <Link
              href="/signup?plan=revenue_share_3"
              className="text-center font-semibold bg-[#16a34a] text-white py-3 rounded-lg"
              onClick={() => setMenuOpen(false)}
            >
              Get started free
            </Link>
          </div>
        </div>
      )}

      {/* Hero */}
      <section className="pt-16 sm:pt-20 pb-0 border-b border-white/[0.06]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="max-w-3xl">
            <h1 className="text-3xl sm:text-5xl md:text-[56px] font-bold tracking-tight text-white leading-[1.08]">
              ISP billing software and network automation in one platform
            </h1>
            <p className="mt-5 text-base sm:text-lg text-zinc-400 leading-relaxed max-w-2xl">
              Bill subscribers via M-Pesa and match every payment automatically. Manage MikroTik Hotspot, PPPoE, and your branded captive portal without fixed monthly fees.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/signup?plan=revenue_share_3"
                className="px-5 py-3 bg-[#16a34a] hover:bg-[#15803d] text-white font-semibold text-sm rounded-lg transition-colors"
              >
                Get started free
              </Link>
              <Link
                href="#pricing"
                className="px-5 py-3 bg-[#171a18] hover:bg-[#202422] border border-white/10 text-zinc-200 font-medium text-sm rounded-lg transition-colors"
              >
                View 3% pricing
              </Link>
            </div>
            <p className="mt-4 text-xs text-zinc-500">
              No upfront cost. Free custom captive portal included.
            </p>
          </div>

          {/* Clean Dark Product Preview */}
          <div className="mt-12 sm:mt-16 rounded-t-2xl border border-b-0 border-white/10 bg-[#121513] overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-12">
              {/* Mock Sidebar */}
              <div className="hidden md:block md:col-span-3 border-r border-white/[0.07] p-4 space-y-3 bg-[#101311]">
                <div className="flex items-center gap-2.5 pb-3 border-b border-white/[0.07]">
                  <img src="/icon.svg" alt="Workspace" className="w-6 h-6 rounded" />
                  <span className="text-sm font-semibold text-white">Your ISP</span>
                </div>
                <div className="space-y-1 text-xs text-zinc-400">
                  {[
                    { icon: LayoutDashboard, label: "Overview", active: true },
                    { icon: Users, label: "Subscribers" },
                    { icon: Radio, label: "Live sessions" },
                    { icon: Layers, label: "Plans & Vouchers" },
                    { icon: Router, label: "MikroTik Routers" },
                    { icon: CreditCard, label: "Payments" },
                    { icon: MessageSquare, label: "SMS Alerts" },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg ${
                        item.active ? "bg-white/[0.07] text-white font-medium" : ""
                      }`}
                    >
                      <item.icon className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{item.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Mock Workspace Body */}
              <div className="md:col-span-9 p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">Analytics</p>
                    <p className="text-xs text-zinc-500">Live collections &amp; network health</p>
                  </div>
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#171a18] border border-white/10 text-xs text-zinc-500 min-w-[220px]">
                    <Search className="w-3.5 h-3.5" />
                    <span>Search subscribers, routers, payments...</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    { label: "REVENUE TODAY", value: "KES 18,450", sub: "Matched automatically" },
                    { label: "ONLINE NOW", value: "142", sub: "Hotspot & PPPoE" },
                    { label: "CAPTIVE PORTAL", value: "Included", sub: "Custom logo & colors" },
                    { label: "PLATFORM FEE", value: "3%", sub: "Pay only when paid" },
                  ].map((card) => (
                    <div
                      key={card.label}
                      className="p-4 rounded-xl bg-[#171a18] border border-white/[0.07] space-y-1.5"
                    >
                      <p className="text-[10px] tracking-wider uppercase text-zinc-500 font-semibold">
                        {card.label}
                      </p>
                      <p className="text-lg font-bold text-white">{card.value}</p>
                      <p className="text-[11px] text-emerald-500 font-medium">{card.sub}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-20 sm:py-24 border-b border-white/[0.06]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mb-12">
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-white">
              Everything your ISP needs in one place
            </h2>
            <p className="mt-3 text-sm sm:text-base text-zinc-400">
              Replace spreadsheets, manual M-Pesa verification, and disconnected router scripts with one unified system.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="p-5 rounded-xl bg-[#131614] border border-white/[0.07] hover:border-white/15 transition-colors"
              >
                <div className="w-10 h-10 rounded-lg bg-[#1a1e1c] border border-white/[0.07] flex items-center justify-center mb-4 text-emerald-500">
                  <f.icon className="w-5 h-5" />
                </div>
                <h3 className="font-semibold text-white text-sm mb-1.5">{f.title}</h3>
                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-20 sm:py-24 bg-[#101311] border-b border-white/[0.06]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="max-w-xl mb-12">
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-white">
              Get started in 3 steps
            </h2>
            <p className="mt-3 text-sm sm:text-base text-zinc-400">
              From sign-up to collecting automated M-Pesa hotspot &amp; PPPoE payments cleanly.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-5">
            {STEPS.map((s) => (
              <div
                key={s.step}
                className="p-6 rounded-xl bg-[#141715] border border-white/[0.07] space-y-3"
              >
                <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-mono text-xs font-semibold">
                  {s.step}
                </span>
                <h3 className="text-lg font-semibold text-white">{s.title}</h3>
                <p className="text-sm text-zinc-400 leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="py-20 sm:py-24 border-b border-white/[0.06]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-500 mb-2">
              Transparent pricing
            </p>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-white">
              Simple 3% revenue share
            </h2>
            <p className="mt-3 text-sm sm:text-base text-zinc-400">
              No monthly license fee and zero extra charge for custom captive portals. If your ISP collects KES 0, you owe KES 0.
            </p>
          </div>

          <div className="grid lg:grid-cols-12 gap-6 items-stretch">
            {/* Plan Card */}
            <div className="lg:col-span-7 rounded-2xl p-6 sm:p-8 bg-[#131614] border border-white/10 flex flex-col justify-between space-y-6">
              <div>
                <div className="flex items-center justify-between gap-2 pb-5 border-b border-white/[0.07]">
                  <div>
                    <h3 className="text-xl font-bold text-white">All-Inclusive ISP Plan</h3>
                    <p className="text-xs text-zinc-400 mt-1">
                      Full access from day one with unlimited routers and subscribers.
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-3xl sm:text-4xl font-bold text-white">3%</span>
                    <span className="block text-[11px] text-zinc-400">of collections</span>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3 pt-6">
                  {[
                    "Unlimited MikroTik & SmartOLT routers",
                    "Automated M-Pesa Paybill & Till billing",
                    "Free custom branded captive portal",
                    "Hotspot vouchers & PPPoE automation",
                    "SMS router offline alerts & logs",
                    "Staff roles, tickets & payroll",
                  ].map((feat) => (
                    <div key={feat} className="flex items-start gap-2.5 text-sm text-zinc-300">
                      <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-2">
                <Link
                  href="/signup?plan=revenue_share_3"
                  className="w-full py-3.5 px-5 bg-[#16a34a] hover:bg-[#15803d] text-white rounded-lg font-semibold text-sm transition-colors flex items-center justify-center gap-2"
                >
                  <span>Create free ISP account</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>

            {/* Fee Estimator */}
            <div className="lg:col-span-5 rounded-2xl p-6 sm:p-8 bg-[#131614] border border-white/10 flex flex-col justify-between space-y-6">
              <div>
                <div className="flex items-center gap-2.5 mb-5">
                  <div className="p-2 rounded-lg bg-[#1a1e1c] border border-white/10 text-emerald-500">
                    <Calculator className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-white text-sm">Monthly Fee Estimator</h4>
                    <p className="text-xs text-zinc-500">Slide to estimate your exact 3% share</p>
                  </div>
                </div>

                <div className="text-2xl font-bold text-white mb-3">
                  KES {estimatedRevenue.toLocaleString()}
                </div>

                <input
                  type="range"
                  min="20000"
                  max="1500000"
                  step="10000"
                  value={estimatedRevenue}
                  onChange={(e) => setEstimatedRevenue(Number(e.target.value))}
                  className="w-full accent-emerald-500 bg-white/10 rounded-lg h-2 cursor-pointer"
                />

                <div className="flex flex-wrap gap-2 mt-4">
                  {[50000, 150000, 300000, 600000, 1000000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setEstimatedRevenue(amt)}
                      className={`text-xs px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                        estimatedRevenue === amt
                          ? "bg-[#16a34a] text-white"
                          : "bg-[#1b1f1d] text-zinc-400 hover:text-white border border-white/[0.06]"
                      }`}
                    >
                      {amt >= 1000000 ? `${amt / 1000000}M` : `${amt / 1000}K`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="p-3.5 rounded-xl bg-[#181b19] border border-white/[0.07] flex items-center justify-between">
                  <span className="text-xs text-zinc-400">Platform Fee (3%)</span>
                  <span className="text-base font-bold text-white">
                    KES {Math.round(estimatedRevenue * 0.03).toLocaleString()}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between">
                  <span className="text-xs text-emerald-400 font-medium">Your ISP Keeps (97%)</span>
                  <span className="text-base font-bold text-emerald-400">
                    KES {(estimatedRevenue - Math.round(estimatedRevenue * 0.03)).toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs text-zinc-500 pt-1">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>Direct M-Pesa payout to your Paybill or Till.</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-10 bg-[#0d0f0e]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-sm text-zinc-500">
          <div className="flex items-center gap-2.5">
            <img src="/icon.svg" alt="My Net" className="w-6 h-6 rounded" />
            <span className="font-semibold text-zinc-300">My Net</span>
            <span>© {new Date().getFullYear()}</span>
          </div>
          <div className="flex flex-wrap gap-6">
            <Link href="/terms" className="hover:text-white transition-colors">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-white transition-colors">
              Privacy
            </Link>
            <Link href="#pricing" className="hover:text-white transition-colors">
              Pricing
            </Link>
            <a
              href="https://wa.me/254706656544"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-white transition-colors"
            >
              WhatsApp Support
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
