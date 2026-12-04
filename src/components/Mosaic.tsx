import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Heart, ImageOff, Play } from "../icons";
import { originalUrl, thumbUrl, type Item, type LibInfo } from "../api";
import { dims, formatDuration } from "../filter";
import { useStore, type Playback } from "../store";
import { dragOut, targetIds } from "../actions";
import { itemMenu } from "./menus";
import { StarIcon, labelColor } from "./common";
import { ZOOM_STEPS } from "./Toolbar";
import { isZoomWheel } from "../platform";
import { thumbSrc, warm } from "../thumbCache";

const PAD = 18;

/** Where each source (folder, tag, All Items…) was scrolled to, so going back lands there. */
const savedScroll = new Map<string, number>();
/** How far around the screen thumbnails are fetched ahead, px. */
const WARM_AHEAD = 3000;

interface Pos {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function Mosaic({ items, hidden = false }: { items: Item[]; hidden?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [view, setView] = useState({ top: 0, h: 800 });
  const zoom = useStore((s) => s.prefs.zoom);
  const GAP = useStore((s) => s.prefs.tileGap);
  const radius = useStore((s) => s.prefs.tileRadius);
  const lib = useStore((s) => s.lib)!;
  const playback = useStore((s) => s.prefs.playback);
  const selection = useStore((s) => s.selection);
  const focusId = useStore((s) => s.focusId);
  const thumbVersion = useStore((s) => s.thumbVersion);
  const selected = useMemo(() => new Set(selection), [selection]);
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

  const layout = useMemo(() => {
    if (width <= 0) return { pos: [] as Pos[], total: 0 };
    const cols = Math.max(1, Math.floor((width + GAP) / (zoom + GAP)));
    const colW = (width - GAP * (cols - 1)) / cols;
    const heights = new Array(cols).fill(0);
    const pos = items.map((it) => {
      const [w, h] = dims(it);
      const ratio = w && h ? Math.min(3, Math.max(0.3, h / w)) : 1;
      const hh = colW * ratio;
      let c = 0;
      for (let i = 1; i < cols; i++) if (heights[i] < heights[c] - 0.5) c = i;
      const p = { x: c * (colW + GAP), y: heights[c], w: colW, h: hh };
      heights[c] += hh + GAP;
      return p;
    });
    return { pos, total: Math.max(0, ...heights) };
  }, [items, width, zoom, GAP]);

  zoomRef.current = { zoom, total: layout.total + PAD * 2 };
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
    if (top < el.scrollTop) el.scrollTo({ top: top - 12 });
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

  // Keep the focused item in view when moving with the keyboard.
  useEffect(revealFocus, [focusId]); // eslint-disable-line react-hooks/exhaustive-deps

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
      if (e.shiftKey && s.anchor && order.includes(s.anchor)) {
        const a = order.indexOf(s.anchor),
          b = order.indexOf(id);
        const range = order.slice(Math.min(a, b), Math.max(a, b) + 1);
        const base = e.ctrlKey || e.metaKey ? s.selection.filter((x) => !range.includes(x)) : [];
        s.select([...base, ...range], id, s.anchor);
      } else if (e.ctrlKey || e.metaKey) {
        const has = s.selection.includes(id);
        const next = has ? s.selection.filter((x) => x !== id) : [...s.selection, id];
        s.select(next, has ? (next[next.length - 1] ?? null) : id, id);
      } else {
        s.select([id], id, id);
      }
    },
    [items],
  );

  const onOpen = useCallback((id: string) => {
    const s = useStore.getState();
    s.select([id], id, id);
    s.setView("single");
  }, []);

  if (!items.length) return null;

  return (
    <div
      className={`mosaic ${hidden ? "under" : ""}`}
      ref={ref}
      aria-hidden={hidden || undefined}
      style={{ "--tile-radius": `${radius}px` } as React.CSSProperties}
      onScroll={onScroll}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains("mosaic-inner"))
          useStore.getState().select([], null, null);
      }}
    >
      <div className="mosaic-inner" style={{ height: layout.total + PAD * 2 }}>
        {visible.map((i) => {
          const it = items[i];
          const p = layout.pos[i];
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
            />
          );
        })}
      </div>
    </div>
  );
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
}

const Tile = memo(function Tile({ onScreen, item, pos, lib, playback, selected, focused, thumbVersion, onClick, onOpen }: TileProps) {
  const [hover, setHover] = useState(false);
  const [failed, setFailed] = useState(false);
  const down = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => setFailed(false), [thumbVersion]);

  const thumb = thumbUrl(lib, item, item.media?.phash ?? 0);
  const animated = item.kind !== "image" && onScreen && (playback === "always" || hover);
  const label = labelColor(item.label);

  let content: React.ReactNode;
  if (animated && item.kind === "video") {
    content = <TileVideo src={originalUrl(lib, item)} poster={thumb ? thumbSrc(thumb) : undefined} />;
  } else if (animated && item.kind === "gif") {
    content = <img src={thumbSrc(originalUrl(lib, item))} draggable={false} alt="" />;
  } else if (thumb && !failed) {
    content = <img src={thumbSrc(thumb)} decoding="async" draggable={false} alt="" onError={() => setFailed(true)} />;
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
      className={`tile ${selected ? "selected" : ""} ${focused ? "focused" : ""}`}
      style={{ transform: `translate(${pos.x + PAD}px, ${pos.y + PAD}px)`, width: pos.w, height: pos.h }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => {
        setHover(false);
        down.current = null;
      }}
      onPointerDown={(e) => {
        if (e.button === 0) down.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        const d = down.current;
        if (!d || !(e.buttons & 1)) return;
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) {
          down.current = null;
          const s = useStore.getState();
          if (!s.selection.includes(item.id)) s.select([item.id], item.id, item.id);
          dragOut(targetIds(item.id));
        }
      }}
      onPointerUp={() => (down.current = null)}
      onClick={(e) => onClick(e, item.id)}
      onDoubleClick={() => onOpen(item.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        const s = useStore.getState();
        if (!s.selection.includes(item.id)) s.select([item.id], item.id, item.id);
        itemMenu(e.clientX, e.clientY, item.id);
      }}
    >
      {content}
      <div className="tile-badges">
        {item.kind === "video" && (
          <span className="badge">
            <Play size={10} fill="currentColor" /> {formatDuration(item.duration ?? item.media?.dur)}
          </span>
        )}
        {item.kind === "gif" && <span className="badge">GIF</span>}
      </div>
      <div className="tile-marks">
        {item.flag === 1 && (
          <span className="mark fav" title="Favorite">
            <Heart size={12} fill="currentColor" />
          </span>
        )}
        {label && <span className="mark dot" style={{ background: label }} />}
      </div>
      {item.rating > 0 && (
        <div className="tile-stars">
          {Array.from({ length: item.rating }, (_, i) => (
            <StarIcon key={i} filled size={11} />
          ))}
        </div>
      )}
      <div className="tile-name">{item.name}</div>
    </div>
  );
});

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
