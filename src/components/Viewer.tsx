import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Camera, ChevronLeft, ChevronRight, Minus, Plus } from "../icons";
import { errorText, originalUrl, thumbUrl, type Item } from "../api";
import { dims } from "../filter";
import { useStore } from "../store";
import { useUi } from "../actions";
import { uploadFiles } from "../drop";
import { itemMenu } from "./menus";
import { isSpaceDown, isZoomWheel, onSpace } from "../platform";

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

  const go = (d: number) => {
    if (index < 0) return;
    const next = items[index + d];
    if (next) useStore.getState().select([next.id], next.id, next.id);
  };

  if (!item) {
    return (
      <div className="viewer empty-note">
        <p>Nothing selected.</p>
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
      <div className="viewer-stage" onContextMenu={(e) => (e.preventDefault(), itemMenu(e.clientX, e.clientY, item.id))}>
        {item.kind === "video" ? (
          <>
            <video
              key={item.id}
              ref={videoRef}
              className="viewer-video"
              src={originalUrl(lib, item)}
              poster={thumbUrl(lib, item, item.media?.phash ?? 0) ?? undefined}
              crossOrigin="anonymous"
              controls
              autoPlay
              loop
            />
            <div className="viewer-tools">
              <button className="ghost-btn small" onClick={() => captureFrame(videoRef.current, item)} title="Save the current frame as a new image (C)">
                <Camera size={14} /> Capture frame
              </button>
            </div>
            <FrameKey video={videoRef} item={item} />
          </>
        ) : (
          <ZoomImage key={item.id} item={item} />
        )}
        {index > 0 && (
          <button className="nav-btn left" onClick={() => go(-1)} title="Previous (←)">
            <ChevronLeft size={22} />
          </button>
        )}
        {index >= 0 && index < items.length - 1 && (
          <button className="nav-btn right" onClick={() => go(1)} title="Next (→)">
            <ChevronRight size={22} />
          </button>
        )}
      </div>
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
    st.toast("The video is not ready yet", "info");
    return;
  }
  try {
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")!.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
    if (!blob) throw new Error("Could not read the frame");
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
    if (r.imported.length) st.toast(`Frame at ${timeLabel(video.currentTime).replace(/s\d+$/, "s")} saved`, "ok");
    st.reload();
  } catch (e) {
    st.toast(`Could not capture the frame: ${errorText(e)}`, "error");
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
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => onSpace(setSpace), []);

  const [nw, nh] = nat[0] && nat[1] ? nat : [1600, 1200];
  const fit = Math.min((box.w - 48) / nw, (box.h - 48) / nh, 1);
  const scale = zoom ?? fit;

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

  const thumb = thumbUrl(lib, item, item.media?.phash ?? 0);
  const style = {
    width: nw * scale,
    height: nh * scale,
    transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px))`,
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
      className={`zoom-stage ${pannable ? "pannable" : ""} ${space && pannable ? "space" : ""}`}
      onDoubleClick={() => (zoom === null ? zoomAt(1 > fit ? 1 : fit * 2) : setZoom(null))}
      onPointerDown={(e) => {
        // Drag (or hold Space and drag) to look around an image larger than the window.
        if (!pannable || e.button !== 0) return;
        drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d) setPan(clamp({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y }));
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      {thumb && !loaded && <img className="zoom-img blur" src={thumb} style={style} alt="" draggable={false} />}
      <img
        className="zoom-img"
        src={originalUrl(lib, item)}
        style={{ ...style, opacity: loaded ? 1 : 0 }}
        alt=""
        draggable={false}
        onLoad={(e) => {
          const im = e.currentTarget;
          if (im.naturalWidth && im.naturalHeight) setNat([im.naturalWidth, im.naturalHeight]);
          setLoaded(true);
        }}
      />
      <div className="zoom-bar" onDoubleClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
        <button className={zoom === null ? "on" : ""} onClick={() => setZoom(null)} title="Fit to window (Z)">
          Fit
        </button>
        <button className={zoom !== null && Math.abs(scale - 1) < 1e-3 ? "on" : ""} onClick={() => zoomAt(1)} title="Actual size (Z)">
          100%
        </button>
        <span className="zoom-sep" />
        <button onClick={() => step(-1)} title="Zoom out (−)">
          <Minus size={13} />
        </button>
        {editing !== null ? (
          <input
            className="zoom-input"
            autoFocus
            value={editing}
            onChange={(e) => setEditing(e.target.value)}
            onBlur={commitPct}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitPct();
              if (e.key === "Escape") setEditing(null);
              e.stopPropagation();
            }}
          />
        ) : (
          <button className="zoom-pct" onClick={() => setEditing(String(pct))} title="Type a zoom level">
            {pct}%
          </button>
        )}
        <button onClick={() => step(1)} title="Zoom in (+)">
          <Plus size={13} />
        </button>
      </div>
    </div>
  );
}
