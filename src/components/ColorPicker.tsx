// Color picker drawn by the app (the system one does not follow the app's look):
// a saturation/brightness square, a hue bar, a hex field and recently used colors.

import { useEffect, useRef, useState } from "react";

type Hsv = [number, number, number]; // h 0-360, s 0-1, v 0-1

const RECENT_KEY = "collector.recentColors";
const RECENT_MAX = 8;

function hexToHsv(hex: string): Hsv {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255,
    g = ((n >> 8) & 255) / 255,
    b = (n & 255) / 255;
  const max = Math.max(r, g, b),
    d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return [h, max ? d / max : 0, max];
}

function hsvToHex([h, s, v]: Hsv): string {
  const f = (k: number) => {
    const kk = (k + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(kk, 4 - kk, 1));
  };
  return "#" + [f(5), f(3), f(1)].map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
}

function normalizeHex(text: string): string | null {
  let t = text.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(t)) t = t.split("").map((c) => c + c).join("");
  return /^[0-9a-f]{6}$/.test(t) ? `#${t}` : null;
}

function loadRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string" && normalizeHex(x)).slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

export function rememberColor(hex: string) {
  const list = [hex, ...loadRecent().filter((c) => c !== hex)].slice(0, RECENT_MAX);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list));
}

/** Calls `fn` with the pointer position (0-1 on each axis) inside `el` while dragging. */
function dragIn(el: HTMLElement, e: React.PointerEvent, fn: (x: number, y: number) => void, done: () => void) {
  const box = el.getBoundingClientRect();
  const at = (cx: number, cy: number) =>
    fn(Math.min(1, Math.max(0, (cx - box.left) / box.width)), Math.min(1, Math.max(0, (cy - box.top) / box.height)));
  el.setPointerCapture(e.pointerId);
  at(e.clientX, e.clientY);
  const move = (ev: PointerEvent) => at(ev.clientX, ev.clientY);
  const up = () => {
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
    done();
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
}

export function ColorPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value));
  const [text, setText] = useState(value);
  const [recent, setRecent] = useState(loadRecent);
  const latest = useRef(value);
  const svRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLDivElement>(null);

  // Follow outside changes (e.g. a palette swatch clicked in the right panel)
  // without losing the hue when the color is gray.
  useEffect(() => {
    if (value !== latest.current) {
      latest.current = value;
      setHsv(hexToHsv(value));
    }
    setText(value);
  }, [value]);

  const apply = (next: Hsv) => {
    setHsv(next);
    const hex = hsvToHex(next);
    latest.current = hex;
    setText(hex);
    onChange(hex);
  };
  const commitRecent = () => {
    rememberColor(latest.current);
    setRecent(loadRecent());
  };

  const [h, s, v] = hsv;
  return (
    <div className="cpick">
      <div
        ref={svRef}
        className="cpick-sv"
        style={{ backgroundColor: `hsl(${h} 100% 50%)` }}
        onPointerDown={(e) => dragIn(svRef.current!, e, (x, y) => apply([h, x, 1 - y]), commitRecent)}
      >
        <div className="cpick-knob" style={{ left: `${s * 100}%`, top: `${(1 - v) * 100}%`, background: value }} />
      </div>
      <div
        ref={hueRef}
        className="cpick-hue"
        onPointerDown={(e) => dragIn(hueRef.current!, e, (x) => apply([Math.min(359.9, x * 360), s, v]), commitRecent)}
      >
        <div className="cpick-knob hue" style={{ left: `${(h / 360) * 100}%`, background: `hsl(${h} 100% 50%)` }} />
      </div>
      <div className="cpick-row">
        <span className="cpick-preview" style={{ background: value }} />
        <input
          className="field cpick-hex"
          value={text}
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value);
            const hex = normalizeHex(e.target.value);
            if (hex) apply(hexToHsv(hex));
          }}
          onBlur={() => {
            setText(value);
            commitRecent();
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
        />
      </div>
      {recent.length > 0 && (
        <div className="cpick-recent">
          {recent.map((c) => (
            <button
              key={c}
              className={`cpick-swatch ${c === value ? "on" : ""}`}
              style={{ background: c }}
              title={c}
              onClick={() => {
                latest.current = c;
                setHsv(hexToHsv(c));
                onChange(c);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
