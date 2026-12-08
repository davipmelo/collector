// How the Cloud looks: the settings under its gear (kept on this computer), and each theme's
// palette, so every theme draws the Cloud in several tones of its own instead of one color.

import { create } from "zustand";

export type CloudPalette = "mono" | "tags";
export type CloudBackground = "theme" | "glow";

export interface CloudLook {
  /** Mono: one color (the theme's, or the one picked). Tags: the tags' own colors. */
  palette: CloudPalette;
  /** The points' color picked for each theme (theme id → color); a theme not in it uses its own. */
  pointColors: Record<string, string>;
  /** The lines' color picked for each theme; a theme not in it uses its own subtle tone. */
  lineColors: Record<string, string>;
  /** Size of the points (×). */
  nodeSize: number;
  /** How much bigger the big tags are than the small ones, 0 (all the same size) – 100. */
  sizeContrast: number;
  /** A soft light fading out around the points: how strong, 0 (off) – 100… */
  glow: number;
  /** …and how far it reaches, 0–100. */
  glowReach: number;
  showLines: boolean;
  /** Opacity of the lines, 0–100. */
  lineOpacity: number;
  /** Thickness of the lines (×). */
  lineWidth: number;
  /** Share of all the connections drawn, 1–100 %: each tag's strongest first. */
  linkShare: number;
  showLabels: boolean;
  /** Size of the names (px). */
  labelSize: number;
  /** How many names show, 0 (only the biggest) – 100 (all that fit). */
  labelAmount: number;
  /** Room between the tags (×); changing it lays the Cloud out again. */
  spacing: number;
  background: CloudBackground;
  /** How strong the soft light behind the Cloud is, 0–100. */
  bgLight: number;
  /** The soft light's color picked for each theme; a theme not in it uses the points' color. */
  lightColors: Record<string, string>;
  /** Version of these settings (older ones are brought up to date when read). */
  v: number;
}

export const DEFAULT_LOOK: CloudLook = {
  palette: "mono",
  pointColors: {},
  lineColors: {},
  nodeSize: 1,
  sizeContrast: 50,
  glow: 40,
  glowReach: 40,
  showLines: true,
  lineOpacity: 55,
  lineWidth: 1,
  linkShare: 30,
  showLabels: true,
  labelSize: 12,
  labelAmount: 55,
  spacing: 1,
  background: "theme",
  bgLight: 50,
  lightColors: {},
  v: 2,
};

const KEY = "collector.cloudLook";

function load(): CloudLook {
  try {
    const v = { ...DEFAULT_LOOK, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
    // Settings from earlier test builds.
    if (v.background !== "theme" && v.background !== "glow") v.background = "glow";
    if (!["mono", "tags"].includes(v.palette)) v.palette = "mono";
    delete v.colorLines;
    delete v.linksPerTag;
    // v2: size 1.0 is what 0.4 was (there is more room to make the points smaller).
    if ((v.v ?? 1) < 2) v.nodeSize = Math.round((v.nodeSize / 0.4) * 20) / 20;
    v.v = 2;
    return v;
  } catch {
    return DEFAULT_LOOK;
  }
}

/** Kept on this computer as soon as anything changes. */
export const useCloudLook = create<{ look: CloudLook; set(p: Partial<CloudLook>): void; reset(): void }>((set, get) => ({
  look: load(),
  set(p) {
    const look = { ...get().look, ...p };
    localStorage.setItem(KEY, JSON.stringify(look));
    set({ look });
  },
  reset() {
    localStorage.removeItem(KEY);
    set({ look: DEFAULT_LOOK });
  },
}));

/** Has anything been changed from the defaults? */
export function lookChanged(l: CloudLook): boolean {
  return JSON.stringify(l) !== JSON.stringify(DEFAULT_LOOK);
}

/**
 * Each theme's own colors for the Cloud: the points in a striking color of the theme (not its
 * accent, which marks what is picked), the lines in a quiet, low-saturation tone of it.
 */
const THEME_COLORS: Record<string, { point: string; line: string; points: string[]; lines: string[] }> = {
  dark: { point: "#8ab4ff", line: "#5c5c68", points: ["#8ab4ff", "#f2f2f5", "#ff8fab", "#7ee0b8", "#c3a6ff", "#ffb37a"], lines: ["#5c5c68", "#45454f", "#76767f", "#4a5a78", "#5e5577"] },
  light: { point: "#2f6fd6", line: "#adadb8", points: ["#2f6fd6", "#1d1d22", "#d6456b", "#1f9e76", "#7c4dd6", "#d9762b"], lines: ["#adadb8", "#c4c4cc", "#93939e", "#a3b3d1", "#b9aacf"] },
  hacker: { point: "#3dff7e", line: "#3f7a52", points: ["#3dff7e", "#d8ffe2", "#00e5ff", "#a6ff00", "#7dffd4", "#00b347"], lines: ["#3f7a52", "#2a5a3a", "#6b9a7a", "#a9c9b2", "#3c6e6a"] },
  synthwave: { point: "#00e5ff", line: "#5e4a8a", points: ["#00e5ff", "#fffb96", "#b967ff", "#05ffa1", "#ff9b3d", "#f5eaff"], lines: ["#5e4a8a", "#463670", "#7a64a8", "#7a4672", "#3e5a8a"] },
  darkroom: { point: "#ff8a5c", line: "#6a4440", points: ["#ff8a5c", "#ffd2c2", "#e8e1df", "#ffb39a", "#c9a27e", "#ff6b3d"], lines: ["#6a4440", "#4e302c", "#86605a", "#5e5350", "#7a3a32"] },
  blueprint: { point: "#ffffff", line: "#4f80bd", points: ["#ffffff", "#b3e5ff", "#5ce1e6", "#9fb8ff", "#ffe8a3", "#4fa8ff"], lines: ["#4f80bd", "#3a689e", "#7aa2d4", "#4a8aa6", "#7088b8"] },
  noir: { point: "#d4d4d4", line: "#5a5a5a", points: ["#d4d4d4", "#ffffff", "#9a9a9a", "#bdbdbd", "#e6e6e6", "#7a7a7a"], lines: ["#5a5a5a", "#444444", "#727272", "#8a8a8a", "#333333"] },
  typewriter: { point: "#2c4a6e", line: "#b3a483", points: ["#2c4a6e", "#1d1a14", "#3d5a3a", "#7a5c3a", "#5a3e6b", "#8e2b21"], lines: ["#b3a483", "#c9bc9e", "#9c8d6c", "#a8a08e", "#8f8064"] },
};

/** The theme on screen ("Match system" is already resolved there). */
export function themeId(): string {
  const id = document.documentElement.dataset.theme ?? "dark";
  return THEME_COLORS[id] ? id : document.documentElement.dataset.tone === "light" ? "light" : "dark";
}

export function themeColors() {
  return THEME_COLORS[themeId()];
}

/** The points' color in this theme: the one picked, or the theme's own. */
export function pointColor(l: CloudLook): string {
  return l.pointColors[themeId()] ?? themeColors().point;
}

/** The soft light's color in this theme: the one picked, or the points' color. */
export function lightColor(l: CloudLook): string {
  return l.lightColors[themeId()] ?? pointColor(l);
}

/** The lines' color in this theme. */
export function lineColor(l: CloudLook): string {
  return l.lineColors[themeId()] ?? themeColors().line;
}
