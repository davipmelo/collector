import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CheckCircle, FilePdf, Globe, Heart, ImageOff, Lock, Pin, Play, Tag, Warning } from "../icons";
import { ListHead, ListRow } from "./ListView";
import { hostOf, originalUrl, thumbUrl, type Item, type LibInfo } from "../api";
import { aspectLabel, dims, formatBytes, formatDuration, pinPlace } from "../filter";
import { useStore, type Playback } from "../store";
import { tagHex, tagName } from "../tags";
import { targetIds } from "../actions";
import { dragItems } from "../drop";
import { itemMenu } from "./menus";
import { StarIcon, labelColor } from "./common";
import { ZOOM_STEPS } from "./Toolbar";
import { isZoomWheel } from "../platform";
import { thumbSrc, useThumbSrc, warm } from "../thumbCache";
import { locale, t, tn } from "../i18n";
import { taggingView, useAi } from "../ai";
import { motionLevel } from "../motion";

const PAD = 18;
/** The list's row height and its headings' height. */
export const LIST_ROW = 26;
/** The headings (34 px) and a little room under them. */
const LIST_HEAD = 40;
/**
 * Height of the caption under a grid square. With information on, how much it shows depends
 * on how wide the squares are: 1 small, 2 medium, 3 large (see Caption).
 */
const CAPTION_H = [0, 62, 62, 86];
function captionLevel(info: boolean, colW: number) {
  return !info ? 0 : colW < 150 ? 1 : colW < 235 ? 2 : 3;
}

/** Where each source (folder, tag, All Items…) was scrolled to, so going back lands there. */
const savedScroll = new Map<string, number>();

/**
 * How tall a text card is in the mosaic: just enough for its text at that width (in the grid it is
 * a square). Measured with the card's own style, so it follows the theme's typeface. The cache is
 * keyed by the typeface actually in use: the theme reaches the page a moment after the gallery is
 * laid out, and fonts load late, so a key by theme name could keep a height measured in the old
 * typeface (a long text then left empty space under it). See useTypeface.
 */
/** How much of a text a card shows: more than fits in the tallest card at the largest size. */
const TEXT_PREVIEW = 10000;
const textHeights = new Map<string, number>();
let measurer: HTMLDivElement | null = null;
function textCardHeight(text: string, width: number): number {
  if (!measurer || !measurer.isConnected) {
    measurer = document.createElement("div");
    measurer.className = "tile-text fit";
    measurer.style.cssText = "position:absolute;visibility:hidden;left:-9999px;top:0;height:auto";
    measurer.appendChild(document.createElement("p"));
    document.body.appendChild(measurer);
  }
  const cs = getComputedStyle(measurer.firstElementChild!);
  const key = `${cs.fontFamily}|${cs.fontSize}|${cs.lineHeight}|${Math.round(width)}|${text.slice(0, TEXT_PREVIEW)}`;
  const known = textHeights.get(key);
  if (known !== undefined) return known;
  measurer.style.width = `${width}px`;
  measurer.firstElementChild!.textContent = text.slice(0, TEXT_PREVIEW) || t("Empty text");
  // Not taller than a tall picture would be; longer texts fade out at the bottom, as in the grid.
  const h = Math.min(Math.ceil(measurer.getBoundingClientRect().height), width * 3);
  if (textHeights.size > 2000) textHeights.clear();
  textHeights.set(key, h);
  return h;
}
/**
 * Changes whenever the page's typeface may have changed: a new theme on the page, or a font
 * that finished loading. The mosaic lays out again then, so text cards get measured anew.
 */
function useTypeface(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const bump = () => {
      textHeights.clear();
      setN((v) => v + 1);
    };
    const mo = new MutationObserver(bump);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    document.fonts.addEventListener("loadingdone", bump);
    return () => {
      mo.disconnect();
      document.fonts.removeEventListener("loadingdone", bump);
    };
  }, []);
  return n;
}
/** How far around the screen thumbnails are fetched ahead, px. */
const WARM_AHEAD = 3000;

interface Pos {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Moving with the keyboard, by what is on screen. Up/down: the item right above or below (in the
 * grid, the same column one row away; in the mosaic, the neighbour in the same column).
 * Left/right: in the grid, the previous/next item; in the mosaic, the item beside it in the next
 * column, at the same height (list order would hop between columns, since each item goes into
 * whichever column is shortest). The gallery fills this in; null when there is none that way.
 */
export type NavDir = "up" | "down" | "left" | "right";
export const galleryNav: {
  move: ((id: string, dir: NavDir) => string | null) | null;
  /** Goes to the next item that way, in the gallery or the single view (an arrow key's name; see App). */
  step: ((key: string, shift?: boolean) => void) | null;
} = { move: null, step: null };

export function Mosaic({ items, hidden = false }: { items: Item[]; hidden?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [view, setView] = useState({ top: 0, h: 800 });
  const zoom = useStore((s) => s.prefs.zoom);
  const GAP = useStore((s) => s.prefs.tileGap);
  const radius = useStore((s) => s.prefs.tileRadius);
  const square = useStore((s) => s.prefs.gallery === "grid");
  const whole = useStore((s) => s.prefs.gallery === "grid" && s.prefs.gridWhole);
  const list = useStore((s) => s.prefs.gallery === "list");
  const fixedName = useStore((s) => s.prefs.listNameW !== null);
  const typeface = useTypeface();
  const infoOn = useStore((s) => s.prefs.gallery === "grid" && s.prefs.gridInfo > 0);
  const lib = useStore((s) => s.lib)!;
  const playback = useStore((s) => s.prefs.playback);
  const selection = useStore((s) => s.selection);
  const focusId = useStore((s) => s.focusId);
  /** The next focus change comes from the mouse (no scrolling to it). */
  const mouseFocus = useRef(false);
  const thumbVersion = useStore((s) => s.thumbVersion);
  const selected = useMemo(() => new Set(selection), [selection]);
  const selectMode = useStore((s) => s.selectMode);
  const [marquee, setMarquee] = useState<Pos | null>(null);
  const source = useStore((s) => s.source);
  const scrollKey = JSON.stringify(source);
  const restoredKey = useRef<string | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setWidth(el.clientWidth - PAD * 2);
      setView({ top: el.scrollTop, h: el.clientHeight });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ⌘ + wheel (Alt + wheel on Windows): wheel up = bigger thumbnails. The point under the
  // mouse stays where it is. Small trackpad deltas add up until they make one step.
  const wheelAcc = useRef(0);
  const anchor = useRef<{ frac: number; y: number } | null>(null);
  const zoomRef = useRef({ zoom, total: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!isZoomWheel(e)) return;
      e.preventDefault();
      wheelAcc.current += e.deltaY;
      if (Math.abs(wheelAcc.current) < 40) return;
      const dir = wheelAcc.current < 0 ? 1 : -1;
      wheelAcc.current = 0;
      // The list's rows have one height: nothing to zoom.
      if (useStore.getState().prefs.gallery === "list") return;
      const cur = zoomRef.current.zoom;
      const i = ZOOM_STEPS.reduce((b, v, j) => (Math.abs(v - cur) < Math.abs(ZOOM_STEPS[b] - cur) ? j : b), 0);
      const next = ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, i + dir))];
      if (next === cur) return;
      const y = e.clientY - el.getBoundingClientRect().top;
      const total = zoomRef.current.total || 1;
      anchor.current = { frac: (el.scrollTop + y) / total, y };
      useStore.getState().setPrefs({ zoom: next });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const cols = Math.max(1, Math.floor((width + GAP) / (zoom + GAP)));
  const colW = (width - GAP * (cols - 1)) / cols;
  const info = captionLevel(infoOn, colW);
  const layout = useMemo(() => {
    if (width <= 0) return { pos: [] as Pos[], total: 0 };
    if (list) {
      // List: one row per item, under the column headings.
      const rowH = LIST_ROW;
      const pos = items.map((_, i) => ({ x: 0, y: LIST_HEAD + i * rowH, w: width, h: rowH }));
      return { pos, total: LIST_HEAD + items.length * rowH };
    }
    if (square) {
      // Grid: every item in a square (cropped to fill it), plus its caption, row by row.
      const rowH = colW + CAPTION_H[info];
      const rowGap = GAP + (info ? 4 : 0);
      const pos = items.map((_, i) => ({ x: (i % cols) * (colW + GAP), y: Math.floor(i / cols) * (rowH + rowGap), w: colW, h: rowH }));
      const rows = Math.ceil(items.length / cols);
      return { pos, total: Math.max(0, rows * (rowH + rowGap) - rowGap) };
    }
    const heights = new Array(cols).fill(0);
    const pos = items.map((it) => {
      const [w, h] = dims(it);
      const ratio = w && h ? Math.min(3, Math.max(0.3, h / w)) : 1;
      const hh =
        it.kind === "text"
          ? textCardHeight(it.text ?? "", colW)
          : it.kind === "link" && !it.media?.thumb
            ? colW * 0.62
            : it.kind === "pdf" && !it.media?.thumb
              ? colW * 1.29
              : colW * ratio;
      let c = 0;
      for (let i = 1; i < cols; i++) if (heights[i] < heights[c] - 0.5) c = i;
      const p = { x: c * (colW + GAP), y: heights[c], w: colW, h: hh };
      heights[c] += hh + GAP;
      return p;
    });
    return { pos, total: Math.max(0, ...heights) };
  }, [items, width, zoom, GAP, square, info, typeface, list]);

  zoomRef.current = { zoom, total: layout.total + PAD * 2 };

  // When the items change (a filter, items added, tagged away in Tagging…), the tiles that stay
  // slide from their old place to the new one and the new ones fade in, instead of jumping
  // (see motion.ts). Only tiles near the screen move, and with Fast not when very many would.
  // Another folder or tag, or a new size or zoom, is a new gallery: it fades in as a whole.
  const flip = useRef<{ pos: Map<string, Pos>; shape: string; key: string } | null>(null);
  useLayoutEffect(() => {
    const prev = flip.current;
    const shape = JSON.stringify([width, zoom, GAP, square, info, list]);
    const pos = new Map<string, Pos>();
    items.forEach((it, i) => layout.pos[i] && pos.set(it.id, layout.pos[i]));
    flip.current = { pos, shape, key: scrollKey };
    const level = motionLevel();
    const el = ref.current;
    if (!el || hidden || level === "off" || !prev || !width) return;
    if (prev.key !== scrollKey) {
      el.querySelector(".mosaic-inner")?.animate(
        [
          { opacity: 0.25, transform: "translateY(10px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: level === "fancy" ? 320 : 200, easing: "cubic-bezier(0.32, 0.72, 0, 1)" },
      );
      return;
    }
    if (prev.shape !== shape || list) return;
    const top = el.scrollTop - 200;
    const bottom = el.scrollTop + el.clientHeight + 200;
    const near = (p: Pos) => p.y + p.h >= top && p.y <= bottom;
    const moves: { id: string; from: Pos | null; to: Pos }[] = [];
    let kept = 0;
    for (const [id, to] of pos) {
      if (!near(to)) continue;
      const from = prev.pos.get(id) ?? null;
      if (from) kept++;
      if (!from) moves.push({ id, from: null, to });
      else if (Math.abs(from.x - to.x) > 0.5 || Math.abs(from.y - to.y) > 0.5 || Math.abs(from.w - to.w) > 0.5) moves.push({ id, from, to });
    }
    // Almost nothing in common with what was shown: not a change to follow, a new list.
    if (!moves.length || kept < moves.length * 0.25) return;
    const max = level === "fancy" ? 400 : 90;
    if (moves.length > max) return;
    const dur = level === "fancy" ? 420 : 260;
    const ease = level === "fancy" ? "cubic-bezier(0.3, 1.18, 0.5, 1)" : "cubic-bezier(0.32, 0.72, 0, 1)";
    let fresh = 0;
    for (const m of moves) {
      const tile = el.querySelector<HTMLElement>(`.tile[data-id="${CSS.escape(m.id)}"]`);
      if (!tile) continue;
      const at = `translate(${m.to.x + PAD}px, ${m.to.y + PAD}px)`;
      if (m.from) {
        // From the old place (and size) to the new one.
        const s = m.from.w / m.to.w;
        const was = `translate(${m.from.x + PAD}px, ${m.from.y + PAD}px)${Math.abs(s - 1) > 0.01 ? ` scale(${s}, ${m.from.h / m.to.h})` : ""}`;
        tile.animate([{ transform: was, transformOrigin: "0 0" }, { transform: at, transformOrigin: "0 0" }], { duration: dur, easing: ease });
      } else {
        const delay = level === "fancy" ? Math.min(fresh++ * 18, 260) : 0;
        tile.animate(
          [
            { transform: `${at} scale(0.92)`, opacity: 0 },
            { transform: at, opacity: 1 },
          ],
          { duration: dur, easing: ease, delay, fill: "backwards" },
        );
      }
    }
  }, [layout]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (hidden) return;
    galleryNav.move = (id, dir) => {
      const i = items.findIndex((it) => it.id === id);
      const p = layout.pos[i];
      if (!p) return null;
      if (dir === "left" || dir === "right") {
        const d = dir === "right" ? 1 : -1;
        if (square || list) return items[i + d]?.id ?? null;
        // The column beside this one; there, the item covering this one's middle height,
        // or failing that the nearest one.
        const step = p.w + GAP;
        const x = p.x + d * step;
        const cy = p.y + p.h / 2;
        let best = -1;
        let bestD = Infinity;
        layout.pos.forEach((q, j) => {
          if (Math.abs(q.x - x) > step / 2) return;
          const dist = cy >= q.y && cy <= q.y + q.h ? 0 : Math.min(Math.abs(q.y - cy), Math.abs(q.y + q.h - cy));
          if (dist < bestD) {
            bestD = dist;
            best = j;
          }
        });
        return best >= 0 ? items[best].id : null;
      }
      const vd = dir === "down" ? 1 : -1;
      const cx = p.x + p.w / 2;
      let best = -1;
      let bestD = Infinity;
      layout.pos.forEach((q, j) => {
        if (j === i || cx < q.x - 1 || cx > q.x + q.w + 1) return;
        const d = vd === 1 ? q.y - (p.y + p.h) : p.y - (q.y + q.h);
        if (d > -2 && d < bestD) {
          bestD = d;
          best = j;
        }
      });
      return best >= 0 ? items[best].id : null;
    };
    return () => {
      galleryNav.move = null;
    };
  }, [items, layout, hidden, square, list, GAP]);
  useLayoutEffect(() => {
    const el = ref.current;
    const a = anchor.current;
    if (!el || !a) return;
    anchor.current = null;
    el.scrollTop = a.frac * (layout.total + PAD * 2) - a.y;
    setView({ top: el.scrollTop, h: el.clientHeight });
  }, [layout]);

  const revealFocus = () => {
    const el = ref.current;
    if (!el || !focusId) return;
    const i = items.findIndex((it) => it.id === focusId);
    const p = layout.pos[i];
    if (!p) return;
    const top = p.y + PAD;
    // In the list the headings stay on top: an item under them is out of view.
    const head = list ? LIST_HEAD : 0;
    if (top < el.scrollTop + head) el.scrollTo({ top: top - 12 - head });
    else if (top + p.h > el.scrollTop + el.clientHeight) el.scrollTo({ top: top + p.h - el.clientHeight + 12 });
  };

  // Arriving at a source (or the mosaic opening): go back to where that source was scrolled.
  useLayoutEffect(() => {
    const el = ref.current;
    if (restoredKey.current === scrollKey || !el || !layout.pos.length) return;
    restoredKey.current = scrollKey;
    el.scrollTop = savedScroll.get(scrollKey) ?? 0;
    setView({ top: el.scrollTop, h: el.clientHeight });
    revealFocus();
  }, [layout, scrollKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tagging asks for the top after a new ranking (see `taggingView`).
  useEffect(() => {
    const toTop = () => {
      const el = ref.current;
      if (!el) return;
      el.scrollTo({ top: 0 });
      savedScroll.set(scrollKey, 0);
    };
    taggingView.toTop = toTop;
    return () => {
      if (taggingView.toTop === toTop) taggingView.toTop = null;
    };
  }, [scrollKey]);

  // Fetch thumbnails ahead: around the screen first, then everything listed, nearest first.
  const warmedAt = useRef<{ top: number; layout: unknown } | null>(null);
  useEffect(() => {
    const w = warmedAt.current;
    if (w && w.layout === layout && Math.abs(w.top - view.top) < 600) return;
    warmedAt.current = { top: view.top, layout };
    const mid = view.top + view.h / 2;
    const order = layout.pos
      .map((p, i) => ({ i, d: Math.abs(p.y + p.h / 2 - mid) }))
      .sort((a, b) => a.d - b.d);
    const soon: string[] = [];
    const rest: string[] = [];
    for (const { i, d } of order) {
      const it = items[i];
      const near = d < view.h / 2 + WARM_AHEAD;
      const t = thumbUrl(lib, it, it.media?.phash ?? 0);
      if (t) (near ? soon : rest).push(t);
      // Animated GIFs play from the original file: keep the ones nearby in memory too.
      if (it.kind === "gif" && near) soon.push(originalUrl(lib, it));
    }
    warm(soon, rest);
  }, [layout, view.top, view.h, items, lib]);

  // Keep the focused item in view when moving with the keyboard. A click with the mouse is on
  // something already in view: scrolling then would make the gallery jump under the pointer.
  useEffect(() => {
    if (mouseFocus.current) mouseFocus.current = false;
    else revealFocus();
  }, [focusId]); // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    setView({ top: el.scrollTop, h: el.clientHeight });
    if (restoredKey.current === scrollKey) savedScroll.set(scrollKey, el.scrollTop);
  };

  const overscan = 900;
  const visible: number[] = [];
  for (let i = 0; i < layout.pos.length; i++) {
    const p = layout.pos[i];
    if (p.y + p.h + PAD >= view.top - overscan && p.y + PAD <= view.top + view.h + overscan) visible.push(i);
  }

  const onTileClick = useCallback(
    (e: React.MouseEvent, id: string) => {
      const s = useStore.getState();
      const order = items.map((i) => i.id);
      // In selection mode a plain click works like Ctrl+click: it marks or unmarks one item, and
      // the others stay marked (a slip of the mouse can't lose them).
      const adding = e.ctrlKey || e.metaKey || s.selectMode;
      // Every branch below puts the focus on the clicked item.
      if (s.focusId !== id) mouseFocus.current = true;
      if (e.shiftKey && s.anchor && order.includes(s.anchor)) {
        const a = order.indexOf(s.anchor),
          b = order.indexOf(id);
        const range = order.slice(Math.min(a, b), Math.max(a, b) + 1);
        const base = adding ? s.selection.filter((x) => !range.includes(x)) : [];
        s.select([...base, ...range], id, s.anchor);
      } else if (adding) {
        const has = s.selection.includes(id);
        const next = has ? s.selection.filter((x) => x !== id) : [...s.selection, id];
        s.select(next, id, id);
      } else {
        s.select([id], id, id);
      }
    },
    [items],
  );

  const onOpen = useCallback((id: string) => {
    const s = useStore.getState();
    // A double click in selection mode is just two clicks (mark, unmark), not "open".
    if (s.selectMode) return;
    s.select([id], id, id);
    s.setView("single");
  }, []);

  /**
   * Selection mode in the grid: pressing and dragging draws a box, and every square it touches
   * gets marked. It only ever adds: unmarking is a click on the item, so a box can't lose marks.
   * Near the top or bottom edge the gallery scrolls on its own. A press that doesn't move is an
   * ordinary click.
   */
  const live = useRef({ items, layout });
  live.current = { items, layout };
  // Stable (it reads the layout through `live`), so the memoized tiles don't redraw while a box is drawn.
  const startMarquee = useCallback((e: React.PointerEvent, fromId: string | null) => {
    const el = ref.current;
    if (!el) return;
    const s0 = useStore.getState();
    const base = new Set(s0.selection);
    const at = (cx: number, cy: number) => {
      const r = el.getBoundingClientRect();
      return { x: cx - r.left - PAD + el.scrollLeft, y: cy - r.top - PAD + el.scrollTop };
    };
    const start = at(e.clientX, e.clientY);
    let last = { x: e.clientX, y: e.clientY };
    let moved = false;
    let raf = 0;
    const update = () => {
      const p = at(last.x, last.y);
      const box = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
      setMarquee(box);
      const { items: its, layout: lay } = live.current;
      const next = new Set(base);
      lay.pos.forEach((q, i) => {
        if (q.x > box.x + box.w || q.x + q.w < box.x || q.y > box.y + box.h || q.y + q.h < box.y) return;
        next.add(its[i].id);
      });
      const st = useStore.getState();
      if (fromId && fromId !== st.focusId) mouseFocus.current = true;
      st.select([...next], fromId ?? st.focusId, fromId ?? st.anchor);
    };
    const tick = () => {
      raf = 0;
      if (!moved) return;
      const r = el.getBoundingClientRect();
      const edge = 48;
      const dy = last.y < r.top + edge ? -(r.top + edge - last.y) : last.y > r.bottom - edge ? last.y - (r.bottom - edge) : 0;
      if (dy) {
        el.scrollTop += Math.max(-30, Math.min(30, dy / 2));
        update();
        raf = requestAnimationFrame(tick);
      }
    };
    const move = (ev: PointerEvent) => {
      last = { x: ev.clientX, y: ev.clientY };
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 6) return;
      moved = true;
      update();
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const up = () => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      cancelAnimationFrame(raf);
      setMarquee(null);
      if (moved) {
        // The press ended a box, not a click: the click that follows must not toggle a square.
        const stop = (ev: Event) => ev.stopPropagation();
        window.addEventListener("click", stop, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("click", stop, true), 0);
      }
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
  }, []);
  const boxSelect = selectMode && (square || list);

  if (!items.length) return null;

  return (
    <div
      className={`mosaic ${hidden ? "under" : ""} ${square ? "grid" : ""} ${whole ? "whole" : ""} ${list ? "list dense" : ""} ${list && fixedName ? "fixed-name" : ""} ${selectMode ? "select-mode" : ""}`}
      ref={ref}
      aria-hidden={hidden || undefined}
      style={{ "--tile-radius": `${radius}px` } as React.CSSProperties}
      onScroll={onScroll}
      onMouseDown={(e) => {
        const empty = e.target === e.currentTarget || (e.target as HTMLElement).classList.contains("mosaic-inner");
        // In selection mode a click on empty space keeps the marks.
        if (empty && !useStore.getState().selectMode) useStore.getState().select([], null, null);
      }}
      onPointerDown={(e) => {
        const empty = e.target === e.currentTarget || (e.target as HTMLElement).classList.contains("mosaic-inner");
        if (boxSelect && empty && e.button === 0) startMarquee(e, null);
      }}
    >
      <div className="mosaic-inner" style={{ height: layout.total + PAD * 2 }}>
        {list && <ListHead width={width} stuck={view.top > PAD} />}
        {visible.map((i) => {
          const it = items[i];
          const p = layout.pos[i];
          if (list)
            return (
              <ListRow
                key={it.id}
                item={it}
                pos={p}
                lib={lib}
                selected={selected.has(it.id)}
                focused={focusId === it.id}
                onClick={onTileClick}
                onOpen={onOpen}
                selectMode={selectMode}
                onPress={boxSelect ? startMarquee : undefined}
              />
            );
          // Only tiles actually on screen play; the ones in the overscan margin show their thumbnail.
          const onScreen = p.y + p.h + PAD >= view.top - 80 && p.y + PAD <= view.top + view.h + 80;
          return (
            <Tile
              onScreen={onScreen && !hidden}
              key={it.id}
              item={it}
              pos={layout.pos[i]}
              lib={lib}
              playback={playback}
              selected={selected.has(it.id)}
              focused={focusId === it.id}
              thumbVersion={thumbVersion}
              onClick={onTileClick}
              onOpen={onOpen}
              info={info}
              square={square}
              selectMode={selectMode}
              onPress={boxSelect ? startMarquee : undefined}
            />
          );
        })}
        {marquee && (
          <div className="marquee" style={{ transform: `translate(${marquee.x + PAD}px, ${marquee.y + PAD}px)`, width: marquee.w, height: marquee.h }} />
        )}
      </div>
    </div>
  );
}

/**
 * After a press on a tile: once the pointer has moved a few pixels with the button held, the
 * press becomes a drag of the item (with the rest of the selection, if it is selected). Watched
 * on the whole window, so a quick flick that leaves the tile at once still starts the drag.
 */
export function watchDrag(id: string, x: number, y: number) {
  const move = (e: PointerEvent) => {
    if (!(e.buttons & 1)) return stop();
    if (Math.hypot(e.clientX - x, e.clientY - y) <= 8) return;
    stop();
    const s = useStore.getState();
    // In selection mode dragging never changes the marks: a marked item takes the others along,
    // an unmarked one goes alone.
    if (!s.selectMode && !s.selection.includes(id)) s.select([id], id, id);
    dragItems(targetIds(id), e.clientX, e.clientY);
  };
  const stop = () => {
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", stop, true);
  };
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", stop, true);
}
interface TileProps {
  onScreen: boolean;
  item: Item;
  pos: Pos;
  lib: LibInfo;
  playback: Playback;
  selected: boolean;
  focused: boolean;
  thumbVersion: number;
  onClick: (e: React.MouseEvent, id: string) => void;
  onOpen: (id: string) => void;
  /** Grid caption: 0 none, 1 name, 2 name and details. */
  info: number;
  /** In the grid (squares), not the mosaic. */
  square: boolean;
  /** Selection mode: every tile shows a check circle. */
  selectMode: boolean;
  /** Pressing the tile starts a selection box instead of a drag (selection mode, grid). */
  onPress?: (e: React.PointerEvent, id: string) => void;
}

const Tile = memo(function Tile({ onScreen, item, pos, lib, playback, selected, focused, thumbVersion, onClick, onOpen, info, square, selectMode, onPress }: TileProps) {
  // Tagging: the AI's chance that this picture fits the open tag.
  const taggingTag = useStore((s) => (s.source.kind === "tagging" ? s.source.tag : null));
  const chance = useAi((s) => (taggingTag && s.rank?.tag === taggingTag ? s.rank.scores.get(item.id) : undefined));
  const pinned = useStore((s) => {
    const place = pinPlace(s.source);
    return !!place && item.pins?.[place] !== undefined;
  });
  const [hover, setHover] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [thumbVersion]);

  const thumb = thumbUrl(lib, item, item.media?.phash ?? 0);
  const shownThumb = useThumbSrc(thumb);
  const animated = (item.kind === "video" || item.kind === "gif") && onScreen && (playback === "always" || hover);
  const label = labelColor(item.label);

  let content: React.ReactNode;
  if (item.kind === "text") {
    // In the mosaic the card is as tall as its text (no fade), unless it was cut at the tallest size.
    const fit = !square && pos.h < pos.w * 3 - 1;
    content = (
      <div className={`tile-text ${fit ? "fit" : ""}`}>
        <p>{(item.text ?? "").slice(0, TEXT_PREVIEW) || t("Empty text")}</p>
      </div>
    );
  } else if (animated && item.kind === "video") {
    content = <TileVideo src={originalUrl(lib, item)} poster={thumb ? thumbSrc(thumb) : undefined} />;
  } else if (animated && item.kind === "gif") {
    content = <img src={thumbSrc(originalUrl(lib, item))} draggable={false} alt="" />;
  } else if (shownThumb && !failed) {
    content = <img src={shownThumb} draggable={false} alt="" onError={() => setFailed(true)} />;
  } else if (item.kind === "link") {
    content = <LinkCard item={item} />;
  } else if (item.kind === "pdf") {
    const m = item.media;
    content = (
      <div className="tile-placeholder tile-doc">
        {m?.locked ? <Lock size={24} /> : m?.broken || m?.error ? <Warning size={24} /> : item.hasMedia ? <FilePdf size={26} /> : <div className="spinner" />}
        <span>{m?.locked ? t("Protected PDF") : m?.broken || m?.error ? t("Unreadable PDF") : "PDF"}</span>
      </div>
    );
  } else {
    content = (
      <div className="tile-placeholder">
        {item.hasMedia && !item.media?.error ? <div className="spinner" /> : <ImageOff size={22} />}
        <span>{item.ext.toUpperCase()}</span>
      </div>
    );
  }

  return (
    <div
      className={`tile ${selected ? "selected" : ""} ${focused ? "focused" : ""} ${info ? "with-info" : ""}`}
      data-id={item.id}
      style={{ transform: `translate(${pos.x + PAD}px, ${pos.y + PAD}px)`, width: pos.w, height: pos.h }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        if (onPress) onPress(e, item.id);
        else watchDrag(item.id, e.clientX, e.clientY);
      }}
      onClick={(e) => onClick(e, item.id)}
      onDoubleClick={() => onOpen(item.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        const s = useStore.getState();
        // In selection mode the menu acts on the clicked item alone (if unmarked) without touching the marks.
        if (!s.selectMode && !s.selection.includes(item.id)) s.select([item.id], item.id, item.id);
        itemMenu(e.clientX, e.clientY, item.id);
      }}
    >
      <div className="tile-media" style={info ? { height: pos.w } : undefined}>
      {content}
      {selectMode && (
        <span className={`tile-check ${selected ? "on" : ""}`}>{selected && <CheckCircle size={22} weight="fill" />}</span>
      )}
      <div className="tile-badges">
        {item.kind === "video" && (
          <span className="badge">
            <Play size={10} fill="currentColor" /> {formatDuration(item.duration ?? item.media?.dur)}
          </span>
        )}
        {item.kind === "gif" && <span className="badge">GIF</span>}
        {item.kind === "pdf" && (
          <span className="badge">
            {item.media?.locked ? <Lock size={10} /> : <FilePdf size={10} />} PDF
          </span>
        )}
        {/* The number of pages has a badge of its own, left out where the picture is narrow. */}
        {item.kind === "pdf" && item.media?.pages ? <span className="badge badge-pages">{tn(item.media.pages, "1 page", "{n} pages")}</span> : null}
        {item.kind === "link" && item.media?.thumb && (
          <span className="badge badge-site">
            {item.media?.icon ? <img src={item.media.icon} alt="" /> : <Globe size={10} />} {item.media?.site || hostOf(item.sourceUrl)}
          </span>
        )}
        {item.kind === "youtube" && (
          <span className="badge">
            <Play size={10} fill="currentColor" /> YouTube
          </span>
        )}
      </div>
      <div className="tile-marks">
        {chance !== undefined && (
          <span className="mark chance" title={t("How likely the AI thinks this picture fits the tag")}>
            {Math.round(chance * 100)}%
          </span>
        )}
        {pinned && (
          <span className="mark pin" title={t("Pinned to the top")}>
            <Pin size={12} weight="fill" />
          </span>
        )}
        {item.flag === 1 && (
          <span className="mark fav" title={t("Favorite")}>
            <Heart size={12} fill="currentColor" />
          </span>
        )}
        {label && <span className="mark dot" style={{ background: label }} />}
      </div>
      {item.rating > 0 && !info && (
        <div className="tile-stars">
          {Array.from({ length: item.rating }, (_, i) => (
            <StarIcon key={i} filled size={11} />
          ))}
        </div>
      )}
      {!info && <div className="tile-name">{item.name}</div>}
      </div>
      {info > 0 && <Caption item={item} level={info} />}
    </div>
  );
});

/** A link without a picture: its site's icon, its title and the site. */
function LinkCard({ item }: { item: Item }) {
  const m = item.media;
  return (
    <div className="tile-link">
      <div className="tile-link-site">
        {m?.icon ? <img src={m.icon} alt="" /> : <Globe size={13} />}
        <span>{m?.site || hostOf(item.sourceUrl)}</span>
      </div>
      <p className="tile-link-title">{item.name}</p>
      {m?.desc && <p className="tile-link-desc">{m.desc}</p>}
      {m?.linkError && (
        <span className="tile-link-error">
          <Warning size={11} /> {t("Page not reached")}
        </span>
      )}
    </div>
  );
}

/** "12 Mar", or "12 Mar 2024" in another year. */
export function shortDate(ms: number) {
  const d = new Date(ms);
  const opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
  return d.toLocaleDateString(locale(), opts);
}

/**
 * What the grid shows under a square, more as the squares get wider:
 * 1 (small): name · dimensions · stars and tag count
 * 2 (medium): name · type, dimensions, file size · stars and tag count
 * 3 (large): name · type, dimensions, aspect ratio, file size · stars and date added · the tags
 */
function Caption({ item, level }: { item: Item; level: number }) {
  const [w, h] = dims(item);
  // A PDF counts pages; a link has no size of its own.
  const size =
    item.kind === "pdf"
      ? item.media?.pages
        ? tn(item.media.pages, "1 page", "{n} pages")
        : null
      : item.kind === "link"
        ? null
        : w > 0 && h > 0
          ? `${w}×${h}`
          : null;
  const stars = (
    <span className="cap-stars">
      {Array.from({ length: 5 }, (_, i) => (
        <StarIcon key={i} filled={i < item.rating} size={10} />
      ))}
    </span>
  );
  return (
    <div className="tile-caption">
      <div className="cap-name" title={`${item.name}.${item.ext}`}>
        {item.name}
      </div>
      <div className="cap-meta">
        {level > 1 && (
          <span className="cap-ext">
            {item.kind === "youtube" ? "YouTube" : item.kind === "link" ? item.media?.site || hostOf(item.sourceUrl) : item.ext.toUpperCase()}
          </span>
        )}
        {size && <span>{size}</span>}
        {level > 2 && size && item.kind !== "pdf" && <span className="cap-dim">{aspectLabel(w, h)}</span>}
        {level > 1 && <span className="cap-size">{formatBytes(item.size)}</span>}
      </div>
      <div className="cap-meta">
        {stars}
        {level > 2 ? (
          <span className="cap-right" title={t("Date added")}>
            {shortDate(item.importedAt)}
          </span>
        ) : (
          item.tags.length > 0 && (
            <span className="cap-right" title={item.tags.map(tagName).join(", ")}>
              <Tag size={10} /> {item.tags.length}
            </span>
          )
        )}
      </div>
      {level > 2 && (
        <div className="cap-tags" title={item.tags.map(tagName).join(", ")}>
          {item.tags.length ? (
            item.tags.map((tag) => {
              const hex = tagHex(tag);
              return (
                <span key={tag} className={`cap-tag ${hex ? "colored" : ""}`} style={hex ? ({ "--tag-color": hex } as React.CSSProperties) : undefined}>
                  {hex && <i className="tag-dot" />}
                  {tagName(tag)}
                </span>
              );
            })
          ) : (
            <span className="cap-none">{t("No tags")}</span>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * A muted looping video in the mosaic. WebKit sometimes stalls a looping video (above all
 * when the file comes slowly, as from a cloud folder) and never resumes it: a watchdog
 * notices when playback stops moving and starts it again, reloading the file if needed.
 * It also pauses while the window is hidden.
 */
function TileVideo({ src, poster }: { src: string; poster?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    let last = -1;
    let stuck = 0;
    const play = () => {
      if (!document.hidden) v.play().catch(() => {});
    };
    const tick = setInterval(() => {
      if (document.hidden) return;
      if (v.paused || v.ended) return play();
      stuck = v.currentTime === last ? stuck + 1 : 0;
      last = v.currentTime;
      if (stuck === 2) {
        // Nudge: seeking to the same place unsticks most stalls.
        v.currentTime = v.currentTime;
        play();
      } else if (stuck >= 4) {
        stuck = 0;
        const t = v.currentTime;
        v.load();
        v.currentTime = t;
        play();
      }
    }, 1500);
    const onVis = () => (document.hidden ? v.pause() : play());
    document.addEventListener("visibilitychange", onVis);
    // A loop that reaches the end without looping (seen with some files) starts over.
    const onEnded = () => {
      v.currentTime = 0;
      play();
    };
    v.addEventListener("ended", onEnded);
    return () => {
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVis);
      v.removeEventListener("ended", onEnded);
      // Release the decoder and stop the download right away.
      v.pause();
      v.removeAttribute("src");
      v.load();
    };
  }, [src]);
  return <video ref={ref} src={src} poster={poster} muted loop autoPlay playsInline disablePictureInPicture preload="auto" />;
}
