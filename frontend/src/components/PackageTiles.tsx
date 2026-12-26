"use client";
import React from "react";
import { PortalTheme } from "@/lib/portalTheme";

export type Pkg = { id: number | string; name: string; price: number; duration_label: string; speed_limit?: string };

export function ThemeFonts({ theme }: { theme: PortalTheme }) {
  const fam = Array.from(new Set([theme.fontBody, theme.fontDisplay])).map((f) => `family=${f.replace(/ /g, "+")}:wght@400;600;700`).join("&");
  return <link rel="stylesheet" href={`https://fonts.googleapis.com/css2?${fam}&display=swap`} />;
}

const Corner = ({ theme, pos }: { theme: PortalTheme; pos: string }) => {
  const [v, h] = pos.split("-");
  return (
    <span aria-hidden style={{ position: "absolute", [v]: 10, [h]: 10, width: 18, height: 18, pointerEvents: "none",
      [`border${v === "top" ? "Top" : "Bottom"}`]: `2px solid ${theme.accent}`,
      [`border${h === "left" ? "Left" : "Right"}`]: `2px solid ${theme.accent}` } as React.CSSProperties} />
  );
};

/** Outer framed panel; wraps everything the customer sees (tiles, phone box, pay button). */
export function PortalShell({ theme, children }: { theme: PortalTheme; children: React.ReactNode }) {
  return (
    <div style={{ position: "relative", width: "100%", maxWidth: theme.panelWidth, margin: "0 auto", padding: 18,
      background: theme.panelBg, color: theme.text, fontFamily: `'${theme.fontBody}', sans-serif`,
      border: `${Math.max(theme.borderWidth, 1)}px solid ${theme.panelBorder}`, borderRadius: theme.radius + 6,
      boxShadow: theme.shadow ? "0 20px 50px rgba(0,0,0,.45)" : "none" }}>
      <ThemeFonts theme={theme} />
      {theme.corners && ["top-left", "top-right", "bottom-left", "bottom-right"].map((p) => <Corner key={p} theme={theme} pos={p} />)}
      {children}
    </div>
  );
}

export function PackageTiles({ theme, packages, selectedId, onSelect }: {
  theme: PortalTheme; packages: Pkg[]; selectedId?: number | string | null; onSelect: (p: Pkg) => void;
}) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${theme.columns}, minmax(0, 1fr))`, gap: theme.gap }}>
      {packages.map((p, i) => {
        const on = selectedId === p.id;
        return (
          <button key={p.id} type="button" onClick={() => onSelect(p)} aria-pressed={on}
            style={{ minHeight: theme.tileHeight, padding: 12, textAlign: "left", cursor: "pointer", display: "flex", flexDirection: "column",
              justifyContent: "space-between", color: theme.text, borderRadius: theme.radius,
              border: `${theme.borderWidth}px solid ${on ? theme.selectedBorder : theme.tileBorder}`,
              background: on ? `linear-gradient(145deg, ${theme.selectedFrom}, ${theme.selectedTo})` : theme.tileBg,
              boxShadow: theme.shadow ? "0 6px 14px rgba(0,0,0,.35)" : "none", fontFamily: "inherit" }}>
            <div>
              {theme.numbered && (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: theme.accent,
                  fontFamily: `'${theme.fontDisplay}', serif`, fontWeight: 700, fontSize: 14, paddingBottom: 4,
                  borderBottom: theme.dashedDivider ? `1px dashed ${theme.tileBorder}` : "none" }}>
                  <span>{String(i + 1).padStart(2, "0")}</span>
                  <span aria-hidden>{theme.sparkle && on ? "✦" : "○"}</span>
                </div>
              )}
              <div style={{ fontWeight: 700, fontSize: 14, marginTop: 10, lineHeight: 1.2 }}>{p.name}</div>
              <div style={{ color: theme.muted, fontSize: 12, marginTop: 2 }}>for {p.duration_label}</div>
              {theme.showSpeed && p.speed_limit && <div style={{ color: theme.muted, fontSize: 11 }}>{p.speed_limit}</div>}
            </div>
            <div style={{ color: theme.accent, display: "flex", alignItems: "baseline", gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>{theme.currencyLabel}</span>
              <span style={{ fontFamily: `'${theme.fontDisplay}', serif`, fontSize: 24, fontWeight: 700 }}>{p.price}</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
