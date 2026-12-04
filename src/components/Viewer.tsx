import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, LayoutGrid } from "lucide-react";
import { originalUrl, thumbUrl, type Item } from "../api";
import { dims } from "../filter";
import { useStore } from "../store";
import { itemMenu } from "./menus";

export function Viewer({ items }: { items: Item[] }) {
  const focusId = useStore((s) => s.focusId);
  const lib = useStore((s) => s.lib)!;
  const all = useStore((s) => s.items);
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
        <button className="ghost-btn" onClick={() => useStore.getState().setView("mosaic")} title="Back to mosaic (G or Esc)">
          <LayoutGrid size={15} /> Mosaic
        </button>
        <div className="viewer-title">
          <span className="name">{item.name}</span>
          {index >= 0 && (
            <span className="count">
              {index + 1} / {items.length}
            </span>
          )}
        </div>
        <div style={{ width: 96 }} />
      </div>
      <div className="viewer-stage" onContextMenu={(e) => (e.preventDefault(), itemMenu(e.clientX, e.clientY, item.id))}>
        {item.kind === "video" ? (
          <video
            key={item.id}
            className="viewer-video"
            src={originalUrl(lib, item)}
            poster={thumbUrl(lib, item, item.media?.phash ?? 0) ?? undefined}
            controls
            autoPlay
            loop
          />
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

function ZoomImage({ item }: { item: Item }) {
  const lib = useStore((s) => s.lib)!;
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 1, h: 1 });
  const [nat, setNat] = useState<[number, number]>(() => dims(item));
  const [zoom, setZoom] = useState<number | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [loaded, setLoaded] = useState(false);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [nw, nh] = nat[0] && nat[1] ? nat : [1600, 1200];
  const fit = Math.min((box.w - 48) / nw, (box.h - 48) / nh, 1);
  const scale = zoom ?? fit;

  useEffect(() => {
    if (zoom === null) setPan({ x: 0, y: 0 });
  }, [zoom]);

  const zoomAt = (next: number, cx: number, cy: number) => {
    const rect = ref.current!.getBoundingClientRect();
    const mx = cx - rect.left - rect.width / 2;
    const my = cy - rect.top - rect.height / 2;
    const k = next / scale;
    setPan((p) => ({ x: mx - (mx - p.x) * k, y: my - (my - p.y) * k }));
    setZoom(next <= fit + 1e-6 ? null : next);
  };

  const thumb = thumbUrl(lib, item, item.media?.phash ?? 0);
  const style = {
    width: nw * scale,
    height: nh * scale,
    transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px))`,
  };

  return (
    <div
      ref={ref}
      className={`zoom-stage ${zoom !== null ? "zoomed" : ""}`}
      onWheel={(e) => {
        const next = Math.min(8, Math.max(fit * 0.5, scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
        zoomAt(next, e.clientX, e.clientY);
      }}
      onDoubleClick={(e) => (zoom === null ? zoomAt(1 > fit ? 1 : fit * 2, e.clientX, e.clientY) : setZoom(null))}
      onPointerDown={(e) => {
        if (zoom === null || e.button !== 0) return;
        drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d) setPan({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y });
      }}
      onPointerUp={() => (drag.current = null)}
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
      <div className="zoom-level">{Math.round(scale * 100)}%</div>
    </div>
  );
}
