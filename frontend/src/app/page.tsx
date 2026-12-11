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
    <div className="min-h-screen bg-[#0b0f17] text-slate-100 font-sans overflow-x-hidden max-w-full selection:bg-blue-600/30">
      {/* Top Announcement Bar */}
      <div className="bg-white text-slate-900 border-b border-slate-200 px-4 sm:px-6 py-2.5 text-xs sm:text-sm">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 truncate">
            <span className="font-bold text-[#041E54]">ISP My Net</span>
            <span className="text-slate-600 hidden sm:inline">
              3% pay-as-you-earn ISP billing &amp; free custom captive portal.
            </span>
          </div>
          <Link
            href="/signup?plan=revenue_share_3"
            className="font-semibold text-[#FF6B00] hover:text-[#e55f00] inline-flex items-center gap-1 shrink-0 transition-colors"
          >
            Get started <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Navigation */}
      <header className="sticky top-0 z-50 bg-[#0b0f17]/95 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center shrink-0">
            <div className="bg-white rounded-xl px-2.5 py-1 shadow-xs">
              <img
                src="/logo.png"
                alt="ISP My Net — Manage, Connect, Grow"
                className="h-9 sm:h-10 w-auto object-contain"
              />
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-8">
            {NAV_LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="text-sm text-slate-400 hover:text-white transition-colors font-medium"
              >
                {l.label}
              </Link>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-3">
            <Link
              href="/login"
              className="text-sm font-medium text-slate-300 hover:text-white px-3.5 py-2 transition-colors"
            >
              Sign in
            </Link>
            <Link
              href="/signup?plan=revenue_share_3"
              className="text-sm font-semibold bg-[#FF6B00] hover:bg-[#e55f00] text-white px-4 py-2 rounded-lg transition-colors"
            >
              Get started
            </Link>
          </div>

          <button
            className="md:hidden p-2 text-slate-300 hover:text-white rounded-lg"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="Toggle Menu"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-40 pt-24 bg-[#0b0f17]/98 flex flex-col gap-4 p-6 md:hidden">
          {NAV_LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="text-base font-medium text-slate-200 hover:text-white py-2.5 border-b border-white/10"
              onClick={() => setMenuOpen(false)}
            >
              {l.label}
            </Link>
          ))}
          <div className="pt-4 flex flex-col gap-3">
            <Link
              href="/login"
              className="text-center font-semibold text-slate-200 py-3 bg-[#121826] rounded-lg border border-white/10"
              onClick={() => setMenuOpen(false)}
            >
              Sign in
            </Link>
            <Link
              href="/signup?plan=revenue_share_3"
              className="text-center font-semibold bg-[#FF6B00] text-white py-3 rounded-lg"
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
            <p className="mt-5 text-base sm:text-lg text-slate-400 leading-relaxed max-w-2xl">
              Bill subscribers via M-Pesa and match every payment automatically. Manage MikroTik Hotspot, PPPoE, and your branded captive portal without fixed monthly fees.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/signup?plan=revenue_share_3"
                className="px-5 py-3 bg-[#FF6B00] hover:bg-[#e55f00] text-white font-semibold text-sm rounded-lg transition-colors"
              >
                Get started free
              </Link>
              <Link
                href="#pricing"
                className="px-5 py-3 bg-[#155EEF] hover:bg-[#1249c8] text-white font-medium text-sm rounded-lg transition-colors"
              >
                View 3% pricing
              </Link>
            </div>
            <p className="mt-4 text-xs text-slate-500">
              No upfront cost. Free custom captive portal included.
            </p>
          </div>

          {/* Clean Dark Product Preview */}
          <div className="mt-12 sm:mt-16 rounded-t-2xl border border-b-0 border-white/10 bg-[#101622] overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-12">
              {/* Mock Sidebar */}
              <div className="hidden md:block md:col-span-3 border-r border-white/[0.07] p-4 space-y-3 bg-[#0e131e]">
                <div className="flex items-center gap-2.5 pb-3 border-b border-white/[0.07]">
                  <img
                    src="/emblem.png"
                    alt="ISP My Net emblem"
                    className="w-7 h-7 rounded-md object-contain bg-white p-0.5"
                  />
                  <span className="text-sm font-semibold text-white">ISP My Net</span>
                </div>
                <div className="space-y-1 text-xs text-slate-400">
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
                        item.active ? "bg-blue-600/20 text-white font-medium border border-blue-500/25" : ""
                      }`}
                    >
                      <item.icon className={`w-3.5 h-3.5 ${item.active ? "text-orange-400" : "text-slate-400"}`} />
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
                    <p className="text-xs text-slate-500">Live collections &amp; network health</p>
                  </div>
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#151c2c] border border-white/10 text-xs text-slate-500 min-w-[220px]">
                    <Search className="w-3.5 h-3.5" />
                    <span>Search subscribers, routers, payments...</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    { label: "REVENUE TODAY", value: "KES 18,450", sub: "Matched automatically", accent: "text-orange-400" },
                    { label: "ONLINE NOW", value: "142", sub: "Hotspot & PPPoE", accent: "text-blue-400" },
                    { label: "CAPTIVE PORTAL", value: "Included", sub: "Custom logo & colors", accent: "text-blue-400" },
                    { label: "PLATFORM FEE", value: "3%", sub: "Pay only when paid", accent: "text-orange-400" },
                  ].map((card) => (
                    <div
                      key={card.label}
                      className="p-4 rounded-xl bg-[#151c2c] border border-white/[0.07] space-y-1.5"
                    >
                      <p className="text-[10px] tracking-wider uppercase text-slate-500 font-semibold">
                        {card.label}
                      </p>
                      <p className="text-lg font-bold text-white">{card.value}</p>
                      <p className={`text-[11px] font-medium ${card.accent}`}>{card.sub}</p>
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
            <p className="mt-3 text-sm sm:text-base text-slate-400">
              Replace spreadsheets, manual M-Pesa verification, and disconnected router scripts with one unified system.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {FEATURES.map((f, idx) => (
              <div
                key={f.title}
                className="p-5 rounded-xl bg-[#101622] border border-white/[0.07] hover:border-blue-500/30 transition-colors"
              >
                <div
                  className={`w-10 h-10 rounded-lg bg-[#161e2e] border border-white/[0.07] flex items-center justify-center mb-4 ${
                    idx % 2 === 0 ? "text-blue-400" : "text-orange-400"
                  }`}
                >
                  <f.icon className="w-5 h-5" />
                </div>
                <h3 className="font-semibold text-white text-sm mb-1.5">{f.title}</h3>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-20 sm:py-24 bg-[#0e131e] border-b border-white/[0.06]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="max-w-xl mb-12">
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-white">
              Get started in 3 steps
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-400">
              From sign-up to collecting automated M-Pesa hotspot &amp; PPPoE payments cleanly.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-5">
            {STEPS.map((s) => (
              <div
                key={s.step}
                className="p-6 rounded-xl bg-[#121928] border border-white/[0.07] space-y-3"
              >
                <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-md bg-orange-500/15 border border-orange-500/25 text-orange-400 font-mono text-xs font-semibold">
                  {s.step}
                </span>
                <h3 className="text-lg font-semibold text-white">{s.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="py-20 sm:py-24 border-b border-white/[0.06]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-semibold uppercase tracking-wider text-orange-400 mb-2">
              Transparent pricing
            </p>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-white">
              Simple 3% revenue share
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-400">
              No monthly license fee and zero extra charge for custom captive portals. If your ISP collects KES 0, you owe KES 0.
            </p>
          </div>

          <div className="grid lg:grid-cols-12 gap-6 items-stretch">
            {/* Plan Card */}
            <div className="lg:col-span-7 rounded-2xl p-6 sm:p-8 bg-[#101622] border border-white/10 flex flex-col justify-between space-y-6">
              <div>
                <div className="flex items-center justify-between gap-2 pb-5 border-b border-white/[0.07]">
                  <div>
                    <h3 className="text-xl font-bold text-white">All-Inclusive ISP Plan</h3>
                    <p className="text-xs text-slate-400 mt-1">
                      Full access from day one with unlimited routers and subscribers.
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-3xl sm:text-4xl font-bold text-white">3%</span>
                    <span className="block text-[11px] text-orange-400 font-medium">of collections</span>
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
                    <div key={feat} className="flex items-start gap-2.5 text-sm text-slate-300">
                      <Check className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-2">
                <Link
                  href="/signup?plan=revenue_share_3"
                  className="w-full py-3.5 px-5 bg-[#FF6B00] hover:bg-[#e55f00] text-white rounded-lg font-semibold text-sm transition-colors flex items-center justify-center gap-2"
                >
                  <span>Create free ISP account</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>

            {/* Fee Estimator */}
            <div className="lg:col-span-5 rounded-2xl p-6 sm:p-8 bg-[#101622] border border-white/10 flex flex-col justify-between space-y-6">
              <div>
                <div className="flex items-center gap-2.5 mb-5">
                  <div className="p-2 rounded-lg bg-[#161e2e] border border-white/10 text-blue-400">
                    <Calculator className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-white text-sm">Monthly Fee Estimator</h4>
                    <p className="text-xs text-slate-500">Slide to estimate your exact 3% share</p>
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
                  className="w-full accent-orange-500 bg-white/10 rounded-lg h-2 cursor-pointer"
                />

                <div className="flex flex-wrap gap-2 mt-4">
                  {[50000, 150000, 300000, 600000, 1000000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setEstimatedRevenue(amt)}
                      className={`text-xs px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                        estimatedRevenue === amt
                          ? "bg-[#155EEF] text-white"
                          : "bg-[#161e2e] text-slate-400 hover:text-white border border-white/[0.06]"
                      }`}
                    >
                      {amt >= 1000000 ? `${amt / 1000000}M` : `${amt / 1000}K`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="p-3.5 rounded-xl bg-orange-500/10 border border-orange-500/20 flex items-center justify-between">
                  <span className="text-xs text-orange-300 font-medium">Platform Fee (3%)</span>
                  <span className="text-base font-bold text-orange-300">
                    KES {Math.round(estimatedRevenue * 0.03).toLocaleString()}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/25 flex items-center justify-between">
                  <span className="text-xs text-blue-300 font-medium">Your ISP Keeps (97%)</span>
                  <span className="text-base font-bold text-blue-300">
                    KES {(estimatedRevenue - Math.round(estimatedRevenue * 0.03)).toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500 pt-1">
                  <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
                  <span>Direct M-Pesa payout to your Paybill or Till.</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-10 bg-[#0b0f17]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-sm text-slate-500">
          <div className="flex items-center gap-3">
            <div className="bg-white rounded-lg px-2 py-1">
              <img src="/logo.png" alt="ISP My Net" className="h-7 w-auto object-contain" />
            </div>
            <span>© {new Date().getFullYear()} ISP My Net</span>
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
