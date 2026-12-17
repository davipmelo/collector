import type { Item, Kind } from "./api";
import { t } from "./i18n";
import { tagName } from "./tags";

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


export const LABELS: { key: string; label: string; color: string }[] = [
  { key: "red", get label() { return t("Red"); }, color: "#ef4444" },
  { key: "yellow", get label() { return t("Yellow"); }, color: "#facc15" },
  { key: "green", get label() { return t("Green"); }, color: "#22c55e" },
  { key: "blue", get label() { return t("Blue"); }, color: "#3b82f6" },
  { key: "purple", get label() { return t("Purple"); }, color: "#a855f7" },
];

export type Orientation = "portrait" | "landscape" | "square" | "panorama";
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
  | { kind: "bin"; id: string }
  /** The items that came in with one import (see batches.ts). */
  | { kind: "batch"; key: string }
  /** Several folders and tags picked with Ctrl/Shift in the left panel: items in any of them, or in all. */
  | { kind: "multi"; folders: string[]; tags: string[]; mode: "any" | "all" }
  /** Tagging: the items the local AI thinks fit `tag` and don't have it yet (null: pick a tag first). */
  | { kind: "tagging"; tag: string | null };

export interface Filters {
  text: string;
  /** The text is a description the local AI looks for in the pictures (see ai.ts), not words to find. */
  meaning: boolean;
  ratingOp: ">=" | "=" | "<=";
  rating: number | null;
  /** Only items marked as favorite. */
  favorites: boolean;
  labels: string[];
  kinds: Kind[];
  orientations: Orientation[];
  /** Look: a color by its hue, 0–360 (red 0, yellow 60, green 120, blue 240…); null = any color. */
  hue: number | null;
  /** How far from that hue still counts, in degrees either side. */
  hueRange: number;
  /** Minimum share of the image (0-1) that color must cover; 0 = it just has to be there. */
  colorAmount: number;
  /** Look: how light the image is, as a span of 0 (black) to 100 (white). [0, 100] = any. */
  brightness: [number, number];
  /** Look: how colorful the image is, 0 (gray) to 100 (vivid). [0, 100] = any. */
  saturation: [number, number];
  /** Look: how far apart its darks and lights are, 0 (flat) to 100 (strong). [0, 100] = any. */
  contrast: [number, number];
  /** Look: how far apart its colors are, 0 (one color, or none) to 100 (strong). [0, 100] = any. */
  colorContrast: [number, number];
  /** Tag ids the items must have (any or all of them, by tagMode). */
  tags: string[];
  tagMode: "any" | "all";
  /** Tag ids the items must not have. */
  tagsNot: string[];
  /** How many tags the items have: none, exactly one, or fewer than n. */
  tagCount: { op: TagCountOp; n: number } | null;
  minWidth: number | null;
  site: string;
}

/** How the number of tags is compared: <, ≤, =, ≥, >. */
export type TagCountOp = "lt" | "le" | "eq" | "ge" | "gt";

export function tagCountMatches(n: number, c: { op: TagCountOp; n: number }): boolean {
  switch (c.op) {
    case "lt": return n < c.n;
    case "le": return n <= c.n;
    case "ge": return n >= c.n;
    case "gt": return n > c.n;
    default: return n === c.n;
  }
}

export const emptyFilters: Filters = {
  text: "",
  meaning: false,
  ratingOp: ">=",
  rating: null,
  favorites: false,
  labels: [],
  kinds: [],
  orientations: [],
  hue: null,
  hueRange: 20,
  colorAmount: 0,
  brightness: [0, 100],
  saturation: [0, 100],
  contrast: [0, 100],
  colorContrast: [0, 100],
  tags: [],
  tagMode: "all",
  tagsNot: [],
  tagCount: null,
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
  if (f.hue !== null) n++;
  if (isSpan(f.brightness)) n++;
  if (isSpan(f.saturation)) n++;
  if (isSpan(f.contrast)) n++;
  if (isSpan(f.colorContrast)) n++;
  if (f.tags.length || f.tagsNot.length) n++;
  if (f.tagCount) n++;
  if (f.minWidth) n++;
  if (f.site.trim()) n++;
  return n;
}

/** A brightness or saturation span that actually narrows things down (not 0–100). */
export function isSpan(v: [number, number]) {
  return v[0] > 0 || v[1] < 100;
}

export type SortKey = "imported" | "created" | "rating" | "name" | "size" | "random";
export interface Sort {
  key: SortKey;
  desc: boolean;
}

/** What a type is called in the interface. */
export function kindLabel(k: Kind): string {
  switch (k) {
    case "image":
      return t("Images");
    case "gif":
      return t("GIFs");
    case "video":
      return t("Videos");
    case "youtube":
      return "YouTube";
    case "text":
      return t("Texts");
    case "pdf":
      return "PDFs";
    case "link":
      return t("Links");
  }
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

/** How light an image is, 0–100 (its average luminance). Null before the image is analyzed. */
export function brightnessOf(it: Item): number | null {
  const l = it.media?.lum;
  return typeof l === "number" ? Math.round(l * 100) : null;
}

const satCache = new WeakMap<object, number>();
/**
 * How colorful an image is, 0–100: the average chroma of its pixels (or, for items analyzed
 * before 0.3.1, of its palette colors weighted by share). The square root spreads the usual
 * range (most pictures are fairly muted) over the scale: a black-and-white photo is 0, a typical
 * photo 30–50, a vivid poster 80+.
 */
export function saturationOf(it: Item): number | null {
  const ch = it.media?.chroma;
  if (typeof ch === "number") return Math.round(Math.min(1, Math.sqrt(ch / 40)) * 100);
  const pal = it.media?.palette;
  if (!pal?.length) return null;
  const known = satCache.get(pal);
  if (known !== undefined) return known;
  let c = 0,
    total = 0;
  for (const [hex, share] of pal) {
    const [, a, b] = labOf(hex);
    c += Math.hypot(a, b) * share;
    total += share;
  }
  const v = Math.round(Math.min(1, Math.sqrt(c / (total || 1) / 40)) * 100);
  satCache.set(pal, v);
  return v;
}

const conCache = new WeakMap<object, number>();
/**
 * How contrasted an image is, 0–100: the distance in lightness (L*) between its darkest and
 * lightest parts, measured on the whole thumbnail (so a thin lightning bolt counts), leaving out
 * only stray pixels; then squared to spread the scale. Black type on white paper is about 95, a
 * misty photo 10–30, a typical picture around 85.
 * Items analyzed before 0.3.1 (until they are analyzed again) use how spread out the lightness
 * of their palette colors is instead.
 */
export function contrastOf(it: Item): number | null {
  const m = it.media;
  // Squared: most pictures reach from near black to near white (half span 92 or more), so the
  // plain distance would crowd the top of the slider; this spreads it (92 → 85, 81 → 66, 56 → 31).
  if (typeof m?.lo === "number" && typeof m.hi === "number") return Math.round(Math.max(0, Math.min(1, m.hi - m.lo)) ** 2 * 100);
  const pal = m?.palette;
  if (!pal?.length) return null;
  const known = conCache.get(pal);
  if (known !== undefined) return known;
  let total = 0,
    mean = 0;
  for (const [hex, share] of pal) (total += share), (mean += labOf(hex)[0] * share);
  mean /= total || 1;
  let v = 0;
  for (const [hex, share] of pal) v += (labOf(hex)[0] - mean) ** 2 * share;
  const out = Math.round(Math.min(1, Math.sqrt(v / (total || 1)) / 45) * 100);
  conCache.set(pal, out);
  return out;
}

const colConCache = new WeakMap<object, number>();
/**
 * How far apart the colors of an image are, 0–100, whatever their lightness: the average
 * distance in color (a*b*) between two points of the picture, from its palette. One color, or
 * only grays, is 0; yellow with red, or orange with blue, is high. The square root spreads the
 * usual range like saturation's (in the catalog: median 7 → 42, 90% 17 → 65).
 */
export function colorContrastOf(it: Item): number | null {
  const pal = it.media?.palette;
  if (!pal?.length) return null;
  const known = colConCache.get(pal);
  if (known !== undefined) return known;
  const ab = pal.map(([hex]) => labOf(hex));
  const total = pal.reduce((t, [, s]) => t + s, 0) || 1;
  let d = 0;
  for (let i = 0; i < pal.length; i++)
    for (let j = i + 1; j < pal.length; j++)
      d += 2 * (pal[i][1] / total) * (pal[j][1] / total) * Math.hypot(ab[i][1] - ab[j][1], ab[i][2] - ab[j][2]);
  const v = Math.round(Math.min(1, Math.sqrt(d / 40)) * 100);
  colConCache.set(pal, v);
  return v;
}

/** Hue (0–360, as on a color wheel) of a color. */
export function hueOf(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255,
    g = ((n >> 8) & 255) / 255,
    b = (n & 255) / 255;
  const max = Math.max(r, g, b),
    d = max - Math.min(r, g, b);
  if (!d) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
/** Below this chroma a color counts as gray (black, white and grays belong to no hue). */
const GRAY_CHROMA = 12;
export function isGray(hex: string) {
  const [, a, b] = labOf(hex);
  return Math.hypot(a, b) < GRAY_CHROMA;
}
const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

/** How much of the image (0–1) is in a color near `hue`: its palette colors within `range` degrees. */
export function hueShare(it: Item, hue: number, range: number): number {
  const pal = it.media?.palette;
  if (!pal) return 0;
  let s = 0;
  for (const [hex, share] of pal) if (!isGray(hex) && hueGap(hueOf(hex), hue) <= range) s += share;
  return s;
}

/**
 * The Look filter that finds pictures like a color: a palette color clicked in the right panel.
 * A real color sets the hue; a gray (black, white, gray) sets low saturation and its brightness.
 */
export function lookFor(hex: string): Partial<Filters> {
  if (!isGray(hex)) return { hue: Math.round(hueOf(hex)), colorAmount: 0 };
  const l = Math.round(labOf(hex)[0]);
  return { hue: null, saturation: [0, 15], brightness: [Math.max(0, l - 15), Math.min(100, l + 15)] };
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
    case "batch":
      return false; // matched with the imports (see batches.ts and source.ts)
    case "multi": {
      const tests = [...src.folders.map((f) => it.folders.includes(f)), ...src.tags.map((tag) => it.tags.includes(tag))];
      return src.mode === "all" ? tests.every(Boolean) : tests.some(Boolean);
    }
    case "tagging":
      return !!src.tag && !it.tags.includes(src.tag) && !(it.notTags ?? []).includes(src.tag);
  }
}

/** Whether the search box is looking by meaning now. */
export const byMeaning = (f: Filters) => f.meaning && !!f.text.trim();

/** Whether an item passes the filter bar (a search by meaning apart: its results are in ai.ts). */
export function matches(it: Item, f: Filters): boolean {
  const text = f.meaning ? "" : f.text.trim().toLowerCase();
  if (text) {
    const m = it.media;
    const extra = it.kind === "youtube" ? "youtube" : it.kind === "link" ? `${m?.desc ?? ""} ${m?.site ?? ""}` : it.kind === "pdf" ? `${m?.docTitle ?? ""} ${m?.author ?? ""} ${it.docText ?? ""}` : "";
    const hay = `${it.name} ${it.tags.map(tagName).join(" ")} ${it.note ?? ""} ${it.sourceUrl ?? ""} ${it.ext} ${it.text ?? ""} ${extra}`.toLowerCase();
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
  if (f.hue !== null) {
    // How much of the image is in that color; "any amount" still needs a visible patch of it.
    const covered = hueShare(it, f.hue, f.hueRange);
    // "Any amount" still needs the color to be there: a small accent is enough (the palette keeps
    // vivid details down to 0.4% of the image).
    if (covered < (f.colorAmount > 0 ? f.colorAmount : 0.004)) return false;
  }
  if (isSpan(f.brightness)) {
    const v = brightnessOf(it);
    if (v === null || v < f.brightness[0] || v > f.brightness[1]) return false;
  }
  if (isSpan(f.saturation)) {
    const v = saturationOf(it);
    if (v === null || v < f.saturation[0] || v > f.saturation[1]) return false;
  }
  if (isSpan(f.contrast)) {
    const v = contrastOf(it);
    if (v === null || v < f.contrast[0] || v > f.contrast[1]) return false;
  }
  if (isSpan(f.colorContrast)) {
    const v = colorContrastOf(it);
    if (v === null || v < f.colorContrast[0] || v > f.colorContrast[1]) return false;
  }
  if (f.tags.length) {
    if (f.tagMode === "all" ? !f.tags.every((t) => it.tags.includes(t)) : !f.tags.some((t) => it.tags.includes(t)))
      return false;
  }
  if (f.tagsNot.length && f.tagsNot.some((t) => it.tags.includes(t))) return false;
  if (f.tagCount && !tagCountMatches(it.tags.length, f.tagCount)) return false;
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

/**
 * Where items can be pinned to the top: each folder, smart bin and tag has its own pins, and so do
 * All Items and the other lists of the left panel. Null where pinning makes no sense (Trash,
 * duplicates, several places at once, an import).
 */
export function pinPlace(src: Source): string | null {
  switch (src.kind) {
    case "folder":
      return `f:${src.id}`;
    case "bin":
      return `b:${src.id}`;
    case "tag":
      return `t:${src.tag}`;
    case "all":
    case "recent":
    case "favorites":
    case "uncategorized":
    case "untagged":
      return src.kind;
    default:
      return null;
  }
}

/** The items pinned in `place` first (in the order they were pinned), then the rest as sorted. */
export function pinnedFirst(items: Item[], place: string | null): Item[] {
  if (!place) return items;
  const pinned = items.filter((it) => it.pins?.[place] !== undefined);
  if (!pinned.length) return items;
  pinned.sort((a, b) => a.pins[place] - b.pins[place]);
  return [...pinned, ...items.filter((it) => it.pins?.[place] === undefined)];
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
