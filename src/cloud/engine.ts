// The Cloud's work outside the drawing: sends the items' tags to the worker, keeps the results,
// and remembers where each tag sits (on this computer, per catalog).
//
// Nothing here runs while the Cloud is closed, except one quiet warm-up a few seconds after a
// catalog opens (when the app is idle): the layout of the whole catalog is worked out in the
// worker then, if it isn't saved yet, so the first time the Cloud opens it is already there.

import type { Item } from "../api";
import type { GraphInput, GraphResult } from "./graph";

type Pos = Record<string, [number, number]>;
interface Saved {
  pos: Pos;
  /** The spacing the positions were laid out with (another spacing lays them out again). */
  spacing?: number;
  /** Which layout made the positions (see LAYOUT_VERSION). */
  algo?: number;
}

/**
 * The layout the positions come from. Positions made by an older one are dropped, so the Cloud is
 * laid out again once (0.5.0: ForceAtlas2 over affinity, in place of a plain force layout).
 */
const LAYOUT_VERSION = 2;

const KEY = (libId: string) => `collector.cloud.${libId}`;

let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, (r: GraphResult) => void>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e: MessageEvent<{ seq: number; out: GraphResult }>) => {
    const done = waiting.get(e.data.seq);
    waiting.delete(e.data.seq);
    done?.(e.data.out);
  };
  return worker;
}

let savedFor: string | null = null;
let saved: Saved = { pos: {}, algo: LAYOUT_VERSION };

function load(libId: string): Saved {
  if (savedFor === libId) return saved;
  savedFor = libId;
  try {
    const v = JSON.parse(localStorage.getItem(KEY(libId)) ?? "null");
    saved = v && typeof v.pos === "object" && v.algo === LAYOUT_VERSION ? { pos: v.pos, spacing: v.spacing, algo: LAYOUT_VERSION } : { pos: {}, algo: LAYOUT_VERSION };
  } catch {
    saved = { pos: {}, algo: LAYOUT_VERSION };
  }
  return saved;
}

let saveTimer: number | undefined;
function persist(libId: string) {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(KEY(libId), JSON.stringify(saved));
    } catch {
      /* storage full: the Cloud just lays itself out again next time */
    }
  }, 400);
}

/** Positions laid out for places other than the whole catalog (a folder, a filter), this session only. */
const scoped = new Map<string, Pos>();

/** A cheap fingerprint of which items have which tags (to skip work when nothing changed). */
export function tagSignature(items: Item[]): string {
  let h = 2166136261 >>> 0;
  const mix = (s: string) => {
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  };
  for (const it of items) {
    mix(it.id);
    for (const t of it.tags) mix(t);
    h = Math.imul(h ^ 124, 16777619) >>> 0;
  }
  return `${items.length}:${h.toString(36)}`;
}

const results = new Map<string, { sig: string; out: GraphResult }>();

/**
 * The graph for these items. `scope` names the place (the whole catalog is "all"): each place keeps
 * its own positions, starting from the whole catalog's so tags stay roughly where they always are.
 */
export interface GraphOpts {
  topK: number;
  spacing: number;
}
const DEFAULT_OPTS: GraphOpts = { topK: 4, spacing: 1 };

export function requestGraph(libId: string, scope: string, items: Item[], fresh = false, opts: GraphOpts = DEFAULT_OPTS): Promise<GraphResult> {
  const s = load(libId);
  const sig = `${tagSignature(items)}/${opts.topK}/${opts.spacing}`;
  const global = scope === "all";
  // Positions laid out with another spacing are laid out again.
  const respace = Object.keys(s.pos).length > 0 && (s.spacing ?? 1) !== opts.spacing;
  if (respace && global) fresh = true;
  const known = results.get(scope);
  if (!fresh && known && known.sig === sig) return Promise.resolve(known.out);

  const tagIdx = new Map<string, number>();
  const tags: string[] = [];
  const offsets = new Int32Array(items.length + 1);
  let total = 0;
  for (const it of items) total += it.tags.length;
  const data = new Int32Array(total);
  let p = 0;
  items.forEach((it, i) => {
    offsets[i] = p;
    for (const t of it.tags) {
      let k = tagIdx.get(t);
      if (k === undefined) {
        k = tags.length;
        tagIdx.set(t, k);
        tags.push(t);
      }
      data[p++] = k;
    }
  });
  offsets[items.length] = p;

  const prev: Pos = global ? { ...s.pos } : { ...s.pos, ...(scoped.get(scope) ?? {}) };
  const input: GraphInput = {
    tags,
    offsets,
    data,
    prev,
    fresh,
    relax: !global && !scoped.has(scope),
    topK: opts.topK,
    spacing: opts.spacing,
  };

  const id = ++seq;
  return new Promise((resolve) => {
    waiting.set(id, (out) => {
      // Remember where everything went.
      const pos: Pos = {};
      for (let i = 0; i < out.ids.length; i++) pos[out.ids[i]] = [Math.round(out.pos[2 * i] * 10) / 10, Math.round(out.pos[2 * i + 1] * 10) / 10];
      if (global) {
        s.pos = fresh ? { ...pos } : { ...s.pos, ...pos };
        s.spacing = opts.spacing;
        persist(libId);
      } else scoped.set(scope, pos);
      results.set(scope, { sig, out });
      resolve(out);
    });
    getWorker().postMessage({ seq: id, input }, [offsets.buffer, data.buffer]);
  });
}

/** Forget results kept for this session (another catalog was opened). */
export function resetCloud() {
  results.clear();
  scoped.clear();
}

let warmTimer: number | undefined;
/**
 * A few seconds after a catalog opens, when the app is idle: load the Cloud's code and, if the
 * whole catalog has never been laid out on this computer, do it now, in the worker.
 */
export function prewarmCloud(libId: string, items: () => Item[]) {
  clearTimeout(warmTimer);
  warmTimer = window.setTimeout(() => {
    const run = () => {
      import("../components/Cloud").catch(() => {});
      const s = load(libId);
      if (Object.keys(s.pos).length) return;
      const live = items().filter((i) => i.deletedAt === null);
      if (live.some((i) => i.tags.length)) requestGraph(libId, "all", live).catch(() => {});
    };
    if ("requestIdleCallback" in window) (window as unknown as { requestIdleCallback: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback(run, { timeout: 8000 });
    else run();
  }, 5000);
}

/**
 * Where the whole catalog's Cloud sits (its saved positions), or null before it was ever laid
 * out. Every other Cloud is shown at no closer a zoom than this one, so points and lines keep
 * the same size from one Cloud to another.
 */
export function globalBounds(libId: string): [number, number, number, number] | null {
  const s = load(libId);
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const k in s.pos) {
    const [x, y] = s.pos[k];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return x0 === Infinity ? null : [x0 - 30, y0 - 30, x1 + 30, y1 + 30];
}
