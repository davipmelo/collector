import type { Folder } from "./api";
import { t } from "./i18n";

/** The seven group colors from Effector. */
export const FOLDER_COLORS: { key: string; hex: string; name: string }[] = [
  { key: "red", hex: "#EB5757", get name() { return t("Red"); } },
  { key: "orange", hex: "#F2994A", get name() { return t("Orange"); } },
  { key: "yellow", hex: "#F2C94C", get name() { return t("Yellow"); } },
  { key: "green", hex: "#58BE6E", get name() { return t("Green"); } },
  { key: "blue", hex: "#569CF5", get name() { return t("Blue"); } },
  { key: "purple", hex: "#AA6EEB", get name() { return t("Purple"); } },
  { key: "gray", hex: "#969696", get name() { return t("Gray"); } },
];

function hexOf(color: string | null): string | null {
  if (!color) return null;
  return FOLDER_COLORS.find((c) => c.key === color)?.hex ?? (/^#[0-9a-f]{6}$/i.test(color) ? color : null);
}

/** Mix a color toward white (0 = unchanged, 1 = white). */
function lighten(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.round(v + (255 - v) * amount);
  const r = ch((n >> 16) & 255),
    g = ch((n >> 8) & 255),
    b = ch(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

/**
 * Color a folder shows: its own, or else its nearest colored parent's, a
 * little lighter for each level down. `inherited` says which case it is.
 */
export function folderColor(folder: Folder, byId: Map<string, Folder>): { hex: string; inherited: boolean } | null {
  let cur: Folder | undefined = folder;
  for (let depth = 0; cur && depth < 32; depth++) {
    const hex = hexOf(cur.color);
    if (hex) return { hex: depth ? lighten(hex, Math.min(0.6, depth * 0.22)) : hex, inherited: depth > 0 };
    cur = cur.parent ? byId.get(cur.parent) : undefined;
  }
  return null;
}
