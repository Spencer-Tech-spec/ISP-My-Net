"use client";
import React, { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase";
import { authHeaders } from "@/lib/authFetch";
import { getClientTenantContext } from "@/utils/tenant";
import { PackageTiles, PortalShell, Pkg } from "@/components/PackageTiles";
import { DEFAULT_THEME, FONTS, PRESETS, PortalTheme, sanitizeTheme } from "@/lib/portalTheme";

const SAMPLE: Pkg[] = [
  { id: 1, name: "UNLIMITED 1 DAY", price: 30, duration_label: "1 Day" },
  { id: 2, name: "12HRS", price: 20, duration_label: "12 Hours" },
  { id: 3, name: "Unlimited 1 month", price: 450, duration_label: "1 Month" },
  { id: 4, name: "2 days Unlimited", price: 40, duration_label: "2 Days" },
  { id: 5, name: "1 week unlimited", price: 150, duration_label: "7 Days" },
  { id: 6, name: "Unlimited 1hour", price: 7, duration_label: "1 Hour" },
];
const COLORS: [keyof PortalTheme, string][] = [
  ["pageBg", "Page background"], ["panelBg", "Panel background"], ["panelBorder", "Panel border"],
  ["tileBg", "Package card"], ["tileBorder", "Card border"], ["selectedFrom", "Selected card (start)"],
  ["selectedTo", "Selected card (end)"], ["selectedBorder", "Selected border"], ["accent", "Numbers & prices"],
  ["text", "Main text"], ["muted", "Small text"], ["buttonBg", "Pay button"], ["buttonText", "Pay button text"],
];
const SLIDERS: [keyof PortalTheme, string, number, number][] = [
  ["panelWidth", "Page width (px)", 300, 720], ["columns", "Cards per row", 1, 4], ["tileHeight", "Card height (px)", 90, 260],
  ["gap", "Space between cards", 4, 28], ["radius", "Corner roundness", 0, 32], ["borderWidth", "Border thickness", 0, 5],
];
const TOGGLES: [keyof PortalTheme, string][] = [
  ["numbered", "Card numbers"], ["dashedDivider", "Dashed divider"], ["corners", "Gold corner frames"],
  ["sparkle", "Sparkle on selected"], ["shadow", "Shadows"], ["showSpeed", "Show speed on cards"],
];
const box = "bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-sm text-white";

export default function PortalDesignPage() {
  const supabase = createClient();
  const [theme, setTheme] = useState<PortalTheme>(DEFAULT_THEME);
  const [ctx, setCtx] = useState<{ ispId?: string; id?: string; email?: string }>({});
  const [selected, setSelected] = useState<number | string | null>(1);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      const { ispId, user } = await getClientTenantContext(supabase);
      const target = localStorage.getItem("impersonate_isp_id") || ispId || undefined;
      setCtx({ ispId: target, id: user?.id, email: user?.email });
      const q = new URLSearchParams();
      if (target) q.set("isp_id", target);
      if (user?.id) q.set("owner_id", user.id);
      if (user?.email) q.set("email", user.email);
      const res = await fetch(`/api/branding?${q}`);
      if (res.ok) setTheme(sanitizeTheme((await res.json()).branding?.portal_theme));
    })();
  }, []);

  const set = (k: keyof PortalTheme, v: string | number | boolean) => setTheme((t) => sanitizeTheme({ ...t, [k]: v, preset: "Custom" }));

  const save = async () => {
    setMsg("Saving…");
    const res = await fetch("/api/branding", {
      method: "POST", headers: { "Content-Type": "application/json", ...(await authHeaders(supabase)) },
      body: JSON.stringify({ isp_id: ctx.ispId, owner_id: ctx.id, owner_email: ctx.email, portal_theme: theme }),
    });
    setMsg(res.ok ? "Saved. Customers see this the next time they open the page." : "Could not save. Has add_portal_theme.sql been run?");
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 p-4 lg:p-8">
      <div className="max-w-6xl mx-auto grid lg:grid-cols-[360px_1fr] gap-6">
        <section className="space-y-5">
          <h1 className="text-2xl font-bold">Packages page design</h1>
          <div className="flex flex-wrap gap-2">
            {Object.keys(PRESETS).map((name) => (
              <button key={name} className={`${box} hover:border-white`} onClick={() => setTheme(sanitizeTheme({ ...DEFAULT_THEME, ...PRESETS[name], preset: name }))}>{name}</button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {COLORS.map(([k, label]) => (
              <label key={k} className="text-xs text-slate-400 flex flex-col gap-1">{label}
                <input type="color" className="w-full h-9 rounded cursor-pointer bg-transparent" value={theme[k] as string} onChange={(e) => set(k, e.target.value)} />
              </label>
            ))}
          </div>
          {SLIDERS.map(([k, label, min, max]) => (
            <label key={k} className="block text-xs text-slate-400">{label}: <b className="text-white">{theme[k] as number}</b>
              <input type="range" className="w-full" min={min} max={max} value={theme[k] as number} onChange={(e) => set(k, Number(e.target.value))} />
            </label>
          ))}
          <div className="grid grid-cols-2 gap-3">
            {(["fontBody", "fontDisplay"] as const).map((k) => (
              <label key={k} className="text-xs text-slate-400 flex flex-col gap-1">{k === "fontBody" ? "Text font" : "Numbers & prices font"}
                <select className={box} value={theme[k]} onChange={(e) => set(k, e.target.value)}>{FONTS.map((f) => <option key={f}>{f}</option>)}</select>
              </label>
            ))}
            <label className="text-xs text-slate-400 flex flex-col gap-1">Currency label
              <input className={box} maxLength={6} value={theme.currencyLabel} onChange={(e) => set("currencyLabel", e.target.value)} />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {TOGGLES.map(([k, label]) => (
              <label key={k} className="text-sm flex items-center gap-2"><input type="checkbox" checked={theme[k] as boolean} onChange={(e) => set(k, e.target.checked)} />{label}</label>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <button className="px-5 py-2.5 rounded-xl bg-emerald-600 font-bold" onClick={save}>Save design</button>
            <button className={box} onClick={() => setTheme(DEFAULT_THEME)}>Reset</button>
          </div>
          {msg && <p role="status" className="text-sm text-slate-300">{msg}</p>}
        </section>

        <section className="rounded-2xl p-4 lg:sticky lg:top-6 self-start" style={{ background: theme.pageBg }}>
          <p className="text-xs mb-3" style={{ color: theme.muted }}>Live preview (what customers see)</p>
          <PortalShell theme={theme}>
            <PackageTiles theme={theme} packages={SAMPLE} selectedId={selected} onSelect={(p) => setSelected(p.id)} />
            <div style={{ marginTop: 16, padding: 12, border: `1px solid ${theme.tileBorder}`, borderRadius: theme.radius, background: theme.tileBg }}>
              <div style={{ padding: 12, borderRadius: theme.radius, border: `1px solid ${theme.tileBorder}`, color: theme.muted }}>+254 &nbsp; Enter phone number</div>
              <div style={{ marginTop: 10, padding: 14, textAlign: "center", fontWeight: 700, borderRadius: theme.radius, background: theme.buttonBg, color: theme.buttonText }}>
                Pay {theme.currencyLabel} {SAMPLE.find((p) => p.id === selected)?.price ?? 0}
              </div>
            </div>
          </PortalShell>
        </section>
      </div>
    </div>
  );
}
