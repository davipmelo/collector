import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronDown, Heart } from "../icons";
import { LABELS } from "../filter";
import { t, tn } from "../i18n";

const STAR = "M12 2.6l2.85 6.07 6.65.8-4.92 4.56 1.3 6.57L12 17.3l-5.88 3.3 1.3-6.57L2.5 9.47l6.65-.8z";

export function StarIcon({ filled, size = 14 }: { filled: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={filled ? "star on" : "star"}>
      <path d={STAR} />
    </svg>
  );
}

export function Stars({
  value,
  onChange,
  size = 16,
}: {
  value: number;
  onChange?: (v: number) => void;
  size?: number;
}) {
  return (
    <div className={`stars ${onChange ? "editable" : ""}`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          tabIndex={onChange ? 0 : -1}
          title={onChange ? tn(n, "1 star (1)", "{n} stars ({n})") : undefined}
          onClick={onChange ? () => onChange(value === n ? 0 : n) : undefined}
        >
          <StarIcon filled={n <= value} size={size} />
        </button>
      ))}
    </div>
  );
}

/** The favorite heart; P marks, U unmarks. */
export function FavoriteToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      className={`fav-toggle ${value ? "on" : ""}`}
      onClick={() => onChange(!value)}
      title={value ? t("Remove from favorites (U)") : t("Add to favorites (P)")}
    >
      <Heart size={16} fill={value ? "currentColor" : undefined} />
      {value ? t("Favorite") : t("Add to favorites")}
    </button>
  );
}

export function LabelPicker({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  return (
    <div className="labels">
      {LABELS.map((l, i) => (
        <button
          key={l.key}
          className={value === l.key ? "on" : ""}
          style={{ ["--c" as string]: l.color }}
          title={`${l.label}${i < 4 ? ` (${i + 6})` : ""}`}
          onClick={() => onChange(value === l.key ? null : l.key)}
        />
      ))}
    </div>
  );
}

export function labelColor(key: string | null) {
  return LABELS.find((l) => l.key === key)?.color;
}

/** Dropdown anchored under its trigger, closed by outside click or Escape. */
export function Popover({
  open,
  onClose,
  children,
  align = "left",
  className = "",
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  align?: "left" | "right";
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      const el = ref.current;
      if (el && !el.contains(e.target as Node) && !el.parentElement?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div ref={ref} className={`popover ${align} ${className}`}>
      {children}
    </div>
  );
}

/** The app icon (a yellow archive box on a dark tile), same drawing as src-tauri/icons/icon-source.svg. */
export function BrandMark({ big }: { big?: boolean }) {
  return (
    <svg className={`brand-mark ${big ? "big" : ""}`} viewBox="64 64 896 896" aria-hidden="true">
      <rect x="64" y="64" width="896" height="896" rx="210" fill="#18181b" />
      <rect x="236" y="262" width="552" height="120" rx="40" style={{ fill: "var(--accent, #ffbb00)" }} />
      <rect x="272" y="410" width="480" height="380" rx="40" style={{ fill: "var(--accent, #ffbb00)" }} />
      <rect x="422" y="500" width="180" height="64" rx="32" fill="#18181b" />
    </svg>
  );
}

/**
 * A slider that snaps to a fixed list of values, with a tick under each one.
 * `value` may be off-list (an old saved setting): the thumb shows the nearest step.
 */
export function StepSlider({
  steps,
  value,
  onChange,
  className = "",
  title,
  format,
}: {
  steps: number[];
  value: number;
  onChange: (v: number) => void;
  className?: string;
  title?: string;
  format?: (v: number) => string;
}) {
  let index = 0;
  steps.forEach((s, i) => {
    if (Math.abs(s - value) < Math.abs(steps[index] - value)) index = i;
  });
  const last = steps.length - 1;
  return (
    <div className={`step-slider ${className}`} title={title}>
      <div className="step-ticks" aria-hidden="true">
        {steps.map((s, i) => (
          <span key={s} style={{ left: `${(i / last) * 100}%` }} />
        ))}
      </div>
      <input
        type="range"
        min={0}
        max={last}
        step={1}
        value={index}
        aria-valuetext={format ? format(steps[index]) : String(steps[index])}
        onChange={(e) => onChange(steps[Number(e.target.value)])}
      />
    </div>
  );
}

/** Pointer position on a slider's track as 0–100. */
function trackAt(el: HTMLElement, clientX: number) {
  const r = el.getBoundingClientRect();
  return Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100));
}

/** Follows the pointer after a press on a slider until it is let go. */
function follow(e: React.PointerEvent, onMove: (clientX: number) => void) {
  const el = e.currentTarget as HTMLElement;
  el.setPointerCapture(e.pointerId);
  const move = (ev: PointerEvent) => onMove(ev.clientX);
  const up = () => {
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
}

/**
 * A slider with two handles that picks a span of 0–100 (the Look filter's brightness and
 * saturation). The track is painted with what the values mean (dark to light…). Pressing a handle
 * moves it; pressing between the handles moves the whole span, keeping its width; pressing
 * outside moves the nearer handle there. Arrow keys move the focused handle.
 */
export function RangeSlider({
  value,
  onChange,
  track,
  label,
}: {
  value: [number, number];
  onChange: (v: [number, number]) => void;
  /** CSS background of the track, or "plain": a dark track where the chosen span is lighter. */
  track: string;
  /** For screen readers: what the span is of. */
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [lo, hi] = value;
  const press = (e: React.PointerEvent) => {
    if (e.button !== 0 || !ref.current) return;
    e.preventDefault();
    const el = ref.current;
    const v = trackAt(el, e.clientX);
    // How close (in %) counts as "on a handle": about the handle's own size.
    const grab = (10 / el.getBoundingClientRect().width) * 100;
    const onLo = Math.abs(v - lo) <= grab,
      onHi = Math.abs(v - hi) <= grab;
    let mode: "lo" | "hi" | "span";
    if (onLo && onHi) mode = v < lo ? "lo" : v > hi ? "hi" : lo === 0 ? "hi" : "lo";
    else if (onLo) mode = "lo";
    else if (onHi) mode = "hi";
    else if (v > lo && v < hi) mode = "span";
    else mode = Math.abs(v - lo) < Math.abs(v - hi) ? "lo" : "hi";
    const start = v;
    const [lo0, hi0] = value;
    const apply = (x: number) => {
      if (mode === "span") {
        const d = Math.max(-lo0, Math.min(100 - hi0, x - start));
        onChange([Math.round(lo0 + d), Math.round(hi0 + d)]);
      } else if (mode === "lo") onChange([Math.round(Math.min(x, hi0)), hi0]);
      else onChange([lo0, Math.round(Math.max(x, lo0))]);
    };
    if (mode !== "span") apply(v);
    el.classList.toggle("moving-span", mode === "span");
    follow(e, (cx) => apply(trackAt(el, cx)));
  };
  const key = (which: 0 | 1) => (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 2;
    const v = value[which];
    let nv: number;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") nv = Math.max(0, v - step);
    else if (e.key === "ArrowRight" || e.key === "ArrowUp") nv = Math.min(100, v + step);
    else return;
    e.preventDefault();
    e.stopPropagation();
    onChange(which === 0 ? [Math.min(nv, hi), hi] : [lo, Math.max(nv, lo)]);
  };
  return (
    <div ref={ref} className={`range-slider ${track === "plain" ? "plain" : ""}`} onPointerDown={press}>
      {track === "plain" ? (
        <>
          <div className="range-track plain" />
          {/* At either end the light part runs on under the track's rounded tip. */}
          <div
            className="range-fill"
            style={{
              left: lo === 0 ? -8 : `${lo}%`,
              width: `calc(${hi - lo}% + ${(lo === 0 ? 8 : 0) + (hi === 100 ? 8 : 0)}px)`,
              borderRadius: `${lo === 0 ? 8 : 0}px ${hi === 100 ? 8 : 0}px ${hi === 100 ? 8 : 0}px ${lo === 0 ? 8 : 0}px`,
            }}
          />
        </>
      ) : (
        <>
          <div className="range-track" style={{ background: track }} />
          <div className="range-out" style={{ left: -8, width: `calc(${lo}% + 8px)`, borderRadius: "8px 0 0 8px" }} />
          <div className="range-out" style={{ left: `${hi}%`, right: -8, borderRadius: "0 8px 8px 0" }} />
        </>
      )}
      <div className="range-span" style={{ left: `${lo}%`, width: `${hi - lo}%` }} />
      {[lo, hi].map((v, i) => (
        <span
          key={i}
          className="range-handle"
          role="slider"
          tabIndex={0}
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={v}
          style={{ left: `${v}%` }}
          onKeyDown={key(i as 0 | 1)}
        />
      ))}
    </div>
  );
}

/**
 * A fluid slider for one value (the Look filter's tolerance and amount), drawn like the span
 * sliders: a track filled up to the value and a round handle. A press anywhere on it jumps there
 * and keeps following the pointer.
 */
export function ValueSlider({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const snap = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step));
  const at = (cx: number) => snap(min + (trackAt(ref.current!, cx) / 100) * (max - min));
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div
      ref={ref}
      className="range-slider single"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        onChange(at(e.clientX));
        follow(e, (cx) => onChange(at(cx)));
      }}
    >
      <div className="range-track plain" />
      <div className="range-fill" style={{ width: `calc(${pct}% + 8px)` }} />
      <span
        className="range-handle"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        style={{ left: `${pct}%` }}
        onKeyDown={(e) => {
          const d = (e.shiftKey ? 10 : 1) * step;
          if (e.key === "ArrowLeft" || e.key === "ArrowDown") onChange(snap(value - d));
          else if (e.key === "ArrowRight" || e.key === "ArrowUp") onChange(snap(value + d));
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      />
    </div>
  );
}

const HUE_TRACK = `linear-gradient(90deg, ${[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360].map((h) => `hsl(${h} 85% 55%)`).join(", ")})`;

/**
 * A color picked by its hue, on a rainbow strip (the Look filter's Color). The band around the
 * handle shows how far the tolerance reaches. Null = no color chosen: a press on the strip picks one.
 */
export function HueSlider({ value, range, onChange }: { value: number | null; range: number; onChange: (hue: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const at = (cx: number) => Math.round((trackAt(ref.current!, cx) / 100) * 360) % 360;
  // The tolerance band, split in two where it wraps past either end of the strip.
  const bands: { left: number; width: number }[] = [];
  if (value !== null) {
    const a = value - range,
      b = value + range;
    const piece = (x: number, y: number) => bands.push({ left: (x / 360) * 100, width: ((y - x) / 360) * 100 });
    if (a < 0) (piece(0, b), piece(360 + a, 360));
    else if (b > 360) (piece(a, 360), piece(0, b - 360));
    else piece(a, b);
  }
  return (
    <div
      ref={ref}
      className={`range-slider hue ${value === null ? "unset" : ""}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        onChange(at(e.clientX));
        follow(e, (cx) => onChange(at(cx)));
      }}
    >
      <div className="range-track" style={{ background: HUE_TRACK }} />
      {bands.map((b, i) => (
        <div key={i} className="hue-band" style={{ left: `${b.left}%`, width: `${b.width}%` }} />
      ))}
      {value !== null && (
        <span
          className="range-handle"
          role="slider"
          tabIndex={0}
          aria-label="Hue"
          aria-valuemin={0}
          aria-valuemax={359}
          aria-valuenow={value}
          style={{ left: `${(value / 360) * 100}%`, background: `hsl(${value} 85% 55%)` }}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 15 : 3;
            if (e.key === "ArrowLeft" || e.key === "ArrowDown") onChange((value - step + 360) % 360);
            else if (e.key === "ArrowRight" || e.key === "ArrowUp") onChange((value + step) % 360);
            else return;
            e.preventDefault();
            e.stopPropagation();
          }}
        />
      )}
    </div>
  );
}

/**
 * Dropdown drawn by the app. The system <select> list ignores the app's theme
 * (it stays light in the dark theme on Windows), so this replaces it.
 */
export function Select<T extends string>({
  value,
  options,
  onChange,
  className = "",
}: {
  value: T;
  /** `group` starts a titled section where it changes; `swatch` shows little color dots. */
  options: { value: T; label: string; group?: string; swatch?: string[] }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  // Room for the list: inside the dialog it sits in (which clips it) or the window. It opens upward when
  // there is more room above, and scrolls when it still doesn't fit.
  const anchor = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ up: boolean; max: number } | null>(null);
  useLayoutEffect(() => {
    const el = anchor.current;
    if (!open || !el) return setFit(null);
    const r = el.getBoundingClientRect();
    const box = el.closest(".modal")?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
    const below = box.bottom - r.bottom - 14;
    const above = r.top - box.top - 14;
    const want = className.includes("tall") ? 420 : 260;
    const up = below < want && above > below;
    setFit({ up, max: Math.max(120, Math.min(want, up ? above : below)) });
  }, [open, className]);
  const current = options.find((o) => o.value === value);
  const dots = (sw?: string[]) =>
    sw && (
      <span className="select-swatch" aria-hidden="true">
        {sw.map((c, i) => (
          <i key={i} style={{ background: c }} />
        ))}
      </span>
    );
  return (
    <div
      ref={anchor}
      className={`pop-anchor select ${className} ${fit?.up ? "up" : ""}`}
      style={fit ? ({ "--pop-max": `${fit.max}px` } as CSSProperties) : undefined}
    >
      <button type="button" className={`field select-btn ${open ? "open" : ""}`} onClick={() => setOpen((o) => !o)}>
        {dots(current?.swatch)}
        <span className="select-label">{current?.label ?? ""}</span>
        <ChevronDown size={13} />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} className="select-pop">
        {options.map((o, i) => (
          <div key={o.value} className="select-item">
            {o.group && o.group !== options[i - 1]?.group && (
              <>
                {i > 0 && <div className="pop-divider" />}
                <div className="pop-title">{o.group}</div>
              </>
            )}
            <button
              className={`pop-row ${o.value === value ? "on" : ""}`}
              onClick={() => {
                setOpen(false);
                if (o.value !== value) onChange(o.value);
              }}
            >
              {dots(o.swatch)}
              {o.label}
            </button>
          </div>
        ))}
      </Popover>
    </div>
  );
}
