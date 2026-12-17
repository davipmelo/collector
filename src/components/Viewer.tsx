import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActualSize, Camera, ChevronLeft, ChevronRight, FitPage, Focus, Minus, Pause, Play, Plus, SpeakerHigh, SpeakerLow, SpeakerX } from "../icons";
import { errorText, originalUrl, thumbUrl, youtubeId, type Item } from "../api";
import { dims } from "../filter";
import { fitLift, fitScale } from "../fit";
import { useStore } from "../store";
import { textName, useUi } from "../actions";
import { undoGroup } from "../history";
import { uploadFiles } from "../drop";
import { backgroundMenu, itemMenu } from "./menus";
import { isSpaceDown, isZoomWheel, onSpace } from "../platform";
import { originalSrc, preloadOriginals, thumbSrc } from "../thumbCache";
import { t } from "../i18n";
import { PdfView } from "./PdfView";
import { LinkView } from "./LinkView";

function isTyping(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
}

export function Viewer({ items }: { items: Item[] }) {
  const focusId = useStore((s) => s.focusId);
  const lib = useStore((s) => s.lib)!;
  const all = useStore((s) => s.items);
  const videoRef = useRef<HTMLVideoElement>(null);
  const index = items.findIndex((i) => i.id === focusId);
  const item = index >= 0 ? items[index] : all.find((i) => i.id === focusId);

  // Load the neighbours' full-size images ahead, so moving with ←/→ or A/D shows them at once.
  useEffect(() => {
    if (index < 0) return;
    const near = [items[index + 1], items[index - 1], items[index + 2], items[index - 2]].filter(
      (it): it is Item => !!it && it.kind === "image",
    );
    const t = setTimeout(() => preloadOriginals(near.map((it) => originalUrl(lib, it))), 150);
    return () => clearTimeout(t);
  }, [index, items, lib]);

  const go = (d: number) => {
    if (index < 0) return;
    const next = items[index + d];
    if (next) useStore.getState().select([next.id], next.id, next.id);
  };

  if (!item) {
    return (
      <div className="viewer empty-note">
        <p>{t("Nothing selected.")}</p>
      </div>
    );
  }

  return (
    <div className="viewer">
      <div className="viewer-top">
        <div className="viewer-title">
          <span className="name">{item.name}</span>
          {index >= 0 && (
            <span className="count">
              {index + 1} / {items.length}
            </span>
          )}
        </div>
      </div>
      <div
        className="viewer-stage"
        onContextMenu={(e) => {
          e.preventDefault();
          // Text picked in a PDF: a menu to copy it.
          const picked = window.getSelection();
          const text = picked && !picked.isCollapsed ? picked.toString() : "";
          if (text && (e.target as HTMLElement).closest(".pdf-view")) {
            useUi.getState().openMenu(e.clientX, e.clientY, [
              { label: t("Copy Text"), onClick: () => navigator.clipboard.writeText(text) },
            ]);
            return;
          }
          // On the picture: the item's menu. Around it: the same menu as the mosaic's background.
          const onMedia = (e.target as HTMLElement).closest(".zoom-img, .viewer-video, .pdf-page, .link-card");
          if (onMedia) itemMenu(e.clientX, e.clientY, item.id);
          else backgroundMenu(e.clientX, e.clientY);
        }}
      >
        {item.kind === "youtube" ? (
          <YouTubePlayer key={item.id} item={item} />
        ) : item.kind === "pdf" ? (
          <PdfView key={item.id} item={item} />
        ) : item.kind === "link" ? (
          <LinkView key={item.id} item={item} />
        ) : item.kind === "text" ? (
          <TextView key={item.id} item={item} />
        ) : item.kind === "video" ? (
          <>
            {/* Our own controls: WebKit's built-in volume slider froze the page for ~200 ms while dragged. */}
            <video
              key={item.id}
              ref={videoRef}
              className="viewer-video"
              src={originalUrl(lib, item)}
              poster={(() => {
                const t = thumbUrl(lib, item, item.media?.phash ?? 0);
                return t ? thumbSrc(t) : undefined;
              })()}
              crossOrigin="anonymous"
              autoPlay
              loop
              playsInline
              onClick={() => {
                const v = videoRef.current;
                if (v) v.paused ? v.play().catch(() => {}) : v.pause();
              }}
            />
            <VideoBar key={`bar-${item.id}`} video={videoRef} onCapture={() => captureFrame(videoRef.current, item)} />
            <FrameKey video={videoRef} item={item} />
          </>
        ) : (
          <ZoomImage key={item.id} item={item} />
        )}
        {index > 0 && (
          <button className="nav-btn left" onClick={() => go(-1)} title={t("Previous (← or A)")}>
            <ChevronLeft size={22} />
          </button>
        )}
        {index >= 0 && index < items.length - 1 && (
          <button className="nav-btn right" onClick={() => go(1)} title={t("Next (→ or D)")}>
            <ChevronRight size={22} />
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * A YouTube item plays in YouTube's own player (needs the internet; nothing is downloaded).
 * The privacy-enhanced address keeps YouTube from setting cookies until the video plays.
 */
function YouTubePlayer({ item }: { item: Item }) {
  const id = youtubeId(item);
  if (!id) return <div className="viewer-note">{t("This YouTube link can't be played.")}</div>;
  const src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&playsinline=1`;
  return (
    <div className="viewer-youtube">
      <iframe
        src={src}
        title={item.name}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
    </div>
  );
}

/** A text item, large and editable. Saved as you type (after a short pause) and when leaving. */
function TextView({ item }: { item: Item }) {
  const [value, setValue] = useState(item.text ?? "");
  const saved = useRef(item.text ?? "");
  const pending = useRef<number | undefined>(undefined);
  const save = (v: string) => {
    clearTimeout(pending.current);
    if (v === saved.current) return;
    const before = saved.current;
    saved.current = v;
    const st = useStore.getState();
    // The name follows the first line, as long as it was the automatic one (not renamed by hand).
    const cur = st.items.find((i) => i.id === item.id)?.name ?? item.name;
    const rename = cur === textName(before) && textName(v) !== cur;
    undoGroup(t("edit text"), async () => {
      await st.change([item.id], "text", v);
      if (rename) await st.change([item.id], "name", textName(v));
    });
  };
  // Changes from another computer (or undo) show up unless the text is being edited here.
  useEffect(() => {
    if (document.activeElement?.classList.contains("viewer-text-area")) return;
    saved.current = item.text ?? "";
    setValue(item.text ?? "");
  }, [item.text]);
  useEffect(() => () => clearTimeout(pending.current), []);
  return (
    <div className="viewer-text">
      <textarea
        className="viewer-text-area"
        value={value}
        placeholder={t("Write something…")}
        spellCheck={false}
        autoFocus={!item.text}
        onChange={(e) => {
          const v = e.target.value;
          setValue(v);
          clearTimeout(pending.current);
          pending.current = window.setTimeout(() => save(v), 800);
        }}
        onBlur={() => save(value)}
        onKeyDown={(e) => {
          // Esc leaves the text (and then the single view, as usual); arrows move the cursor.
          if (e.key === "Escape") (e.target as HTMLTextAreaElement).blur();
          e.stopPropagation();
        }}
      />
    </div>
  );
}

/** C captures the current video frame; Space plays/pauses. */
function FrameKey({ video, item }: { video: React.RefObject<HTMLVideoElement | null>; item: Item }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || useUi.getState().prompt) return;
      if (e.key.toLowerCase() === "c") {
        e.preventDefault();
        captureFrame(video.current, item);
      } else if (e.key === " " && !e.repeat && video.current) {
        // Space plays and pauses (it no longer switches views).
        const v = video.current;
        if (v.paused) v.play().catch(() => {});
        else v.pause();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [video, item]);
  return null;
}

const VOLUME_KEY = "collector.volume";

function loadVolume(): { volume: number; muted: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(VOLUME_KEY) ?? "null");
    if (v && typeof v.volume === "number") return { volume: Math.min(1, Math.max(0, v.volume)), muted: !!v.muted };
  } catch {
    /* default */
  }
  return { volume: 1, muted: false };
}

function clock(t: number) {
  if (!isFinite(t)) return "0:00";
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Play/pause, position, volume and full screen for the single view's video. Volume and mute
 * are remembered between videos. Only this bar re-renders as the video plays.
 */
function VideoBar({ video, onCapture }: { video: React.RefObject<HTMLVideoElement | null>; onCapture: () => void }) {
  const [paused, setPaused] = useState(false);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  // The level is remembered; whether it starts muted is a setting.
  const [vol, setVol] = useState(() => ({ volume: loadVolume().volume, muted: !useStore.getState().prefs.videoSound }));
  const seeking = useRef(false);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.volume = vol.volume;
    v.muted = vol.muted;
    const sync = () => {
      setPaused(v.paused);
      setDur(v.duration || 0);
      if (!seeking.current) setTime(v.currentTime);
    };
    const evs = ["play", "pause", "timeupdate", "durationchange", "loadedmetadata", "seeked"];
    evs.forEach((e) => v.addEventListener(e, sync));
    sync();
    // "timeupdate" comes only about 4 times a second, so the bar moved in jumps. While the
    // video plays, follow it on every screen frame instead.
    let raf = 0;
    const tick = () => {
      if (!seeking.current) setTime(v.currentTime);
      raf = v.paused || v.ended ? 0 : requestAnimationFrame(tick);
    };
    const start = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    v.addEventListener("playing", start);
    v.addEventListener("play", start);
    if (!v.paused) start();
    return () => {
      evs.forEach((e) => v.removeEventListener(e, sync));
      v.removeEventListener("playing", start);
      v.removeEventListener("play", start);
      cancelAnimationFrame(raf);
    };
  }, [video]); // eslint-disable-line react-hooks/exhaustive-deps

  const setVolume = (next: { volume: number; muted: boolean }) => {
    setVol(next);
    localStorage.setItem(VOLUME_KEY, JSON.stringify(next));
    const v = video.current;
    if (v) {
      v.volume = next.volume;
      v.muted = next.muted;
    }
  };
  const v = video.current;
  const silent = vol.muted || vol.volume === 0;
  const VolIcon = silent ? SpeakerX : vol.volume < 0.5 ? SpeakerLow : SpeakerHigh;

  return (
    <div className="vbar" onDoubleClick={(e) => e.stopPropagation()}>
      <button className="vbar-btn" title={paused ? t("Play (Space)") : t("Pause (Space)")} onClick={() => v && (v.paused ? v.play().catch(() => {}) : v.pause())}>
        {paused ? <Play size={15} fill="currentColor" /> : <Pause size={15} fill="currentColor" />}
      </button>
      <span className="vbar-time">{clock(time)}</span>
      <input
        className="vbar-seek"
        type="range"
        min={0}
        max={dur || 1}
        step={0.01}
        value={Math.min(time, dur || 1)}
        style={{ "--p": `${dur ? (time / dur) * 100 : 0}%` } as React.CSSProperties}
        onPointerDown={() => (seeking.current = true)}
        onPointerUp={() => (seeking.current = false)}
        onChange={(e) => {
          const t = Number(e.target.value);
          setTime(t);
          if (v) v.currentTime = t;
        }}
      />
      <span className="vbar-time">{clock(dur)}</span>
      <button
        className="vbar-btn"
        title={silent ? t("Unmute") : t("Mute")}
        onClick={() => setVolume({ volume: vol.volume || 1, muted: !silent })}
      >
        <VolIcon size={16} />
      </button>
      <input
        className="vbar-vol"
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={vol.muted ? 0 : vol.volume}
        style={{ "--p": `${(vol.muted ? 0 : vol.volume) * 100}%` } as React.CSSProperties}
        onChange={(e) => setVolume({ volume: Number(e.target.value), muted: false })}
        title={t("Volume")}
      />
      <button className="vbar-btn" title={t("Capture frame: save it as a new image (C)")} onClick={onCapture}>
        <Camera size={16} />
      </button>
      <button
        className="vbar-btn"
        title={t("Full screen")}
        onClick={() => {
          const el = v as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
          if (!el) return;
          if (el.requestFullscreen) el.requestFullscreen().catch(() => el.webkitEnterFullscreen?.());
          else el.webkitEnterFullscreen?.();
        }}
      >
        <Focus size={15} />
      </button>
    </div>
  );
}

function timeLabel(t: number) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const ms = Math.floor((t % 1) * 1000);
  return `${m}m${String(s).padStart(2, "0")}s${String(ms).padStart(3, "0")}`;
}

/** Save the video's current frame, at the video's full resolution, as a new PNG item. */
async function captureFrame(video: HTMLVideoElement | null, item: Item) {
  const st = useStore.getState();
  if (!video || !video.videoWidth) {
    st.toast(t("The video is not ready yet"), "info");
    return;
  }
  try {
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")!.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
    if (!blob) throw new Error(t("Could not read the frame"));
    useStore.setState({ progress: { done: 0, total: 0 } });
    const r = await uploadFiles(
      [
        {
          blob,
          name: `${item.name} – frame ${timeLabel(video.currentTime)}.png`,
          modified: Date.now(),
          createdFrom: "frame",
          sourceUrl: item.sourceUrl,
          folders: item.folders,
        },
      ],
      null,
    );
    // Same tags as the video.
    for (const t of item.tags) await st.change(r.imported, `tag:${t}`, true);
    if (r.imported.length) st.toast(t("Frame at {time} saved", { time: timeLabel(video.currentTime).replace(/s\d+$/, "s") }), "ok");
    st.reload();
  } catch (e) {
    st.toast(t("Could not capture the frame: {e}", { e: errorText(e) }), "error");
  } finally {
    useStore.setState({ progress: null });
  }
}

const STEPS = [0.05, 0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.5, 2, 3, 4, 6, 8];

function ZoomImage({ item }: { item: Item }) {
  const lib = useStore((s) => s.lib)!;
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 1, h: 1 });
  const [nat, setNat] = useState<[number, number]>(() => dims(item));
  const [zoom, setZoom] = useState<number | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [space, setSpace] = useState(isSpaceDown());
  // Alt (⌘ on macOS) held: dragging zooms.
  const [zoomKey, setZoomKey] = useState(false);
  /** Dragging moves an image larger than the window (Space + drag too); Alt/⌘ + drag zooms around the point clicked. */
  const drag = useRef<
    | { mode: "pan"; x: number; y: number; px: number; py: number }
    | { mode: "zoom"; x: number; y: number; s0: number; ux: number; uy: number; ox: number; oy: number }
    | null
  >(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => onSpace(setSpace), []);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      setZoomKey(isZoomWheel(e));
      // Alt alone would otherwise move the focus to the window menu on Windows.
      if (e.type === "keydown" && e.key === "Alt") e.preventDefault();
    };
    const off = () => setZoomKey(false);
    window.addEventListener("keydown", on);
    window.addEventListener("keyup", on);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("keydown", on);
      window.removeEventListener("keyup", on);
      window.removeEventListener("blur", off);
    };
  }, []);

  const [nw, nh] = nat[0] && nat[1] ? nat : [1600, 1200];
  // Focus mode hides the bar, so the image has the whole height there.
  const bar = !useStore((s) => s.focusMode);
  const fit = fitScale(box.w, box.h, nw, nh, bar);
  const scale = zoom ?? fit;
  const lift = (sc: number) => fitLift(box.h, nh * sc, bar);

  // The image stays centered: it can only be moved where it is larger than the stage,
  // and never so far that a gap opens between its edge and the stage's.
  const clamp = (p: { x: number; y: number }, sc = scale) => {
    const mx = Math.max(0, (nw * sc - box.w) / 2);
    const my = Math.max(0, (nh * sc - box.h) / 2);
    return { x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)) };
  };
  const pannable = nw * scale > box.w + 0.5 || nh * scale > box.h + 0.5;

  useEffect(() => {
    if (zoom === null) setPan({ x: 0, y: 0 });
    else setPan((p) => clamp(p));
  }, [zoom, box.w, box.h, nw, nh]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Zoom around the center of what is on screen. */
  const zoomAt = (next: number) => {
    next = Math.min(8, Math.max(Math.min(fit, 0.05), next));
    const k = next / scale;
    setPan((p) => clamp({ x: p.x * k, y: p.y * k }, next));
    setZoom(Math.abs(next - fit) < 1e-6 ? null : next);
  };
  const step = (dir: 1 | -1) => {
    const next = dir > 0 ? STEPS.find((s) => s > scale + 1e-3) : [...STEPS].reverse().find((s) => s < scale - 1e-3);
    zoomAt(next ?? scale);
  };
  const toggle = () => (zoom === null ? zoomAt(1) : setZoom(null));

  // Z: fit ↔ 100%.  + / −: zoom in and out.
  const keys = useRef({ toggle, step, zoomAt, scale });
  keys.current = { toggle, step, zoomAt, scale };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || useUi.getState().prompt) return;
      if (e.key.toLowerCase() === "z") (e.preventDefault(), keys.current.toggle());
      else if (e.key === "+" || e.key === "=") (e.preventDefault(), keys.current.step(1));
      else if (e.key === "-" || e.key === "_") (e.preventDefault(), keys.current.step(-1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ⌘ + wheel (Alt + wheel on Windows) zooms; the wheel alone does nothing here.
  // A native listener, because React's wheel listener is passive and cannot stop the page zoom/scroll.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!isZoomWheel(e) || !e.deltaY) return;
      const { zoomAt, scale } = keys.current;
      zoomAt(scale * Math.pow(1.0015, -Math.max(-120, Math.min(120, e.deltaY))));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const rawThumb = thumbUrl(lib, item, item.media?.phash ?? 0);
  const thumb = rawThumb ? thumbSrc(rawThumb) : null;
  const full = originalSrc(originalUrl(lib, item));
  const style = {
    width: nw * scale,
    height: nh * scale,
    transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y - lift(scale)}px))`,
  };
  const pct = Math.round(scale * 100);

  const commitPct = () => {
    const v = parseFloat((editing ?? "").replace(",", "."));
    setEditing(null);
    if (v > 0) zoomAt(v / 100);
  };

  return (
    <div
      ref={ref}
      data-fit={zoom === null || undefined}
      className={`zoom-stage ${pannable && !zoomKey ? "space" : ""} ${zoomKey && !space ? "scrub" : ""}`}
      onDoubleClick={(e) => {
        if (isZoomWheel(e) || isSpaceDown()) return;
        if (zoom === null) zoomAt(1 > fit ? 1 : fit * 2);
        else setZoom(null);
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        if (isZoomWheel(e) && !isSpaceDown()) {
          // Alt (⌘ on macOS) and drag: right or up zooms in, left or down zooms out, around the
          // point clicked (u: that point on the image, at scale 1; o: its place from the center).
          const r = e.currentTarget.getBoundingClientRect();
          const ox = e.clientX - r.left - r.width / 2;
          const oy = e.clientY - r.top - r.height / 2;
          drag.current = { mode: "zoom", x: e.clientX, y: e.clientY, s0: scale, ux: (ox - pan.x) / scale, uy: (oy + lift(scale) - pan.y) / scale, ox, oy };
          e.preventDefault();
        } else if (pannable) {
          // Drag to look around an image larger than the window (holding Space works too).
          drag.current = { mode: "pan", x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
          e.preventDefault();
        } else return;
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        if (d.mode === "pan") {
          setPan(clamp({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y }));
          return;
        }
        const delta = e.clientX - d.x - (e.clientY - d.y);
        const next = Math.min(8, Math.max(Math.min(fit, 0.05), d.s0 * Math.exp(delta * 0.006)));
        setPan(clamp({ x: d.ox - d.ux * next, y: d.oy + lift(next) - d.uy * next }, next));
        setZoom(Math.abs(next - fit) < 1e-3 ? null : next);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      {thumb && !loaded && <img className="zoom-img blur" src={thumb} style={style} alt="" draggable={false} />}
      <img
        className="zoom-img"
        src={full}
        style={{ ...style, opacity: loaded ? 1 : 0 }}
        alt=""
        draggable={false}
        onLoad={(e) => {
          const im = e.currentTarget;
          if (im.naturalWidth && im.naturalHeight) setNat([im.naturalWidth, im.naturalHeight]);
          setLoaded(true);
        }}
      />
      {/* The same bar as the PDF's (and the video's), in the same order: − % + │ fit, actual size. */}
      <div className="vbar pdf-bar img-bar" onDoubleClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
        <button className="vbar-btn" onClick={() => step(-1)} title={t("Zoom out (−)")}>
          <Minus size={14} />
        </button>
        {editing !== null ? (
          <input
            className="pdf-page-input img-zoom-input"
            autoFocus
            value={editing}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setEditing(e.target.value)}
            onBlur={commitPct}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitPct();
              if (e.key === "Escape") setEditing(null);
              e.stopPropagation();
            }}
          />
        ) : (
          <button className="pdf-zoom" onClick={() => setEditing(String(pct))} title={t("Type a zoom level")}>
            {pct}%
          </button>
        )}
        <button className="vbar-btn" onClick={() => step(1)} title={t("Zoom in (+)")}>
          <Plus size={14} />
        </button>
        <span className="pdf-bar-sep" />
        <button className={`vbar-btn ${zoom === null ? "on" : ""}`} onClick={() => setZoom(null)} title={t("Fit to window (Z)")}>
          <FitPage size={15} />
        </button>
        <button className={`vbar-btn ${zoom !== null && Math.abs(scale - 1) < 1e-3 ? "on" : ""}`} onClick={() => zoomAt(1)} title={t("Actual size (Z)")}>
          <ActualSize size={15} />
        </button>
      </div>
    </div>
  );
}
