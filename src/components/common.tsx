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
