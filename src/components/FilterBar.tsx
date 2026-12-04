import { useMemo, useState, type ReactNode } from "react";
import { Flag, Palette, Search, Shapes, Star, Tag, Tags, X, Film, SlidersHorizontal } from "../icons";
import { useStore } from "../store";
import { FAMILIES, LABELS, activeFilterCount, type Filters, type Orientation, type Tone } from "../filter";
import { Popover, StarIcon, StepSlider } from "./common";
import { ColorPicker } from "./ColorPicker";

/** How much of the image the exact color must cover; 0 = any amount. */
const AMOUNT_STEPS = [0, 0.1, 0.25, 0.5, 0.75];
const AMOUNT_LABELS: Record<number, string> = { 0: "Any", 0.1: "A little", 0.25: "Some", 0.5: "Half", 0.75: "Most" };

function toggle<T>(arr: T[], v: T): T[] {
  return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
}

function Chip({
  icon,
  label,
  active,
  summary,
  children,
  wide,
}: {
  icon: ReactNode;
  label: string;
  active: boolean;
  summary?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="pop-anchor">
      <button className={`chip ${active ? "active" : ""} ${open ? "open" : ""}`} onClick={() => setOpen((o) => !o)}>
        {icon}
        <span>{label}</span>
        {active && summary && <span className="chip-sum">{summary}</span>}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} className={`filter-pop ${wide ? "wide" : ""}`}>
        {children}
      </Popover>
    </div>
  );
}

const ORIENTS: { key: Orientation; label: string; w: number; h: number }[] = [
  { key: "portrait", label: "Portrait", w: 12, h: 17 },
  { key: "landscape", label: "Landscape", w: 18, h: 12 },
  { key: "square", label: "Square", w: 14, h: 14 },
  { key: "panorama", label: "Panorama", w: 22, h: 9 },
];

const TONES: { key: Tone; label: string }[] = [
  { key: "bw", label: "Black & white" },
  { key: "color", label: "Colorful" },
  { key: "warm", label: "Warm" },
  { key: "cool", label: "Cool" },
  { key: "light", label: "Light" },
  { key: "dark", label: "Dark" },
];

export function FilterBar() {
  const f = useStore((s) => s.filters);
  const set = useStore((s) => s.setFilters);
  const items = useStore((s) => s.items);
  const n = activeFilterCount(f);
  const [tagQuery, setTagQuery] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);

  const allTags = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of items) if (it.deletedAt === null) for (const t of it.tags) m.set(t, (m.get(t) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [items]);

  const up = (p: Partial<Filters>) => set(p);

  return (
    <div className="filterbar">
      <div className="search">
        <Search size={14} />
        <input
          id="search-input"
          placeholder="Search names, tags, notes, links…"
          value={f.text}
          onChange={(e) => up({ text: e.target.value })}
          onKeyDown={(e) => e.key === "Escape" && (e.currentTarget.blur(), up({ text: "" }))}
        />
        {f.text && (
          <button className="icon-btn tiny" onClick={() => up({ text: "" })}>
            <X size={12} />
          </button>
        )}
      </div>

      <Chip
        icon={<Star size={13} />}
        label="Rating"
        active={f.rating !== null}
        summary={f.rating !== null ? `${f.ratingOp === ">=" ? "≥" : f.ratingOp === "<=" ? "≤" : "="} ${f.rating}` : null}
      >
        <div className="pop-title">Rating</div>
        <div className="seg small">
          {([">=", "=", "<="] as const).map((op) => (
            <button key={op} className={f.ratingOp === op ? "on" : ""} onClick={() => up({ ratingOp: op })}>
              {op === ">=" ? "At least" : op === "=" ? "Exactly" : "At most"}
            </button>
          ))}
        </div>
        <div className="rating-rows">
          {[0, 1, 2, 3, 4, 5].map((r) => (
            <button key={r} className={`pop-row ${f.rating === r ? "on" : ""}`} onClick={() => up({ rating: f.rating === r ? null : r })}>
              {r === 0 ? (
                <span className="muted">No stars</span>
              ) : (
                <span className="row-stars">
                  {Array.from({ length: 5 }, (_, i) => (
                    <StarIcon key={i} filled={i < r} size={13} />
                  ))}
                </span>
              )}
            </button>
          ))}
        </div>
      </Chip>

      <Chip
        icon={<Flag size={13} />}
        label="Flag"
        active={f.flags.length > 0}
        summary={f.flags.map((x) => (x === "pick" ? "Picks" : x === "reject" ? "Rejects" : "Unflagged")).join(", ")}
      >
        <div className="pop-title">Flag</div>
        {(["pick", "none", "reject"] as const).map((k) => (
          <label key={k} className="check-row">
            <input type="checkbox" checked={f.flags.includes(k)} onChange={() => up({ flags: toggle(f.flags, k) })} />
            {k === "pick" ? "Picks" : k === "reject" ? "Rejected" : "Unflagged"}
          </label>
        ))}
      </Chip>

      <Chip
        icon={<Tag size={13} />}
        label="Label"
        active={f.labels.length > 0}
        summary={
          <span className="sum-dots">
            {f.labels.map((l) => (
              <i key={l} style={{ background: LABELS.find((x) => x.key === l)?.color ?? "#555" }} />
            ))}
          </span>
        }
      >
        <div className="pop-title">Color label</div>
        {[...LABELS, { key: "none", label: "No label", color: "transparent" }].map((l) => (
          <label key={l.key} className="check-row">
            <input type="checkbox" checked={f.labels.includes(l.key)} onChange={() => up({ labels: toggle(f.labels, l.key) })} />
            <i className="dot" style={{ background: l.color, borderColor: l.key === "none" ? "#666" : l.color }} />
            {l.label}
          </label>
        ))}
      </Chip>

      <Chip icon={<Film size={13} />} label="Type" active={f.kinds.length > 0} summary={f.kinds.join(", ")}>
        <div className="pop-title">Type</div>
        {(["image", "gif", "video"] as const).map((k) => (
          <label key={k} className="check-row">
            <input type="checkbox" checked={f.kinds.includes(k)} onChange={() => up({ kinds: toggle(f.kinds, k) })} />
            {k === "image" ? "Images" : k === "gif" ? "GIFs" : "Videos"}
          </label>
        ))}
      </Chip>

      <Chip
        icon={<Shapes size={13} />}
        label="Shape"
        active={f.orientations.length > 0}
        summary={f.orientations.map((o) => ORIENTS.find((x) => x.key === o)?.label).join(", ")}
      >
        <div className="pop-title">Aspect ratio</div>
        <div className="orient-grid">
          {ORIENTS.map((o) => (
            <button
              key={o.key}
              className={`orient ${f.orientations.includes(o.key) ? "on" : ""}`}
              onClick={() => up({ orientations: toggle(f.orientations, o.key) })}
            >
              <i style={{ width: o.w, height: o.h }} />
              {o.label}
            </button>
          ))}
        </div>
      </Chip>

      <Chip
        icon={<Palette size={13} />}
        label="Color"
        wide
        active={f.colors.length > 0 || !!f.colorHex || f.tones.length > 0}
        summary={
          <span className="sum-dots">
            {f.colors.map((c) => (
              <i key={c} style={{ background: FAMILIES.find((x) => x.key === c)?.color }} />
            ))}
            {f.colorHex && <i style={{ background: f.colorHex }} />}
            {f.tones.length > 0 && <span>{f.tones.length} tone{f.tones.length > 1 ? "s" : ""}</span>}
          </span>
        }
      >
        <div className="pop-title">Dominant color</div>
        <div className="swatches">
          {FAMILIES.map((c) => (
            <button
              key={c.key}
              className={`swatch ${f.colors.includes(c.key) ? "on" : ""}`}
              style={{ background: c.color }}
              title={c.label}
              onClick={() => up({ colors: toggle(f.colors, c.key) })}
            />
          ))}
        </div>
        <div className="pop-title">Tone</div>
        <div className="tone-row">
          {TONES.map((t) => (
            <button key={t.key} className={`tag-chip ${f.tones.includes(t.key) ? "on" : ""}`} onClick={() => up({ tones: toggle(f.tones, t.key) })}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="pop-title">
          Exact color
          {f.colorHex && (
            <button className="icon-btn tiny ml-auto" title="Clear exact color" onClick={() => up({ colorHex: null })}>
              <X size={12} />
            </button>
          )}
        </div>
        <div className="exact-color">
          <button
            className={`color-well ${f.colorHex ? "" : "unset"} ${pickerOpen ? "open" : ""}`}
            style={f.colorHex ? { background: f.colorHex } : undefined}
            title={f.colorHex ? `${f.colorHex} — click to change` : "Pick a color"}
            onClick={() => setPickerOpen((o) => !o)}
          />
          <div className={`tol ${f.colorHex ? "" : "off"}`}>
            <div className="tol-head">
              <span className="muted">Tolerance</span>
            </div>
            <input
              type="range"
              min={6}
              max={45}
              value={f.colorTolerance}
              disabled={!f.colorHex}
              onChange={(e) => up({ colorTolerance: Number(e.target.value) })}
            />
            <div className="tol-head">
              <span className="muted">Amount in the image</span>
              <span className="tol-value">{AMOUNT_LABELS[f.colorAmount] ?? "Any"}</span>
            </div>
            <StepSlider
              steps={AMOUNT_STEPS}
              value={f.colorAmount}
              onChange={(colorAmount) => f.colorHex && up({ colorAmount })}
              format={(v) => (v ? `at least ${Math.round(v * 100)}%` : "any amount")}
            />
          </div>
        </div>
        {pickerOpen && <ColorPicker value={f.colorHex ?? "#ffbb00"} onChange={(colorHex) => up({ colorHex })} />}
      </Chip>

      <Chip
        icon={<Tags size={13} />}
        label="Tags"
        active={f.tags.length > 0}
        summary={f.tags.length === 1 ? f.tags[0] : `${f.tags.length}`}
      >
        <div className="pop-title">
          Tags
          <div className="seg small inline">
            <button className={f.tagMode === "any" ? "on" : ""} onClick={() => up({ tagMode: "any" })}>
              Any
            </button>
            <button className={f.tagMode === "all" ? "on" : ""} onClick={() => up({ tagMode: "all" })}>
              All
            </button>
          </div>
        </div>
        <input className="pop-input" placeholder="Find tag…" value={tagQuery} onChange={(e) => setTagQuery(e.target.value)} />
        <div className="pop-scroll">
          {allTags
            .filter(([t]) => t.toLowerCase().includes(tagQuery.toLowerCase()))
            .map(([t, c]) => (
              <label key={t} className="check-row">
                <input type="checkbox" checked={f.tags.includes(t)} onChange={() => up({ tags: toggle(f.tags, t) })} />
                {t}
                <span className="muted ml-auto">{c}</span>
              </label>
            ))}
          {!allTags.length && <div className="muted pad">No tags yet.</div>}
        </div>
      </Chip>

      <Chip
        icon={<SlidersHorizontal size={13} />}
        label="More"
        active={!!f.minWidth || !!f.site.trim()}
        summary={[f.minWidth ? `≥${f.minWidth}px` : "", f.site].filter(Boolean).join(", ")}
      >
        <div className="pop-title">Minimum size (longest side)</div>
        <div className="tone-row">
          {[null, 1000, 2000, 3000, 4000].map((w) => (
            <button key={String(w)} className={`tag-chip ${f.minWidth === w ? "on" : ""}`} onClick={() => up({ minWidth: w })}>
              {w ? `${w}px` : "Any"}
            </button>
          ))}
        </div>
        <div className="pop-title">Source website</div>
        <input className="pop-input" placeholder="e.g. pinterest" value={f.site} onChange={(e) => up({ site: e.target.value })} />
      </Chip>

      {n > 0 && (
        <button className="clear-btn" onClick={() => useStore.getState().resetFilters()}>
          <X size={13} /> Clear
        </button>
      )}
    </div>
  );
}
