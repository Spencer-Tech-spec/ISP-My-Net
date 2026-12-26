// Theme for the customer packages page. Values come from the database, so every
// field is validated before it reaches an inline style.
export type PortalTheme = {
  preset: string;
  pageBg: string; panelBg: string; panelBorder: string;
  tileBg: string; tileBorder: string;
  selectedFrom: string; selectedTo: string; selectedBorder: string;
  accent: string; text: string; muted: string;
  buttonBg: string; buttonText: string;
  fontBody: string; fontDisplay: string;
  panelWidth: number; columns: number; tileHeight: number; gap: number; radius: number; borderWidth: number;
  shadow: boolean; numbered: boolean; corners: boolean; dashedDivider: boolean; sparkle: boolean; showSpeed: boolean;
  currencyLabel: string;
};

export const FONTS = ["Plus Jakarta Sans", "Outfit", "Inter", "Poppins", "Playfair Display", "Fraunces", "Montserrat", "Space Grotesk"];

export const DEFAULT_THEME: PortalTheme = {
  preset: "Emerald & Gold",
  pageBg: "#07120d", panelBg: "#0d1d15", panelBorder: "#6b5d2e",
  tileBg: "#11271b", tileBorder: "#3f4a2c",
  selectedFrom: "#9b2a35", selectedTo: "#6f1320", selectedBorder: "#f3c969",
  accent: "#e7b84b", text: "#f4f1e6", muted: "#9db3a5",
  buttonBg: "#c8283a", buttonText: "#ffffff",
  fontBody: "Outfit", fontDisplay: "Playfair Display",
  panelWidth: 460, columns: 3, tileHeight: 150, gap: 12, radius: 14, borderWidth: 2,
  shadow: true, numbered: true, corners: true, dashedDivider: true, sparkle: true, showSpeed: false,
  currencyLabel: "Ksh",
};

export const PRESETS: Record<string, Partial<PortalTheme>> = {
  "Emerald & Gold": {},
  "Midnight Blue": { preset: "Midnight Blue", pageBg: "#050b1a", panelBg: "#0b1530", panelBorder: "#2b4a8a", tileBg: "#12204a", tileBorder: "#27407a", selectedFrom: "#2563eb", selectedTo: "#1e3a8a", selectedBorder: "#93c5fd", accent: "#7dd3fc", text: "#eef4ff", muted: "#9fb3d9", buttonBg: "#2563eb" },
  "Sunset": { preset: "Sunset", pageBg: "#1a0b10", panelBg: "#2a1119", panelBorder: "#8a3b4a", tileBg: "#3a1823", tileBorder: "#6b2c3b", selectedFrom: "#f97316", selectedTo: "#be185d", selectedBorder: "#fde68a", accent: "#fdba74", text: "#fff4ec", muted: "#d7a9b4", buttonBg: "#f97316" },
  "Clean Light": { preset: "Clean Light", pageBg: "#f1f5f9", panelBg: "#ffffff", panelBorder: "#cbd5e1", tileBg: "#f8fafc", tileBorder: "#e2e8f0", selectedFrom: "#2563eb", selectedTo: "#1d4ed8", selectedBorder: "#1e40af", accent: "#b45309", text: "#0f172a", muted: "#64748b", buttonBg: "#16a34a", fontDisplay: "Fraunces", shadow: false },
};

const COLOR_KEYS = ["pageBg","panelBg","panelBorder","tileBg","tileBorder","selectedFrom","selectedTo","selectedBorder","accent","text","muted","buttonBg","buttonText"] as const;
const BOOL_KEYS = ["shadow","numbered","corners","dashedDivider","sparkle","showSpeed"] as const;
const clamp = (v: unknown, min: number, max: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : d;
};

export function sanitizeTheme(input: unknown): PortalTheme {
  const src = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const t: PortalTheme = { ...DEFAULT_THEME };
  for (const k of COLOR_KEYS) if (typeof src[k] === "string" && /^#[0-9a-fA-F]{6}$/.test(src[k] as string)) t[k] = src[k] as string;
  for (const k of BOOL_KEYS) if (typeof src[k] === "boolean") t[k] = src[k] as boolean;
  if (FONTS.includes(src.fontBody as string)) t.fontBody = src.fontBody as string;
  if (FONTS.includes(src.fontDisplay as string)) t.fontDisplay = src.fontDisplay as string;
  t.panelWidth = clamp(src.panelWidth, 300, 720, t.panelWidth);
  t.columns = clamp(src.columns, 1, 4, t.columns);
  t.tileHeight = clamp(src.tileHeight, 90, 260, t.tileHeight);
  t.gap = clamp(src.gap, 4, 28, t.gap);
  t.radius = clamp(src.radius, 0, 32, t.radius);
  t.borderWidth = clamp(src.borderWidth, 0, 5, t.borderWidth);
  if (typeof src.currencyLabel === "string") t.currencyLabel = src.currencyLabel.replace(/[^\w .$]/g, "").slice(0, 6) || "Ksh";
  if (typeof src.preset === "string") t.preset = src.preset.slice(0, 30);
  return t;
}
