// The Cloud (N, 0.5.0): the tags of the open place as points, joined when items have both.
//
// Useful first: a click on a tag puts it in the Tags filter (the filter bar shows it too), and
// the items with all the picked tags appear next to them; "Open in the gallery" goes on from
// there. The tags that still go with the picked ones stay lit, with how many items each would
// leave; a tag that would leave the same items (all of them have it) goes dark. Opened from an item, it shows that item's tags and the items most like it by tags.
// Tidy Up lists tags that are almost always together, tags on one item, and untagged items.
//
// Light: the graph is built and laid out in a worker (cloud/engine.ts) and kept; drawing is one
// canvas, redrawn only when something changes (no animation loop while nothing moves), and
// items are drawn only when asked for, at most MAX_ITEMS at a time.

import { useEffect, useMemo, useRef, useState } from "react";
import { thumbUrl, type Item } from "../api";
import { useStore } from "../store";
import { relatedTags, tagById, tagHex, tagName } from "../tags";
import { thumbSrc, warm } from "../thumbCache";
import { FOLDER_COLORS } from "../folderColor";
import { requestGraph, resetCloud, globalBounds } from "../cloud/engine";
import type { GraphResult } from "../cloud/graph";
import { leaveCloud, useCloud } from "../cloud/state";
import { itemMenu, tagMenu } from "./menus";
import { mergeTags } from "../tagActions";
import { t, tn } from "../i18n";
import { Broom, FitView, Rescan, X, Graph, Sliders, Info, ChevronLeft } from "../icons";
import { ask } from "@tauri-apps/plugin-dialog";
import { lightColor, lineColor, lookChanged, pointColor, themeColors, themeId, useCloudLook, type CloudLook } from "../cloud/look";
import { CAMERA_SPRING, approach, stepSprings } from "../cloud/motion";

/** Items shown in the bar at the bottom at most; the rest are a click away in the gallery. */
const DOCK_MAX = 150;
/** Items like the focused one, by shared tags. */
const MAX_NEAR = 24;
/** Room the bar of items takes at the bottom (with its margin), so the camera keeps tags above it. */
const DOCK_H = 168;
/** The radius every point has when "Big vs. small" is at 0 (before the size setting). */
const SAME_R = 10;

interface Cam {
  x: number;
  y: number;
  k: number;
}

interface Colors {
  /** A light theme (Light, Typewriter): softer lights. */
  light: boolean;
  /** The theme's raised surface (the items' panel). */
  panel: string;
  text: string;
  text2: string;
  text3: string;
  accent: string;
  bg: string;
  line: string;
  font: string;
}

type Hover = { kind: "node"; i: number } | null;

function readColors(el: HTMLElement): Colors {
  const cs = getComputedStyle(el);
  const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
  const gallery = useStore.getState().prefs.galleryBg;
  return {
    light: document.documentElement.dataset.tone === "light",
    panel: v("--bg-2", "#18181b"),
    text: v("--text", "#ececef"),
    text2: v("--text-2", "#a5a5ae"),
    text3: v("--text-3", "#6d6d77"),
    accent: v("--accent", "#ffbb00"),
    bg: gallery ?? v("--bg-1", "#121214"),
    line: v("--text-3", "#6d6d77"),
    font: v("--font", "system-ui, sans-serif"),
  };
}

function groupHex(id: string): string | null {
  const g = tagById(id)?.group;
  if (!g) return null;
  const c = useStore.getState().tagGroups.find((x) => x.id === g)?.color;
  if (!c) return null;
  return FOLDER_COLORS.find((x) => x.key === c)?.hex ?? (/^#[0-9a-f]{6}$/i.test(c) ? c : null);
}


/** A CSS color (#rgb, #rrggbb or rgb()) as [r, g, b]; null if it can't be read. */
function rgbOf(c: string): [number, number, number] | null {
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (h) {
    const x = h[1].length === 3 ? h[1].replace(/./g, (d) => d + d) : h[1];
    return [parseInt(x.slice(0, 2), 16), parseInt(x.slice(2, 4), 16), parseInt(x.slice(4, 6), 16)];
  }
  const m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/i.exec(c);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function withAlpha(c: string, a: number): string {
  const v = rgbOf(c);
  return v ? `rgba(${v[0]},${v[1]},${v[2]},${a})` : c;
}

export default function Cloud({ base, visible, scope, hidden }: { base: Item[]; visible: Item[]; scope: string; hidden: boolean }) {
  const lib = useStore((s) => s.lib);
  const filters = useStore((s) => s.filters);
  const theme = useStore((s) => s.prefs.theme);
  const galleryBg = useStore((s) => s.prefs.galleryBg);
  const tagGroups = useStore((s) => s.tagGroups);
  const tags = useStore((s) => s.tags);
  const focusItem = useCloud((s) => s.focusItem);
  const tidy = useCloud((s) => s.tidy);
  const lookOpen = useCloud((s) => s.look);
  const [infoOpen, setInfoOpen] = useState(false);
  // The tools at the corner: folded into one button or open (remembered on this computer).
  const [toolsOpen, setToolsOpenState] = useState(() => localStorage.getItem("collector.cloudTools") === "open");
  const setToolsOpen = (v: boolean) => {
    setToolsOpenState(v);
    localStorage.setItem("collector.cloudTools", v ? "open" : "closed");
  };
  // One panel at a time: settings or Tidy Up close the hints.
  useEffect(() => {
    if (lookOpen || tidy) setInfoOpen(false);
  }, [lookOpen, tidy]);

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [graph, setGraph] = useState<GraphResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [hover, setHover] = useState<Hover>(null);
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);

  // Everything the drawing reads lives in refs: drawing never waits for React.
  const g = useRef<GraphResult | null>(null);
  /** Where each tag lives (the layout). */
  const pos = useRef<Float32Array>(new Float32Array(0));
  /** Where each tag is drawn now, its speed, and where it is heading (the layout, or a ring around the picked tags). */
  const cur = useRef<Float32Array>(new Float32Array(0));
  const vel = useRef<Float32Array>(new Float32Array(0));
  const tgt = useRef<Float32Array>(new Float32Array(0));
  /** Each point's opacity now and where it is fading to; its drawn size now. */
  const aCur = useRef<Float32Array>(new Float32Array(0));
  const aTgt = useRef<Float32Array>(new Float32Array(0));
  const rCur = useRef<Float32Array>(new Float32Array(0));
  const rTgt = useRef<Float32Array>(new Float32Array(0));
  const cam = useRef<Cam>({ x: 0, y: 0, k: 1 });
  /** Where the camera is heading (null: it stays), and its speed (x, y, log of zoom). */
  const camTo = useRef<Cam | null>(null);
  const camVel = useRef({ x: 0, y: 0, k: 0 });
  const lastT = useRef(0);
  const sprites = useRef(new Map<string, HTMLCanvasElement>());
  const size = useRef({ w: 0, h: 0, dpr: 1 });
  const colors = useRef<Colors | null>(null);
  const hoverRef = useRef<Hover>(null);
  /** The bar of items is open: the camera keeps the tags above it. */
  const docked = useRef(false);
  const lit = useRef<Map<string, number> | null>(null);
  const nodeOf = useRef(new Map<string, number>());
  const nodeColor = useRef<string[]>([]);
  /** Each point's drawn size (the look's size settings applied to how many items the tag has). */
  const radii = useRef<Float32Array>(new Float32Array(0));
  const fitted = useRef(false);
  const pendingFly = useRef<[number, number, number, number] | null>(null);
  const frame = useRef(0);
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;

  // ----- the graph (worker) ------------------------------------------------------------------

  const libId = lib?.id ?? "";
  useEffect(() => resetCloud, [libId]);
  const look = useCloudLook((s) => s.look);
  const lookRef = useRef(look);
  lookRef.current = look;
  const opts = useMemo(() => ({ topK: 4, spacing: look.spacing }), [look.spacing]);
  useEffect(() => {
    if (!libId) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      setBusy(true);
      requestGraph(libId, scope, base, false, opts).then((out) => {
        if (!alive) return;
        setBusy(false);
        setGraph(out);
      });
    }, g.current ? 250 : 0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [libId, scope, base, opts]);

  const rearrange = () => {
    setBusy(true);
    requestGraph(libId, scope, base, true, opts).then((out) => {
      setBusy(false);
      setGraph(out);
      fitted.current = false;
    });
  };

  // A new graph: the points glide from where they were drawn to their new places; new ones
  // grow and fade in from the middle.
  useEffect(() => {
    if (!graph) return;
    const old = g.current;
    const N = graph.ids.length;
    const map = new Map<string, number>();
    graph.ids.forEach((id, i) => map.set(id, i));
    const c = new Float32Array(N * 2),
      a = new Float32Array(N),
      r = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const j = old ? nodeOf.current.get(graph.ids[i]) : undefined;
      if (j !== undefined) {
        c[2 * i] = cur.current[2 * j];
        c[2 * i + 1] = cur.current[2 * j + 1];
        a[i] = aCur.current[j];
        r[i] = rCur.current[j];
      } else {
        c[2 * i] = graph.pos[2 * i] * 0.55;
        c[2 * i + 1] = graph.pos[2 * i + 1] * 0.55;
      }
    }
    g.current = graph;
    nodeOf.current = map;
    pos.current = Float32Array.from(graph.pos);
    cur.current = c;
    vel.current = new Float32Array(N * 2);
    tgt.current = Float32Array.from(graph.pos);
    aCur.current = a;
    aTgt.current = new Float32Array(N).fill(1);
    rCur.current = r;
    sizePoints(graph);
    if (!fitted.current) fitted.current = fit(false);
    retarget();
    invalidate();
  }, [graph]); // eslint-disable-line react-hooks/exhaustive-deps

  // The most items any tag has in the whole catalog: every Cloud sizes its points against it,
  // so a tag with 50 items is as big in a folder's Cloud as in the whole catalog's.
  const allItems = useStore((s) => s.items);
  const catalogMax = useMemo(() => {
    const m = new Map<string, number>();
    let max = 1;
    for (const it of allItems)
      for (const x of it.tags) {
        const n = (m.get(x) ?? 0) + 1;
        m.set(x, n);
        if (n > max) max = n;
      }
    return max;
  }, [allItems]);
  const catalogMaxRef = useRef(catalogMax);
  catalogMaxRef.current = catalogMax;

  // Sizes of the points, from the look's settings.
  function sizePoints(gr: GraphResult) {
    const lk = lookRef.current;
    let max = catalogMaxRef.current;
    for (const c of gr.counts) max = Math.max(max, c);
    // At 0 every point is the same size; at 100 the area grows with the tag's items. In between,
    // the small ones grow and the big ones shrink toward that one size.
    const mix = lk.sizeContrast / 100;
    const scale = 0.4 * lk.nodeSize;
    radii.current = Float32Array.from(gr.counts, (c) => (SAME_R + (3 + 23 * Math.sqrt(c / max) - SAME_R) * mix) * scale);
    rTgt.current = Float32Array.from(radii.current);
  }
  useEffect(() => {
    if (!graph) return;
    sizePoints(graph);
    retarget();
    invalidate();
  }, [graph, look.nodeSize, look.sizeContrast, catalogMax]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => invalidate(), [look]); // eslint-disable-line react-hooks/exhaustive-deps

  // The theme's colors, read again when the theme or the gallery background changes.
  const [themeTick, setThemeTick] = useState(0);
  useEffect(() => {
    const read = () => {
      if (wrapRef.current) colors.current = readColors(wrapRef.current);
      setThemeTick((n) => n + 1);
      invalidate();
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-tone"] });
    return () => mo.disconnect();
  }, [theme, galleryBg]); // eslint-disable-line react-hooks/exhaustive-deps

  // Each point's color: one color (the theme's, or the one picked for it), or the tags' own colors.
  useEffect(() => {
    const gr = graph;
    if (!gr) return;
    const one = pointColor(look);
    nodeColor.current = gr.ids.map((id) => (look.palette === "tags" ? (tagHex(id) ?? groupHex(id) ?? one) : one));
    invalidate();
  }, [graph, tags, tagGroups, look.palette, look.pointColors, themeTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // ----- what is picked ------------------------------------------------------------------------

  const picked = filters.tags;
  const excluded = filters.tagsNot;
  const byId = useMemo(() => new Map(base.map((i) => [i.id, i])), [base]);

  // Items like the focused one: the most tags in common (relative to how many tags both have).
  const near = useMemo(() => {
    if (!focusItem) return [];
    const it = useStore.getState().items.find((i) => i.id === focusItem);
    if (!it || !it.tags.length) return [];
    const mine = new Set(it.tags);
    const scored: { it: Item; s: number }[] = [];
    for (const o of base) {
      if (o.id === it.id || !o.tags.length) continue;
      let shared = 0;
      for (const x of o.tags) if (mine.has(x)) shared++;
      if (!shared) continue;
      scored.push({ it: o, s: shared / (mine.size + o.tags.length - shared) + shared * 0.01 });
    }
    scored.sort((a, b) => b.s - a.s);
    return scored.slice(0, MAX_NEAR).map((x) => x.it);
  }, [focusItem, base]);
  const focus = focusItem ? (byId.get(focusItem) ?? useStore.getState().items.find((i) => i.id === focusItem) ?? null) : null;

  // Tags still lit: those the shown items have (with how many of them). With all the picked
  // tags in common, they gather in rings around them; letting go sends them back.
  const showDock = picked.length > 0 || excluded.length > 0 || !!focus;
  docked.current = showDock;
  useEffect(() => {
    if (focus) {
      lit.current = new Map(focus.tags.map((x) => [x, 1]));
    } else if (picked.length || excluded.length) {
      const m = new Map<string, number>();
      for (const it of visible) for (const x of it.tags) m.set(x, (m.get(x) ?? 0) + 1);
      // A tag every shown item has leads nowhere: picking it would show the same items. It goes
      // dark with the rest, so only tags that narrow the pick stay lit (with one item, none do).
      const pk = new Set(picked);
      for (const [x, n] of m) if (n === visible.length && !pk.has(x)) m.delete(x);
      lit.current = m;
    } else lit.current = null;
    const box = retarget();
    // What matters stays in the middle: the picked tags with their ring when the pick changes,
    // the whole Cloud when nothing is picked any more.
    const key = focus ? `item:${focus.id}` : picked.join(",");
    if (key !== pickKey.current) {
      const had = pickKey.current !== "";
      pickKey.current = key;
      // Picking zooms in on the gathered tags; letting go zooms back out to the whole Cloud.
      if (box) flyTo(...box);
      else if (had) fit();
    } else if (box && !inView(box[0], box[1], box[2], box[3])) flyTo(...box);
    invalidate();
  }, [visible, picked, excluded, focus, graph]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickKey = useRef("");

  /**
   * Where every point heads and how visible it is, for what is picked now. Returns the region
   * the gathered tags take and the zoom to see them at, or null.
   */
  function retarget(): [number, number, number, number, number] | null {
    const gr = g.current;
    if (!gr) return null;
    const N = gr.ids.length;
    const P = pos.current;
    const T = Float32Array.from(P);
    const A = new Float32Array(N);
    const R = radii.current;
    const L = lit.current;
    const pk = new Set(picked);
    const ex = new Set(excluded);
    for (let i = 0; i < N; i++) {
      const id = gr.ids[i];
      A[i] = ex.has(id) ? 0.22 : L && !L.has(id) && !pk.has(id) ? 0.18 : 1;
    }
    aTgt.current = A;
    let box: [number, number, number, number, number] | null = null;
    const anchor = (focus ? focus.tags : picked).map((x) => nodeOf.current.get(x)).filter((i): i is number => i !== undefined);
    if (anchor.length && L) {
      let cx = 0,
        cy = 0;
      for (const i of anchor) (cx += P[2 * i], cy += P[2 * i + 1]);
      cx /= anchor.length;
      cy /= anchor.length;
      const anchorSet = new Set(anchor);
      // The tags they have in common, for the rings: the biggest closest.
      const ring: number[] = [];
      if (!focus) for (let i = 0; i < N; i++) if (!anchorSet.has(i) && L.has(gr.ids[i])) ring.push(i);
      ring.sort((a, b) => gr.counts[b] - gr.counts[a]);
      // The zoom they will be seen at: as close as the biggest of them allows (no point grows past
      // about 18 px from its middle to its edge), never farther than the whole catalog's Cloud.
      let maxR = 1;
      for (const i of anchor) maxR = Math.max(maxR, R[i]);
      for (const i of ring) maxR = Math.max(maxR, R[i]);
      const zk = Math.min(3.5, Math.max(globalK(), 18 / maxR));
      // Room for the names: between rings, and along each ring.
      // Names are drawn at a fixed size on screen, so the room for them is measured on screen too.
      const fs = lookRef.current.labelSize;
      const gap = (26 + fs * 1.8) / zk;
      const along = (r: number) => Math.max(2 * r + 22 / zk, (fs * 7) / zk);
      // Several picked tags come together in the middle.
      let inner = 0;
      if (anchor.length === 1) inner = Math.max(R[anchor[0]], 20 / zk);
      else {
        let pr = 0,
          around = 0;
        for (const i of anchor) (pr = Math.max(pr, R[i]), (around += along(R[i])));
        const rr = Math.max(pr + gap / 2, around / (2 * Math.PI));
        anchor.forEach((i, j) => {
          const a = (j / anchor.length) * Math.PI * 2 - Math.PI / 2;
          T[2 * i] = cx + Math.cos(a) * rr;
          T[2 * i + 1] = cy + Math.sin(a) * rr;
        });
        inner = rr + pr;
      }
      let rad = inner + gap;
      let k = 0;
      while (k < ring.length) {
        const rmax = R[ring[k]];
        rad += rmax;
        const cap = Math.max(6, Math.floor((2 * Math.PI * rad) / along(rmax)));
        const these = ring.slice(k, k + cap);
        k += these.length;
        // Around the ring in the order they already were, so they don't cross over each other.
        these.sort((a, b) => Math.atan2(P[2 * a + 1] - cy, P[2 * a] - cx) - Math.atan2(P[2 * b + 1] - cy, P[2 * b] - cx));
        // With several picked tags, the first ring starts between them, not in line with them.
        const a0 = anchor.length > 1 && k === these.length ? -Math.PI / 2 + Math.PI / anchor.length : Math.atan2(P[2 * these[0] + 1] - cy, P[2 * these[0]] - cx);
        these.forEach((i, j) => {
          const a = a0 + (j / these.length) * Math.PI * 2;
          T[2 * i] = cx + Math.cos(a) * rad;
          T[2 * i + 1] = cy + Math.sin(a) * rad;
        });
        rad += rmax + gap;
      }
      let out = ring.length ? rad - gap + 12 / zk : inner + gap;
      // The group fills the room above the bar of items, small or large: a small one spreads out
      // (the points keep their size, the picked ones stay together), a large one is seen from farther away.
      const pad = 34 / zk;
      const { w, h } = size.current;
      // How far the group reaches across and up and down: it may stretch wider than tall, to use a
      // wide window, but not into a flat band.
      let ox = out,
        oy = out;
      if (ring.length && w >= 50 && h >= 50) {
        const sy = Math.max(1, ((h - DOCK_H - 120) / 2 / zk - pad) / out);
        const sx = Math.max(1, Math.min(((w - 80) / 2 / zk - pad) / out, sy * 1.5));
        if (sx > 1 || sy > 1) for (const i of ring) (T[2 * i] = cx + (T[2 * i] - cx) * sx), (T[2 * i + 1] = cy + (T[2 * i + 1] - cy) * sy);
        ox = out * sx;
        oy = out * sy;
      }
      // The rest makes room: out of the rings, keeping their direction.
      if (ring.length)
        for (let i = 0; i < N; i++) {
          if (anchorSet.has(i) || L.has(gr.ids[i])) continue;
          const dx = P[2 * i] - cx,
            dy = P[2 * i + 1] - cy;
          const d = Math.hypot(dx, dy) || 1;
          // The edge of the group in this direction.
          const edge = (ox * oy) / Math.hypot(oy * (dx / d), ox * (dy / d)) + 40 / zk;
          if (d < edge) {
            const nd = edge + d * 0.35;
            T[2 * i] = cx + (dx / d) * nd;
            T[2 * i + 1] = cy + (dy / d) * nd;
          }
        }
      box = [cx - ox - pad, cy - oy - pad, cx + ox + pad, cy + oy + pad, zk];
    }
    tgt.current = T;
    invalidate();
    return box;
  }

  // The items in the bar: those with all the picked tags, or the focused item and the ones like it.
  const dockItems = useMemo(() => (focus ? [focus, ...near] : picked.length || excluded.length ? visible : []), [focus, near, picked, excluded, visible]);
  useEffect(() => {
    if (!lib || !dockItems.length) return;
    const urls: string[] = [];
    for (const it of dockItems.slice(0, 40)) {
      const u = thumbUrl(lib, it, it.media?.phash ?? 0);
      if (u) urls.push(u);
    }
    warm(urls);
  }, [dockItems, lib]);

  // Panels and the bar come and go with a short slide and fade (kept on screen while they leave).
  const dockShown = usePresence(showDock);
  const infoShown = usePresence(infoOpen);
  const tidyShown = usePresence(tidy);
  const lookShown = usePresence(lookOpen);
  const dockProps = useRef<React.ComponentProps<typeof ItemsDock> | null>(null);
  if (showDock) dockProps.current = { focus, nearCount: near.length, picked, excluded, items: dockItems, total: focus ? near.length + 1 : visible.length };

  // ----- camera ---------------------------------------------------------------------------------

  function viewFor(x0: number, y0: number, x1: number, y1: number, maxK = 2.2): Cam {
    const { w, h } = size.current;
    const dock = docked.current ? DOCK_H : 0;
    const k = Math.min(maxK, Math.max(0.05, Math.min((w - 80) / Math.max(1, x1 - x0), (h - dock - 120) / Math.max(1, y1 - y0))));
    // Centered in the room above the bar of items.
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 + dock / 2 / k, k };
  }

  /** The zoom the whole catalog's Cloud fits at: no Cloud is shown closer, so sizes stay alike. */
  function globalK(): number {
    const gb = libId ? globalBounds(libId) : null;
    return gb ? viewFor(...gb, 1.6).k : 1.6;
  }

  /** Is this region on screen, above the bar of items? */
  function inView(x0: number, y0: number, x1: number, y1: number): boolean {
    const { x, y, k } = cam.current;
    const { w, h } = size.current;
    const sx0 = (x0 - x) * k + w / 2,
      sx1 = (x1 - x) * k + w / 2,
      sy0 = (y0 - y) * k + h / 2,
      sy1 = (y1 - y) * k + h / 2;
    return sx0 >= 10 && sx1 <= w - 10 && sy0 >= 60 && sy1 <= h - (docked.current ? DOCK_H : 10);
  }

  function bounds(): [number, number, number, number] | null {
    const gr = g.current;
    if (!gr || !gr.ids.length) return null;
    const P = pos.current;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (let i = 0; i < gr.ids.length; i++) {
      const r = (radii.current[i] || 4) + 12;
      x0 = Math.min(x0, P[2 * i] - r);
      y0 = Math.min(y0, P[2 * i + 1] - r);
      x1 = Math.max(x1, P[2 * i] + r);
      y1 = Math.max(y1, P[2 * i + 1] + r);
    }
    return [x0, y0, x1, y1];
  }

  /** Fit everything in the window; false while the window has no size yet. */
  function fit(animate = true): boolean {
    const b = bounds();
    if (!b || size.current.w < 50 || size.current.h < 50) return false;
    const to = viewFor(...b, Math.min(1.6, globalK()));
    if (animate) camTo.current = to;
    else {
      cam.current = to;
      camTo.current = null;
      camVel.current = { x: 0, y: 0, k: 0 };
    }
    invalidate();
    return true;
  }

  /** Bring a region into view: zooming out if needed, and in up to maxK (by default, never in). */
  function flyTo(x0: number, y0: number, x1: number, y1: number, maxK?: number) {
    // Before the window has a size, do it as soon as it has one.
    if (size.current.w < 50 || size.current.h < 50) {
      pendingFly.current = [x0, y0, x1, y1];
      return;
    }
    pendingFly.current = null;
    camTo.current = viewFor(x0, y0, x1, y1, maxK ?? cam.current.k);
    invalidate();
  }

  /** Stop the camera where it is (the user moves it). */
  function holdCamera() {
    camTo.current = null;
    camVel.current = { x: 0, y: 0, k: 0 };
  }

  /** A soft light fading out from the middle, in one color (drawn once, reused). */
  function sprite(col: string): HTMLCanvasElement {
    let sp = sprites.current.get(col);
    if (sp) return sp;
    sp = document.createElement("canvas");
    sp.width = sp.height = 128;
    const c = sp.getContext("2d")!;
    const gr = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, withAlpha(col, 1));
    gr.addColorStop(0.22, withAlpha(col, 0.55));
    gr.addColorStop(0.5, withAlpha(col, 0.16));
    gr.addColorStop(1, withAlpha(col, 0));
    c.fillStyle = gr;
    c.fillRect(0, 0, 128, 128);
    if (sprites.current.size > 64) sprites.current.clear();
    sprites.current.set(col, sp);
    return sp;
  }

  // ----- drawing --------------------------------------------------------------------------------

  // Drawing always uses this render's values (picked tags, items…), whoever asked for it.
  const drawRef = useRef<() => void>(() => {});
  drawRef.current = draw;
  function invalidate() {
    if (frame.current || hiddenRef.current) return;
    frame.current = requestAnimationFrame(() => drawRef.current());
  }

  function draw() {
    frame.current = 0;
    const cv = canvasRef.current;
    const gr = g.current;
    const C = colors.current;
    if (!cv || !C) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const { w, h, dpr } = size.current;
    const now = performance.now();
    const gapMs = now - lastT.current;
    const dt = gapMs > 100 ? 1 / 60 : Math.max(0.001, gapMs / 1000);
    lastT.current = now;
    let again = false;
    const hv = hoverRef.current;
    const hovered = hv?.kind === "node" ? hv.i : -1;

    // Everything heads for where it should be: places (springs), fades and sizes.
    if (gr && cur.current.length === tgt.current.length) {
      if (stepSprings(cur.current, vel.current, tgt.current, dt)) again = true;
      if (approach(aCur.current, aTgt.current, dt, 320)) again = true;
      const RT = rTgt.current;
      const pickedNow = new Set(picked);
      for (let i = 0; i < RT.length; i++) RT[i] = radii.current[i] * (i === hovered ? 1.22 : pickedNow.has(gr.ids[i]) ? 1.1 : 1);
      if (approach(rCur.current, RT, dt, 200)) again = true;
    }
    const to = camTo.current;
    if (to) {
      const c0 = cam.current,
        v = camVel.current;
      const X = Float32Array.of(c0.x, c0.y, Math.log(c0.k));
      const V = Float32Array.of(v.x, v.y, v.k);
      const moving = stepSprings(X, V, Float32Array.of(to.x, to.y, Math.log(to.k)), dt, CAMERA_SPRING, 0.01);
      cam.current = { x: X[0], y: X[1], k: Math.exp(X[2]) };
      camVel.current = { x: V[0], y: V[1], k: V[2] };
      if (moving) again = true;
      else camTo.current = null;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    const Lk = lookRef.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // A soft light behind the Cloud, if asked for (good for pictures of it).
    if (Lk.background === "glow" && Lk.bgLight > 0) {
      // One color (the one picked, or the points'), fading out from the middle.
      const col = lightColor(Lk);
      const a = (Lk.bgLight / 100) * (C.light ? 0.2 : 0.3);
      const rad = Math.hypot(w, h) / 2;
      const grad = ctx.createRadialGradient(w / 2, h / 2, rad * 0.05, w / 2, h / 2, rad);
      grad.addColorStop(0, withAlpha(col, a));
      grad.addColorStop(0.6, withAlpha(col, a * 0.3));
      grad.addColorStop(1, withAlpha(col, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
    if (!gr || !gr.ids.length) {
      if (again) invalidate();
      return;
    }
    const { x: cx, y: cy, k } = cam.current;
    const sx = (x: number) => (x - cx) * k + w / 2;
    const sy = (y: number) => (y - cy) * k + h / 2;
    const N = gr.ids.length;
    const P = cur.current;
    const R = rCur.current;
    const AL = aCur.current;
    const L = lit.current;
    const pickedSet = new Set(picked);
    const colorOf = (i: number) => nodeColor.current[i] || C.text3;

    ctx.lineCap = "round";
    const visibleNode = (i: number) => {
      const x = sx(P[2 * i]),
        y = sy(P[2 * i + 1]),
        r = R[i] * k * 3;
      return x + r > -40 && x - r < w + 40 && y + r > -40 && y - r < h + 40;
    };

    // Lines: quiet, in the theme's line color, batched by how visible they are.
    const lw = Math.max(0.5, Math.min(1.8, k * 1.1)) * Lk.lineWidth;
    const op = Lk.lineOpacity / 100;
    const lcol = lineColor(Lk);
    if (Lk.showLines) {
      const links = gr.links;
      const count = Math.max(1, Math.ceil((links.length * Lk.linkShare) / 100));
      const paths = new Map<number, Path2D>();
      const add = (a: number, b: number, strong: boolean) => {
        const al = Math.min(AL[a], AL[b]);
        const q = Math.round(al * 8);
        if (!q) return;
        const key = q * 2 + (strong ? 1 : 0);
        let path = paths.get(key);
        if (!path) paths.set(key, (path = new Path2D()));
        path.moveTo(sx(P[2 * a]), sy(P[2 * a + 1]));
        path.lineTo(sx(P[2 * b]), sy(P[2 * b + 1]));
      };
      for (let j = 0; j < count; j++) {
        const e = links[j];
        if (!visibleNode(e.a) && !visibleNode(e.b)) continue;
        add(e.a, e.b, e.w >= 0.35);
      }
      // With tags picked, every line from them to the tags in their rings shows.
      if (pickedSet.size && L)
        for (let j = count; j < links.length; j++) {
          const e = links[j];
          const pa = pickedSet.has(gr.ids[e.a]),
            pb = pickedSet.has(gr.ids[e.b]);
          if ((pa && L.has(gr.ids[e.b])) || (pb && L.has(gr.ids[e.a]))) add(e.a, e.b, false);
        }
      ctx.strokeStyle = lcol;
      for (const [key, path] of paths) {
        const strong = key % 2 === 1;
        const q = key >> 1;
        ctx.globalAlpha = Math.min(1, op * (q / 8) * (strong ? 1 : 0.7));
        ctx.lineWidth = strong ? lw * 1.4 : lw;
        ctx.stroke(path);
      }
    }
    // The lines of the tag under the pointer, in its color.
    if (hovered >= 0) {
      ctx.beginPath();
      let n = 0;
      for (const e of gr.links) {
        if (e.a !== hovered && e.b !== hovered) continue;
        if (Math.min(AL[e.a], AL[e.b]) < 0.5) continue;
        ctx.moveTo(sx(P[2 * e.a]), sy(P[2 * e.a + 1]));
        ctx.lineTo(sx(P[2 * e.b]), sy(P[2 * e.b + 1]));
        if (++n >= 40) break;
      }
      ctx.strokeStyle = colorOf(hovered);
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = lw * 1.4;
      ctx.stroke();
    }

    // Points: a light fading out around them, then the point; picked ones in the theme's accent.
    const glow = Lk.glow / 100;
    const reach = 1.2 + (Lk.glowReach / 100) * 4;
    for (let i = 0; i < N; i++) {
      if (!visibleNode(i)) continue;
      const alpha = AL[i];
      if (alpha < 0.01) continue;
      const x = sx(P[2 * i]),
        y = sy(P[2 * i + 1]);
      const r = Math.max(1.6, R[i] * k);
      const id = gr.ids[i];
      const on = pickedSet.has(id);
      const col = on ? C.accent : colorOf(i);
      if (glow > 0 && alpha > 0.3 && r > 1.8) {
        const d = r * 2 * reach;
        ctx.globalAlpha = alpha * glow * (C.light ? 0.4 : 0.75);
        ctx.drawImage(sprite(col), x - d / 2, y - d / 2, d, d);
      }
      ctx.globalAlpha = alpha;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      if (on || i === hovered || tagById(id)?.fav) {
        ctx.globalAlpha = on ? 1 : i === hovered ? 0.9 : 0.4 * alpha;
        ctx.strokeStyle = on ? C.accent : i === hovered ? C.text : col;
        ctx.lineWidth = on ? 2 : 1.3;
        ctx.beginPath();
        ctx.arc(x, y, r + (on ? 4 : 3), 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Names: the biggest tags first, none on top of another. Picked and hovered ones always.
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const amount = Lk.labelAmount / 100;
    const minR = 7 * (1 - amount);
    const maxLabels = Math.round(30 + amount * 570);
    const order: number[] = [];
    for (let i = 0; i < N; i++) if (visibleNode(i) && AL[i] > 0.3) order.push(i);
    const prio = (i: number) =>
      (i === hovered ? 4e9 : 0) + (pickedSet.has(gr.ids[i]) ? 3e9 : 0) + (L && L.has(gr.ids[i]) ? 1e9 : 0) + gr.counts[i];
    order.sort((a, c) => prio(c) - prio(a));
    const boxes: number[] = [];
    let shownLabels = 0;
    for (const i of order) {
      const r = R[i] * k;
      const id = gr.ids[i];
      const must = i === hovered || pickedSet.has(id);
      if (!Lk.showLabels && !must) break;
      // Small, far-off tags go without a name until you come closer.
      if (!must && r < minR && !(L && L.has(id))) continue;
      if (!must && shownLabels >= maxLabels) break;
      const fs = Math.round(Lk.labelSize * (0.9 + Math.min(0.4, r * 0.014)));
      const n = L && !pickedSet.has(id) && !focus ? L.get(id) : undefined;
      const text = n !== undefined ? `${tagName(id)} · ${n}` : tagName(id);
      ctx.font = `${must || r > 14 ? 600 : 500} ${fs}px ${C.font}`;
      const tw2 = ctx.measureText(text).width;
      const x = sx(P[2 * i]),
        y = sy(P[2 * i + 1]) + Math.max(1.6, r) + 5;
      const bx0 = x - tw2 / 2 - 2,
        by0 = y - 1,
        bx1 = x + tw2 / 2 + 2,
        by1 = y + fs + 2;
      let clash = false;
      if (!must)
        for (let q = 0; q < boxes.length; q += 4)
          if (bx0 < boxes[q + 2] && bx1 > boxes[q] && by0 < boxes[q + 3] && by1 > boxes[q + 1]) {
            clash = true;
            break;
          }
      if (clash) continue;
      boxes.push(bx0, by0, bx1, by1);
      shownLabels++;
      ctx.globalAlpha = Math.min(1, AL[i] * 1.1);
      ctx.fillStyle = must ? C.text : r > 10 ? C.text : C.text2;
      ctx.fillText(text, x, y);
    }
    ctx.globalAlpha = 1;

    if (again) invalidate();
  }

  // Size the canvas to its box, at the screen's density.
  useEffect(() => {
    const el = wrapRef.current,
      cv = canvasRef.current;
    if (!el || !cv) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      size.current = { w: r.width, h: r.height, dpr };
      cv.width = Math.round(r.width * dpr);
      cv.height = Math.round(r.height * dpr);
      cv.style.width = `${r.width}px`;
      cv.style.height = `${r.height}px`;
      if (!fitted.current && g.current) fitted.current = fit(false);
      if (pendingFly.current) flyTo(...pendingFly.current);
      invalidate();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!hidden) invalidate();
  }, [hidden]); // eslint-disable-line react-hooks/exhaustive-deps

  // The selection shows as a ring on the items.
  useEffect(() => useStore.subscribe((s, p) => s.selection !== p.selection && invalidate()), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Cancel a pending drawing on the way out, and say so: a Cloud shown again must be able to ask anew.
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    },
    [],
  );

  // ----- pointer ---------------------------------------------------------------------------------

  function toWorld(px: number, py: number) {
    const { x, y, k } = cam.current;
    const { w, h } = size.current;
    return { x: (px - w / 2) / k + x, y: (py - h / 2) / k + y };
  }

  function hit(px: number, py: number): Hover {
    const gr = g.current;
    if (!gr) return null;
    const p = toWorld(px, py);
    const k = cam.current.k;
    const P = cur.current;
    let best = -1,
      bd = Infinity;
    for (let i = 0; i < gr.ids.length; i++) {
      const dx = P[2 * i] - p.x,
        dy = P[2 * i + 1] - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const reach = Math.max(rCur.current[i], 5 / k) + 3 / k;
      if (d <= reach && d - rCur.current[i] < bd) {
        bd = d - rCur.current[i];
        best = i;
      }
    }
    return best >= 0 ? { kind: "node", i: best } : null;
  }

  function setHov(h: Hover, x?: number, y?: number) {
    const same =
      (h === null && hoverRef.current === null) ||
      (h?.kind === "node" && hoverRef.current?.kind === "node" && h.i === hoverRef.current.i);
    if (!same) {
      hoverRef.current = h;
      setHover(h);
      invalidate();
    }
    setTip(h && x !== undefined && y !== undefined ? { x, y } : null);
  }

  const drag = useRef<{ x: number; y: number; cam: Cam; moved: boolean } | null>(null);

  function onDown(e: React.PointerEvent) {
    if (e.button !== 0) return;
    const r = canvasRef.current!.getBoundingClientRect();
    const px = e.clientX - r.left,
      py = e.clientY - r.top;
    canvasRef.current!.setPointerCapture(e.pointerId);
    holdCamera();
    // Dragging moves around the Cloud (the tags stay where the layout puts them).
    drag.current = { x: px, y: py, cam: { ...cam.current }, moved: false };
  }

  function onMove(e: React.PointerEvent) {
    const r = canvasRef.current!.getBoundingClientRect();
    const px = e.clientX - r.left,
      py = e.clientY - r.top;
    const d = drag.current;
    if (d) {
      if (!d.moved && Math.hypot(px - d.x, py - d.y) < 4) return;
      d.moved = true;
      setTip(null);
      cam.current = { ...d.cam, x: d.cam.x - (px - d.x) / d.cam.k, y: d.cam.y - (py - d.y) / d.cam.k };
      invalidate();
      return;
    }
    setHov(hit(px, py), px, py);
  }

  function onUp(e: React.PointerEvent) {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved) return;
    const gr = g.current;
    const r = canvasRef.current!.getBoundingClientRect();
    const h = hit(e.clientX - r.left, e.clientY - r.top);
    const s = useStore.getState();
    if (h?.kind === "node" && gr) {
      const id = gr.ids[h.i];
      const f = s.filters;
      if (e.altKey) {
        // Alt+click: items without this tag.
        const not = f.tagsNot.includes(id) ? f.tagsNot.filter((x) => x !== id) : [...f.tagsNot, id];
        s.setFilters({ tagsNot: not, tags: f.tags.filter((x) => x !== id) });
      } else {
        const on = f.tags.includes(id);
        s.setFilters({ tags: on ? f.tags.filter((x) => x !== id) : [...f.tags, id], tagsNot: f.tagsNot.filter((x) => x !== id), ...(on ? {} : { tagMode: "all" as const }) });
      }
      useCloud.getState().setFocusItem(null);
    } else if (!h && !e.shiftKey) {
      if (s.selection.length) s.select([], null, null);
    }
  }

  function onDouble(e: React.MouseEvent) {
    const r = canvasRef.current!.getBoundingClientRect();
    const h = hit(e.clientX - r.left, e.clientY - r.top);
    const s = useStore.getState();
    const gr = g.current;
    if (h?.kind === "node" && gr) {
      // Open that tag in the gallery.
      const id = gr.ids[h.i];
      s.setFilters({ tags: [], tagsNot: [] });
      s.setSource({ kind: "tag", tag: id });
      leaveCloud();
    } else if (!h) fit();
  }

  function onWheel(e: React.WheelEvent) {
    const r = canvasRef.current!.getBoundingClientRect();
    const px = e.clientX - r.left,
      py = e.clientY - r.top;
    holdCamera();
    const before = toWorld(px, py);
    const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018));
    const k = Math.max(0.04, Math.min(6, cam.current.k * f));
    const { w, h } = size.current;
    cam.current = { k, x: before.x - (px - w / 2) / k, y: before.y - (py - h / 2) / k };
    setTip(null);
    invalidate();
  }

  function onContext(e: React.MouseEvent) {
    const r = canvasRef.current!.getBoundingClientRect();
    const h = hit(e.clientX - r.left, e.clientY - r.top);
    const gr = g.current;
    if (h?.kind === "node" && gr) {
      e.preventDefault();
      tagMenu(e.clientX, e.clientY, gr.ids[h.i]);
    }
  }

  // ----- overlays --------------------------------------------------------------------------------

  const hoverId = hover?.kind === "node" && graph ? graph.ids[hover.i] : null;
  const related = useMemo(() => (hoverId ? relatedTags(hoverId, base, 3) : []), [hoverId, base]);

  const empty = graph && !graph.ids.length;

  return (
    <div className={`cloud ${hidden ? "under" : ""} ${showDock ? "docked" : ""}`} ref={wrapRef} aria-hidden={hidden || undefined}>
      <canvas
        ref={canvasRef}
        className={hover ? "pointing" : ""}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => (drag.current = null)}
        onPointerLeave={() => !drag.current && setHov(null)}
        onDoubleClick={onDouble}
        onWheel={onWheel}
        onContextMenu={onContext}
      />

      {/* What is picked, its items, and where to go from them: a bar at the bottom, out of the Cloud's way. */}
      {dockShown && dockProps.current && (
        <div className={`cloud-dock-wrap ${showDock ? "" : "leaving"}`}>
          <ItemsDock {...dockProps.current} />
        </div>
      )}

      {/* The Cloud's tools fold into one small button at the corner; its arrow opens and closes them. */}
      <div className={`cloud-tools ${toolsOpen ? "open" : ""}`}>
        {busy && <div className="spinner small" title={t("Working out the Cloud…")} />}
        <div className="cloud-tools-fold" inert={!toolsOpen}>
          <div className="cloud-tools-items">
            <button className="icon-btn" onClick={() => fit()} title={t("Show the whole Cloud (double-click an empty spot)")}>
              <FitView size={16} />
            </button>
            <button className="icon-btn" disabled={busy || empty !== false} onClick={rearrange} title={t("Lay the Cloud out again")}>
              <Rescan size={16} />
            </button>
            <button
              className={`icon-btn ${tidy ? "on" : ""}`}
              onClick={() => useCloud.getState().setTidy(!tidy)}
              title={t("Tidy Up: suggestions for your tags. Nothing changes until you choose and confirm.")}
            >
              <Broom size={16} />
            </button>
            <button className={`icon-btn ${lookOpen ? "on" : ""}`} onClick={() => useCloud.getState().setLook(!lookOpen)} title={t("Cloud settings: colors, points, lines, names")}>
              <Sliders size={16} />
            </button>
            <span className="cloud-tools-sep" />
            <button className={`icon-btn ${infoOpen ? "on" : ""}`} onClick={() => {
                if (!infoOpen) (useCloud.getState().setLook(false), useCloud.getState().setTidy(false));
                setInfoOpen(!infoOpen);
              }} title={t("How the Cloud works")}>
              <Info size={16} />
            </button>
            <span className="cloud-tools-sep" />
          </div>
        </div>
        <button
          className="icon-btn cloud-tools-toggle"
          onClick={() => setToolsOpen(!toolsOpen)}
          title={toolsOpen ? t("Hide the Cloud's tools") : t("Show the Cloud's tools")}
          aria-expanded={toolsOpen}
        >
          <ChevronLeft size={15} />
        </button>
      </div>

      {infoShown && (
        <div className={`cloud-pop ${infoOpen ? "" : "leaving"}`} onMouseLeave={() => setInfoOpen(false)}>
          <InfoCard />
        </div>
      )}

      {empty && (
        <div className="empty">
          <div className="empty-art">
            <Graph size={30} />
          </div>
          <h2>{t("No tags here yet")}</h2>
          <p>{t("The Cloud shows the tags of what is open, joined when items have both. Tag a few items (T) and they show up here.")}</p>
        </div>
      )}

      {tidyShown && graph && (
        <div className={`cloud-slide ${tidy ? "" : "leaving"}`}>
          <TidyPanel graph={graph} onHover={(ids) => highlight(ids)} />
        </div>
      )}
      {lookShown && (
        <div className={`cloud-slide ${lookOpen ? "" : "leaving"}`}>
          <LookPanel />
        </div>
      )}

      {tip && hoverId && (
        <div className="cloud-tip" style={{ left: tip.x + 14, top: tip.y + 14 }}>
          <div className="cloud-tip-title">#{tagName(hoverId)}</div>
          <div className="muted small">{tn(graph!.counts[hover!.kind === "node" ? hover!.i : 0], "1 item", "{n} items")}</div>
          {related.length > 0 && (
            <div className="small cloud-tip-rel">
              {t("Most often with")} {related.map(([id, n]) => `#${tagName(id)} (${n})`).join(", ")}
            </div>
          )}
        </div>
      )}
    </div>
  );

  /** Light up some tags (hovering a row in Tidy Up). */
  function highlight(ids: string[] | null) {
    if (!ids) {
      hoverRef.current = null;
      setHover(null);
      invalidate();
      return;
    }
    const i = nodeOf.current.get(ids[0]);
    if (i !== undefined) {
      hoverRef.current = { kind: "node", i };
      invalidate();
    }
  }
}

/** True while shown, and for a moment after, so it can animate away. */
function usePresence(on: boolean, ms = 200): boolean {
  const [stay, setStay] = useState(on);
  useEffect(() => {
    if (on) setStay(true);
    else {
      const tm = window.setTimeout(() => setStay(false), ms);
      return () => clearTimeout(tm);
    }
  }, [on, ms]);
  return on || stay;
}

/** The bar at the bottom: what is picked, its items, and where to go from them. */
function ItemsDock({ focus, nearCount, picked, excluded, items, total }: { focus: Item | null; nearCount: number; picked: string[]; excluded: string[]; items: Item[]; total: number }) {
  const lib = useStore((s) => s.lib);
  const selection = useStore((s) => s.selection);
  const sel = useMemo(() => new Set(selection), [selection]);
  const strip = useRef<HTMLDivElement>(null);
  const chips = useRef<HTMLDivElement>(null);
  // Many picked tags scroll sideways, fading at the edge that has more; a new one comes into view.
  const fades = () => {
    const el = chips.current;
    if (!el) return;
    el.style.setProperty("--fade-l", el.scrollLeft > 2 ? "28px" : "0px");
    el.style.setProperty("--fade-r", el.scrollLeft + el.clientWidth < el.scrollWidth - 2 ? "28px" : "0px");
  };
  useEffect(() => {
    const el = chips.current;
    if (el) el.scrollLeft = el.scrollWidth;
    fades();
  }, [picked.length, excluded.length]);
  const shown = items.slice(0, DOCK_MAX);
  const rest = total - shown.length;
  const pickItem = (id: string) => useStore.getState().select([id], id, id);
  return (
    <div className="cloud-dock">
      <div className="cloud-dock-head">
        {focus ? (
          <>
            <span className="cloud-bar-label">{t("From this item")}</span>
            <span className="cloud-chip strong" title={focus.name}>
              {focus.name}
            </span>
            <span className="cloud-count muted">{tn(nearCount, "1 like it by tags", "{n} like it by tags")}</span>
            <button className="ghost-btn small ml-auto" onClick={() => useCloud.getState().setFocusItem(null)}>
              <X size={13} /> {t("Close")}
            </button>
          </>
        ) : (
          <>
            <div
              className="cloud-dock-chips"
              ref={chips}
              onScroll={fades}
              onWheel={(e) => {
                if (chips.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) chips.current.scrollLeft += e.deltaY;
              }}
            >
              {picked.map((id) => (
                <button key={id} className="cloud-chip on" onClick={() => useStore.getState().setFilters({ tags: picked.filter((x) => x !== id) })} title={t("Take it out")}>
                  #{tagName(id)} <X size={11} />
                </button>
              ))}
              {excluded.map((id) => (
                <button key={id} className="cloud-chip not" onClick={() => useStore.getState().setFilters({ tagsNot: excluded.filter((x) => x !== id) })} title={t("Take it out")}>
                  −#{tagName(id)} <X size={11} />
                </button>
              ))}
            </div>
            <span className="cloud-count">{tn(total, "1 item", "{n} items")}</span>
            <div className="cloud-dock-actions">
              <button className="ghost-btn small cloud-open" disabled={!total} onClick={() => leaveCloud()}>
                {t("Open in the gallery")}
              </button>
              <button className="ghost-btn small" onClick={() => useStore.getState().setFilters({ tags: [], tagsNot: [] })}>
                {t("Clear")}
              </button>
            </div>
          </>
        )}
      </div>
      <div
        className="cloud-dock-strip"
        ref={strip}
        onWheel={(e) => {
          // The wheel scrolls the bar sideways.
          if (strip.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) strip.current.scrollLeft += e.deltaY;
        }}
      >
        {shown.map((it) => {
          const u = lib ? thumbUrl(lib, it, it.media?.phash ?? 0) : null;
          return (
            <button
              key={it.id}
              className={`cloud-dock-tile ${sel.has(it.id) ? "sel" : ""} ${focus?.id === it.id ? "focus" : ""}`}
              title={it.name}
              onClick={() => pickItem(it.id)}
              onDoubleClick={() => {
                pickItem(it.id);
                useStore.getState().setView("single");
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                if (!sel.has(it.id)) pickItem(it.id);
                itemMenu(e.clientX, e.clientY, it.id);
              }}
            >
              {u ? <img src={thumbSrc(u)} loading="lazy" decoding="async" draggable={false} alt="" /> : <span className="cloud-dock-name">{it.name}</span>}
            </button>
          );
        })}
        {rest > 0 && (
          <button className="cloud-dock-tile more" onClick={() => leaveCloud()} title={t("See all {n} in the gallery", { n: total })}>
            <b>+{rest}</b>
            <span>{t("in the gallery")}</span>
          </button>
        )}
        {!items.length && <div className="cloud-dock-empty">{t("No items have all the picked tags.")}</div>}
      </div>
    </div>
  );
}

/** Tidy Up: what the Cloud notices about the tags. */
function TidyPanel({ graph, onHover }: { graph: GraphResult; onHover: (ids: string[] | null) => void }) {
  const merges = graph.merges.filter((m) => tagById(m.a) && tagById(m.b));
  const singles = graph.singles.filter((x) => tagById(x));
  const pick = (id: string) => {
    const s = useStore.getState();
    s.setFilters({ tags: [id], tagsNot: [], tagMode: "all" });
  };
  return (
    <div className="cloud-panel" onMouseLeave={() => onHover(null)}>
      <div className="cloud-panel-head">
        <Broom size={15} />
        <b>{t("Tidy Up")}</b>
        <button className="icon-btn ml-auto" onClick={() => useCloud.getState().setTidy(false)} title={t("Close")}>
          <X size={14} />
        </button>
      </div>
      <div className="cloud-panel-body">
        <p className="cloud-note">
          <Info size={14} />
          <span>{t("Only suggestions: nothing changes on its own. Each one is applied only if you click it and confirm.")}</span>
        </p>

        <Section id="tidy.merges" title={t("Almost always together")} badge={merges.length}>
          <p className="cloud-card-help">{t("Tags on nearly the same items. Merging keeps the second one.")}</p>
          {merges.length ? (
            <div className="cloud-scroll">
              {merges.map((m) => (
                <div key={m.a + m.b} className="cloud-merge" onMouseEnter={() => onHover([m.b, m.a])}>
                  <div className="cloud-merge-names">
                    <button className="link-btn" onClick={() => pick(m.b)} title={`#${tagName(m.b)}`}>
                      #{tagName(m.b)}
                    </button>
                    <span className="cloud-merge-arrow">→</span>
                    <button className="link-btn" onClick={() => pick(m.a)} title={`#${tagName(m.a)}`}>
                      #{tagName(m.a)}
                    </button>
                  </div>
                  <span className="cloud-pct">{Math.round(m.ratio * 100)}%</span>
                  <button
                    className="ghost-btn small"
                    title={t("Merge “{a}” into “{b}” (Ctrl/⌘+Z undoes it)", { a: tagName(m.b), b: tagName(m.a) })}
                    onClick={async () => {
                      const ok = await ask(
                        t("Merge “{a}” into “{b}”? The items with “{a}” get “{b}”, and “{a}” is deleted. Ctrl/⌘+Z undoes it.", { a: tagName(m.b), b: tagName(m.a) }),
                        { title: t("Merge tags"), kind: "warning", okLabel: t("Merge"), cancelLabel: t("Cancel") },
                      );
                      if (ok) mergeTags([m.b], m.a);
                    }}
                  >
                    {t("Merge")}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="cloud-card-empty">{t("None: every tag says something of its own.")}</p>
          )}
        </Section>

        <Section id="tidy.singles" title={t("On one item only")} badge={singles.length}>
          <p className="cloud-card-help">{t("Click one to see its item.")}</p>
          {singles.length ? (
            <div className="cloud-scroll cloud-scroll-chips">
              {singles.map((id) => (
                <button key={id} className="cloud-chip" onMouseEnter={() => onHover([id])} onClick={() => pick(id)}>
                  #{tagName(id)}
                </button>
              ))}
            </div>
          ) : (
            <p className="cloud-card-empty">{t("None.")}</p>
          )}
        </Section>

        <Section id="tidy.untagged" title={t("Without tags")} badge={graph.untagged}>
          {graph.untagged ? (
            <div className="cloud-card-row">
              <span>{tn(graph.untagged, "1 item has no tags", "{n} items have no tags")}</span>
              <button
                className="ghost-btn small"
                onClick={() => {
                  const s = useStore.getState();
                  s.setFilters({ tags: [], tagsNot: [] });
                  s.setSource({ kind: "untagged" });
                  leaveCloud();
                }}
              >
                {t("Show them")}
              </button>
            </div>
          ) : (
            <p className="cloud-card-empty">{t("Every item here has tags.")}</p>
          )}
        </Section>
      </div>
    </div>
  );
}

/** Which sections of the panels are open (kept on this computer); open unless closed once. */
const SECTIONS_KEY = "collector.cloudSections";
function useSection(id: string, initial = true): [boolean, () => void] {
  const [open, setOpen] = useState<boolean>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(SECTIONS_KEY) ?? "{}")[id];
      return typeof v === "boolean" ? v : initial;
    } catch {
      return initial;
    }
  });
  const toggle = () => {
    setOpen((o) => {
      try {
        const all = JSON.parse(localStorage.getItem(SECTIONS_KEY) ?? "{}");
        all[id] = !o;
        localStorage.setItem(SECTIONS_KEY, JSON.stringify(all));
      } catch {
        /* nothing to keep */
      }
      return !o;
    });
  };
  return [open, toggle];
}

/** A card whose body folds away with a click on its heading. */
function Section({ id, title, badge, initial, children }: { id: string; title: string; badge?: number; initial?: boolean; children: React.ReactNode }) {
  const [open, toggle] = useSection(id, initial);
  return (
    <section className={`cloud-card ${open ? "open" : ""}`}>
      <button className="cloud-card-head" onClick={toggle} aria-expanded={open}>
        <span className="cloud-card-title">{title}</span>
        {badge !== undefined && badge > 0 && <span className="cloud-badge">{badge}</span>}
        <span className="cloud-caret" aria-hidden>
          <svg width="12" height="12" viewBox="0 0 12 12">
            <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>
      <div className="cloud-card-fold">
        <div className="cloud-card-inner">
          <div className="cloud-card-body">{children}</div>
        </div>
      </div>
    </section>
  );
}

/** A labeled slider: the name and the value on one line, the slider under them. */
function Range({ label, value, min, max, step, onChange, format, disabled }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format?: (v: number) => string; disabled?: boolean }) {
  const pctFill = ((value - min) / (max - min)) * 100;
  return (
    <label className={`cloud-range ${disabled ? "off" : ""}`}>
      <span className="cloud-range-top">
        <span>{label}</span>
        <span className="cloud-range-value">{format ? format(value) : value}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={{ "--fill": `${pctFill}%` } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

function Switch({ label, on, onChange, disabled }: { label: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`cloud-switch-row ${disabled ? "off" : ""}`}>
      <span>{label}</span>
      <input type="checkbox" className="cloud-switch" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function Choice<T extends string>({ label, value, options, onChange, hint }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; hint?: string }) {
  return (
    <div className="cloud-choice">
      <span>{label}</span>
      <div className="seg small cloud-seg">
        {options.map(([v, l]) => (
          <button key={v} className={value === v ? "on" : ""} onClick={() => onChange(v)} title={l}>
            {l}
          </button>
        ))}
      </div>
      {hint && <span className="cloud-hint-text">{hint}</span>}
    </div>
  );
}

/** A color: a few of the theme's own, or any other. */
function ColorRow({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (c: string) => void }) {
  const custom = !options.some((o) => o.toLowerCase() === value.toLowerCase());
  return (
    <div className="cloud-color">
      <span>{label}</span>
      <div className="cloud-swatches">
        {options.map((c) => (
          <button key={c} className={`cloud-swatch ${c.toLowerCase() === value.toLowerCase() ? "on" : ""}`} style={{ background: c }} onClick={() => onChange(c)} title={c} />
        ))}
        <label className={`cloud-swatch any ${custom ? "on" : ""}`} title={t("Another color…")} style={custom ? { background: value } : undefined}>
          <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#888888"} onChange={(e) => onChange(e.target.value)} />
        </label>
      </div>
    </div>
  );
}

/** The gear: how the Cloud looks. Kept on this computer as you change it; colors per theme. */
function LookPanel() {
  const look = useCloudLook((s) => s.look);
  const set = useCloudLook((s) => s.set);
  useStore((s) => s.prefs.theme); // colors follow the theme on screen
  const pct = (v: number) => `${Math.round(v)}%`;
  const x = (v: number) => `${v.toFixed(1)}×`;
  const th = themeId();
  const tc = themeColors();
  const pc = pointColor(look);
  const lc = lineColor(look);
  return (
    <div className="cloud-panel cloud-look">
      <div className="cloud-panel-head">
        <Sliders size={15} />
        <b>{t("Cloud settings")}</b>
        <button className="icon-btn ml-auto" onClick={() => useCloud.getState().setLook(false)} title={t("Close")}>
          <X size={14} />
        </button>
      </div>
      <div className="cloud-panel-body">
        <Section id="look.colors" title={t("Colors")}>
          <Choice<CloudLook["palette"]>
            label={t("Points")}
            value={look.palette}
            options={[
              ["mono", t("One color")],
              ["tags", t("Tag colors")],
            ]}
            onChange={(palette) => set({ palette })}
            hint={look.palette === "tags" ? t("Each tag in its own color, or its group's. Tags without one take the points' color.") : undefined}
          />
          <ColorRow label={t("Points' color")} value={pc} options={tc.points} onChange={(c) => set({ pointColors: { ...look.pointColors, [th]: c } })} />
          <ColorRow label={t("Lines' color")} value={lc} options={tc.lines} onChange={(c) => set({ lineColors: { ...look.lineColors, [th]: c } })} />
          <Choice<CloudLook["background"]>
            label={t("Background")}
            value={look.background}
            options={[
              ["theme", t("Theme")],
              ["glow", t("Soft light")],
            ]}
            onChange={(background) => set({ background })}
          />
          {look.background === "glow" && (
            <>
              <ColorRow label={t("Light's color")} value={lightColor(look)} options={tc.points} onChange={(c) => set({ lightColors: { ...look.lightColors, [th]: c } })} />
              <Range label={t("Light strength")} value={look.bgLight} min={5} max={100} step={5} onChange={(bgLight) => set({ bgLight })} format={pct} />
            </>
          )}
        </Section>

        <Section id="look.points" title={t("Points")}>
          <Range label={t("Size")} value={look.nodeSize} min={0.25} max={4} step={0.05} onChange={(nodeSize) => set({ nodeSize })} format={(v) => `${v.toFixed(2)}×`} />
          <Range label={t("Big vs. small")} value={look.sizeContrast} min={0} max={100} step={5} onChange={(sizeContrast) => set({ sizeContrast })} format={pct} />
          <Range label={t("Glow opacity")} value={look.glow} min={0} max={100} step={5} onChange={(glow) => set({ glow })} format={pct} />
          <Range label={t("Glow reach")} value={look.glowReach} min={0} max={100} step={5} disabled={!look.glow} onChange={(glowReach) => set({ glowReach })} format={pct} />
          <Range label={t("Spacing")} value={look.spacing} min={0.5} max={2} step={0.1} onChange={(spacing) => set({ spacing })} format={x} />
        </Section>

        <Section id="look.lines" title={t("Connections")}>
          <Switch label={t("Show the connections")} on={look.showLines} onChange={(showLines) => set({ showLines })} />
          <Range label={t("How many")} value={look.linkShare} min={1} max={100} step={1} disabled={!look.showLines} onChange={(linkShare) => set({ linkShare })} format={pct} />
          <Range label={t("Opacity")} value={look.lineOpacity} min={5} max={100} step={5} disabled={!look.showLines} onChange={(lineOpacity) => set({ lineOpacity })} format={pct} />
          <Range label={t("Thickness")} value={look.lineWidth} min={0.3} max={3} step={0.1} disabled={!look.showLines} onChange={(lineWidth) => set({ lineWidth })} format={x} />
        </Section>

        <Section id="look.names" title={t("Names")}>
          <Switch label={t("Show the names")} on={look.showLabels} onChange={(showLabels) => set({ showLabels })} />
          <Range label={t("Size")} value={look.labelSize} min={8} max={22} step={1} disabled={!look.showLabels} onChange={(labelSize) => set({ labelSize })} format={(v) => `${v} px`} />
          <Range label={t("How many")} value={look.labelAmount} min={0} max={100} step={5} disabled={!look.showLabels} onChange={(labelAmount) => set({ labelAmount })} format={pct} />
        </Section>
      </div>
      <div className="cloud-panel-foot">
        <span className="cloud-foot-note">{t("Saved as you change it")}</span>
        <button className="ghost-btn small" disabled={!lookChanged(look)} onClick={() => useCloudLook.getState().reset()}>
          {t("Back to the defaults")}
        </button>
      </div>
    </div>
  );
}

/** The (i): what the Cloud is, and its mouse and keyboard moves. */
function InfoCard() {
  const rows = (list: [string, string][]) =>
    list.map(([k, d]) => (
      <div className="cloud-key" key={k}>
        <span className="cloud-key-keys">
          {k.split(" + ").map((x, i) => (
            <span key={i} className="cloud-key-combo">
              {i > 0 && <span className="cloud-key-plus">+</span>}
              <kbd>{x}</kbd>
            </span>
          ))}
        </span>
        <span className="cloud-key-what">{d}</span>
      </div>
    ));
  return (
    <div className="cloud-info">
      <div className="cloud-info-title">
        <Graph size={15} />
        <b>{t("The Cloud")}</b>
      </div>
      <p>{t("Each point is a tag; the bigger it is, the more items have it. A line joins two tags when items have both.")}</p>
      <h5>{t("Mouse")}</h5>
      {rows([
        [t("Click"), t("Pick a tag: its items show below and the tags they share gather around it")],
        [t("Double-click"), t("Open the tag in the gallery")],
        ["Alt + " + t("Click"), t("Leave a tag out")],
        [t("Drag"), t("Move around the Cloud")],
        [t("Wheel"), t("Zoom")],
        [t("Right-click"), t("The menu of a tag or an item")],
      ])}
      <h5>{t("Keyboard")}</h5>
      {rows([
        ["N", t("Open the Cloud")],
        ["Esc", t("Let go of the picked tags")],
        ["F", t("Hide the panels, for a clean picture")],
      ])}
    </div>
  );
}
