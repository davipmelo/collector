import type { Item, Kind } from "./api";
import { t } from "./i18n";

export const FAMILIES: { key: string; label: string; color: string }[] = [
  { key: "red", get label() { return t("Red"); }, color: "#e5484d" },
  { key: "orange", get label() { return t("Orange"); }, color: "#f76b15" },
  { key: "yellow", get label() { return t("Yellow"); }, color: "#ffd60a" },
  { key: "green", get label() { return t("Green"); }, color: "#30a46c" },
  { key: "teal", get label() { return t("Teal"); }, color: "#12a594" },
  { key: "blue", get label() { return t("Blue"); }, color: "#0090ff" },
  { key: "purple", get label() { return t("Purple"); }, color: "#8e4ec6" },
  { key: "pink", get label() { return t("Pink"); }, color: "#e93d82" },
  { key: "brown", get label() { return t("Brown"); }, color: "#8d5a3b" },
  { key: "black", get label() { return t("Black"); }, color: "#111113" },
  { key: "gray", get label() { return t("Gray"); }, color: "#8b8d98" },
  { key: "white", get label() { return t("White"); }, color: "#f4f4f5" },
];

const HUES = ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "brown"];
const WARM = ["red", "orange", "yellow", "brown", "pink"];
const COOL = ["green", "teal", "blue", "purple"];

export const LABELS: { key: string; label: string; color: string }[] = [
  { key: "red", get label() { return t("Red"); }, color: "#ef4444" },
  { key: "yellow", get label() { return t("Yellow"); }, color: "#facc15" },
  { key: "green", get label() { return t("Green"); }, color: "#22c55e" },
  { key: "blue", get label() { return t("Blue"); }, color: "#3b82f6" },
  { key: "purple", get label() { return t("Purple"); }, color: "#a855f7" },
];

export type Orientation = "portrait" | "landscape" | "square" | "panorama";
export type Tone = "bw" | "color" | "warm" | "cool" | "light" | "dark";
export type Source =
  | { kind: "all" }
  | { kind: "uncategorized" }
  | { kind: "untagged" }
  | { kind: "recent" }
  | { kind: "favorites" }
  | { kind: "similar" }
  | { kind: "trash" }
  | { kind: "folder"; id: string }
  | { kind: "tag"; tag: string }
  | { kind: "bin"; id: string };

export interface Filters {
  text: string;
  ratingOp: ">=" | "=" | "<=";
  rating: number | null;
  /** Only items marked as favorite. */
  favorites: boolean;
  labels: string[];
  kinds: Kind[];
  orientations: Orientation[];
  colors: string[];
  colorHex: string | null;
  colorTolerance: number;
  /** Minimum share of the image (0-1) the exact color must cover; 0 = any amount. */
  colorAmount: number;
  tones: Tone[];
  tags: string[];
  tagMode: "any" | "all";
  minWidth: number | null;
  site: string;
}

export const emptyFilters: Filters = {
  text: "",
  ratingOp: ">=",
  rating: null,
  favorites: false,
  labels: [],
  kinds: [],
  orientations: [],
  colors: [],
  colorHex: null,
  colorTolerance: 20,
  colorAmount: 0,
  tones: [],
  tags: [],
  tagMode: "any",
  minWidth: null,
  site: "",
};

export function activeFilterCount(f: Filters) {
  let n = 0;
  if (f.text.trim()) n++;
  if (f.rating !== null) n++;
  if (f.favorites) n++;
  if (f.labels.length) n++;
  if (f.kinds.length) n++;
  if (f.orientations.length) n++;
  if (f.colors.length || f.colorHex) n++;
  if (f.tones.length) n++;
  if (f.tags.length) n++;
  if (f.minWidth) n++;
  if (f.site.trim()) n++;
  return n;
}

export type SortKey = "imported" | "created" | "rating" | "name" | "size" | "random";
export interface Sort {
  key: SortKey;
  desc: boolean;
}

/** What a type is called in the interface. */
export function kindLabel(k: Kind): string {
  return k === "image" ? t("Images") : k === "gif" ? t("GIFs") : k === "video" ? t("Videos") : k === "youtube" ? "YouTube" : t("Texts");
}

export function dims(it: Item): [number, number] {
  return [it.width || it.media?.w || 0, it.height || it.media?.h || 0];
}

export function orientationOf(it: Item): Orientation | null {
  const [w, h] = dims(it);
  if (!w || !h) return null;
  const r = w / h;
  if (r >= 2) return "panorama";
  if (r > 1.05) return "landscape";
  if (r < 0.95) return "portrait";
  return "square";
}

export function hostOf(url: string | null): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// ----- color math (same as the Rust side) -----
function lin(c: number) {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
export function hexToLab(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const r = lin((n >> 16) & 255),
    g = lin((n >> 8) & 255),
    b = lin(n & 255);
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x),
    fy = f(y),
    fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
const labCache = new Map<string, [number, number, number]>();
function labOf(hex: string) {
  let v = labCache.get(hex);
  if (!v) {
    v = hexToLab(hex);
    labCache.set(hex, v);
  }
  return v;
}

function share(it: Item, keys: string[]) {
  const fam = it.media?.fam;
  if (!fam) return 0;
  let s = 0;
  for (const k of keys) s += fam[k] ?? 0;
  return s;
}

function matchesTone(it: Item, t: Tone): boolean {
  if (!it.media?.fam) return false;
  const colored = share(it, HUES);
  switch (t) {
    case "bw":
      return colored < 0.04;
    case "color":
      return colored >= 0.04;
    case "warm":
      return colored > 0.1 && share(it, WARM) > share(it, COOL) * 1.5;
    case "cool":
      return colored > 0.1 && share(it, COOL) > share(it, WARM) * 1.5;
    case "light":
      return (it.media.lum ?? 0.5) > 0.62;
    case "dark":
      return (it.media.lum ?? 0.5) < 0.32;
  }
}

export function inSource(it: Item, src: Source, similar: Set<string> | null, now: number): boolean {
  if (src.kind === "trash") return it.deletedAt !== null;
  if (it.deletedAt !== null) return false;
  switch (src.kind) {
    case "all":
      return true;
    case "uncategorized":
      return it.folders.length === 0;
    case "untagged":
      return it.tags.length === 0;
    case "recent":
      return now - it.importedAt < 7 * 24 * 3600 * 1000;
    case "favorites":
      return it.flag === 1;
    case "similar":
      return similar?.has(it.id) ?? false;
    case "folder":
      return it.folders.includes(src.id);
    case "tag":
      return it.tags.includes(src.tag);
    case "bin":
      return false; // matched with the bin's rules (see bins.ts)
  }
}

export function matches(it: Item, f: Filters): boolean {
  const text = f.text.trim().toLowerCase();
  if (text) {
    const hay = `${it.name} ${it.tags.join(" ")} ${it.note ?? ""} ${it.sourceUrl ?? ""} ${it.ext} ${it.text ?? ""} ${it.kind === "youtube" ? "youtube" : ""}`.toLowerCase();
    for (const word of text.split(/\s+/)) if (!hay.includes(word)) return false;
  }
  if (f.rating !== null) {
    if (f.ratingOp === ">=" && it.rating < f.rating) return false;
    if (f.ratingOp === "=" && it.rating !== f.rating) return false;
    if (f.ratingOp === "<=" && it.rating > f.rating) return false;
  }
  if (f.favorites && it.flag !== 1) return false;
  if (f.labels.length && !f.labels.includes(it.label ?? "none")) return false;
  if (f.kinds.length && !f.kinds.includes(it.kind)) return false;
  if (f.orientations.length) {
    const o = orientationOf(it);
    if (!o) return false;
    const ok = f.orientations.some((want) => want === o || (want === "landscape" && o === "panorama"));
    if (!ok) return false;
  }
  if (f.colors.length) {
    const fam = it.media?.fam;
    if (!fam) return false;
    if (!f.colors.some((c) => (fam[c] ?? 0) >= 0.12)) return false;
  }
  if (f.colorHex) {
    const pal = it.media?.palette;
    if (!pal) return false;
    const target = labOf(f.colorHex);
    // Palette entries close enough to the color; their shares add up to how much of the image it covers.
    let covered = 0;
    let present = false;
    for (const [hex, s] of pal) {
      const l = labOf(hex);
      if (Math.hypot(l[0] - target[0], l[1] - target[1], l[2] - target[2]) > f.colorTolerance) continue;
      covered += s;
      if (s >= 0.06) present = true;
    }
    const hit = f.colorAmount > 0 ? covered >= f.colorAmount : present;
    if (!hit) return false;
  }
  if (f.tones.length && !f.tones.every((t) => matchesTone(it, t))) return false;
  if (f.tags.length) {
    if (f.tagMode === "all" ? !f.tags.every((t) => it.tags.includes(t)) : !f.tags.some((t) => it.tags.includes(t)))
      return false;
  }
  if (f.minWidth && Math.max(...dims(it)) < f.minWidth) return false;
  if (f.site.trim() && !hostOf(it.sourceUrl).includes(f.site.trim().toLowerCase())) return false;
  return true;
}

function hashStr(s: string, seed: number) {
  let h = seed ^ 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function sortItems(items: Item[], sort: Sort, seed: number): Item[] {
  const dir = sort.desc ? -1 : 1;
  const out = items.slice();
  const by = (fn: (it: Item) => number | string) =>
    out.sort((a, b) => {
      const x = fn(a),
        y = fn(b);
      if (x < y) return -dir;
      if (x > y) return dir;
      return a.id < b.id ? 1 : -1;
    });
  switch (sort.key) {
    case "imported":
      return by((i) => i.importedAt);
    case "created":
      return by((i) => i.createdAt ?? i.importedAt);
    case "rating":
      return by((i) => i.rating);
    case "name":
      return by((i) => i.name.toLowerCase());
    case "size":
      return by((i) => i.size);
    case "random":
      return out.sort((a, b) => hashStr(a.id, seed) - hashStr(b.id, seed));
  }
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export function formatDuration(s: number | null | undefined) {
  if (!s && s !== 0) return "";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

/** Film and video formats that are known by their decimal ratio (2.35:1, not 47:20). */
const CINEMA = [1.33, 1.37, 1.43, 1.66, 1.85, 1.9, 2.0, 2.2, 2.35, 2.39, 2.4, 2.55, 2.76];
/** The ratios people know by name, wide side first. */
const COMMON: [number, number][] = [[1, 1], [5, 4], [4, 3], [3, 2], [16, 10], [16, 9], [2, 1], [21, 9], [3, 1]];

/**
 * The aspect ratio in whole numbers: exact when two small ones describe it (4:5, 16:9),
 * the common ratio it is within 1% of (a 1080×1349 crop is 4:5), or "≈" the common ratio
 * within 3% (2000×2044 is ≈ 1:1). Wide film formats keep their usual decimal name
 * (2.35:1, 1.85:1). Anything else is a decimal with 1 on the short side (1:2.17, never 0.46:1).
 */
export function aspectLabel(w: number, h: number) {
  if (!w || !h) return "—";
  const r = w / h;
  const portrait = r < 1;
  const wide = portrait ? 1 / r : r;
  const show = (a: number, b: number, approx = false) => (approx ? "≈ " : "") + (portrait ? `${b}:${a}` : `${a}:${b}`);
  const off = (x: number) => Math.abs(x - wide) / wide;
  // Exact, small whole numbers.
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const g = gcd(w, h);
  if (w / g <= 16 && h / g <= 16) return `${w / g}:${h / g}`;
  // A film format.
  const film = CINEMA.find((c) => off(c) <= 0.006);
  if (film && wide > 1.8) return portrait ? `1:${film.toFixed(2)}` : `${film.toFixed(2)}:1`;
  // A common ratio, near enough to say it plainly, or close with "≈".
  const near = COMMON.map(([a, b]) => ({ a, b, d: off(a / b) })).sort((x, y) => x.d - y.d)[0];
  if (near.d <= 0.01) return show(near.a, near.b);
  // The simplest whole numbers within 1%.
  for (let sum = 2; sum <= 24; sum++)
    for (let b = 1; b < sum; b++) {
      const a = sum - b;
      if (a >= b && gcd(a, b) === 1 && off(a / b) <= 0.01) return show(a, b);
    }
  if (near.d <= 0.03) return show(near.a, near.b, true);
  if (film) return portrait ? `1:${film.toFixed(2)}` : `${film.toFixed(2)}:1`;
  return portrait ? `1:${wide.toFixed(2)}` : `${wide.toFixed(2)}:1`;
}
