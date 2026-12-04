import { useEffect, useRef, type ReactNode } from "react";
import { Flag, X } from "lucide-react";
import { LABELS } from "../filter";

/** Shared SVG gradient used by stars and icons. Render once. */
export function GradientDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
      <defs>
        <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffe680" />
          <stop offset="50%" stopColor="#ffbe2e" />
          <stop offset="100%" stopColor="#ff9500" />
        </linearGradient>
      </defs>
    </svg>
  );
}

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
          title={onChange ? `${n} star${n > 1 ? "s" : ""} (${n})` : undefined}
          onClick={onChange ? () => onChange(value === n ? 0 : n) : undefined}
        >
          <StarIcon filled={n <= value} size={size} />
        </button>
      ))}
    </div>
  );
}

export function FlagPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="seg">
      <button className={value === 1 ? "on pick" : ""} onClick={() => onChange(value === 1 ? 0 : 1)} title="Pick (P)">
        <Flag size={14} /> Pick
      </button>
      <button
        className={value === -1 ? "on reject" : ""}
        onClick={() => onChange(value === -1 ? 0 : -1)}
        title="Reject (X)"
      >
        <X size={14} /> Reject
      </button>
    </div>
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
