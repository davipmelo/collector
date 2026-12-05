// Every theme the app has, in the order Settings lists them.

export type Theme = "dark" | "light" | "system" | "typewriter" | "noir" | "blueprint" | "hacker" | "darkroom" | "synthwave";

export interface ThemeInfo {
  id: Theme;
  /** Standard themes are translated; special ones keep their names. */
  label: string;
  group: "standard" | "special";
  /** Light themes share the light theme's fixes (data-tone="light"). */
  tone: "light" | "dark";
  /** Background, surface, accent: the little preview in the menu. */
  swatch: [string, string, string];
}

export const THEMES: ThemeInfo[] = [
  { id: "dark", label: "Dark", group: "standard", tone: "dark", swatch: ["#121214", "#27272c", "#ffbb00"] },
  { id: "light", label: "Light", group: "standard", tone: "light", swatch: ["#f3f3f5", "#e7e7eb", "#ffbb00"] },
  { id: "system", label: "Match system", group: "standard", tone: "dark", swatch: ["#121214", "#f3f3f5", "#ffbb00"] },
  { id: "typewriter", label: "Typewriter", group: "special", tone: "light", swatch: ["#f2ecdd", "#1d1a14", "#c0392b"] },
  { id: "noir", label: "Noir", group: "special", tone: "dark", swatch: ["#000000", "#2a2a2a", "#ffffff"] },
  { id: "blueprint", label: "Blueprint", group: "special", tone: "dark", swatch: ["#0f2b55", "#1c447c", "#7fd4ff"] },
  { id: "hacker", label: "Hacker", group: "special", tone: "dark", swatch: ["#000000", "#0f1c10", "#00ff66"] },
  { id: "darkroom", label: "Darkroom", group: "special", tone: "dark", swatch: ["#070606", "#181616", "#d92b1c"] },
  { id: "synthwave", label: "Synthwave", group: "special", tone: "dark", swatch: ["#10081d", "#25163d", "#ff3ea5"] },
];

/**
 * The theme to draw for a saved choice: "system" follows the system's light or dark, and a theme
 * this version doesn't have (Amber, removed in 0.2.2; Halloween and Christmas before it) is Dark.
 */
export function resolveTheme(theme: string, systemLight: boolean): ThemeInfo {
  if (theme === "system") return THEMES[systemLight ? 1 : 0];
  return THEMES.find((t) => t.id === theme) ?? THEMES[0];
}

/** Put the theme on the page. */
export function applyTheme(info: ThemeInfo) {
  document.documentElement.dataset.theme = info.id;
  document.documentElement.dataset.tone = info.tone;
}
