import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Heart, Palette, Search, Shapes, Star, Tag, Tags, X, Film, SlidersHorizontal } from "../icons";
import { useStore } from "../store";
import { FAMILIES, LABELS, activeFilterCount, type Filters, type Orientation, type Tone } from "../filter";
import { Popover, StarIcon, StepSlider } from "./common";
import { ColorPicker } from "./ColorPicker";
import { t } from "../i18n";
import { useInSource } from "../source";

/** How much of the image the exact color must cover; 0 = any amount. */
const AMOUNT_STEPS = [0, 0.1, 0.25, 0.5, 0.75];
const AMOUNT_LABELS: Record<number, string> = { 0: "Any", 0.1: "A little", 0.25: "Some", 0.5: "Half", 0.75: "Most" }; // t() at render
/** Narrowest the search box gets before the buttons drop their names. */
const SEARCH_MIN = 200;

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
  /** What is being filtered, shown on hover (the chip itself never changes size). */
  summary?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="pop-anchor">
      <button
        className={`chip ${active ? "active" : ""} ${open ? "open" : ""}`}
        onClick={() => setOpen((o) => !o)}
        title={active && summary ? `${label}: ${summary}` : label}
      >
        {icon}
        <span className="chip-label">{label}</span>
      </button>
      <Popover open={open} onClose={() => setOpen(false)} className={`filter-pop ${wide ? "wide" : ""}`}>
        {children}
      </Popover>
    </div>
  );
}

const ORIENTS: { key: Orientation; label: string; w: number; h: number }[] = [
  { key: "portrait", get label() { return t("Portrait"); }, w: 12, h: 17 },
  { key: "landscape", get label() { return t("Landscape"); }, w: 18, h: 12 },
  { key: "square", get label() { return t("Square"); }, w: 14, h: 14 },
  { key: "panorama", get label() { return t("Panorama"); }, w: 22, h: 9 },
];

const TONES: { key: Tone; label: string }[] = [
  { key: "bw", get label() { return t("Black & white"); } },
  { key: "color", get label() { return t("Colorful"); } },
  { key: "warm", get label() { return t("Warm"); } },
  { key: "cool", get label() { return t("Cool"); } },
  { key: "light", get label() { return t("Light tone"); } },
  { key: "dark", get label() { return t("Dark tone"); } },
];

export function FilterBar() {
  const f = useStore((s) => s.filters);
  const set = useStore((s) => s.setFilters);
  const items = useStore((s) => s.items);
  const n = activeFilterCount(f);
  const [tagQuery, setTagQuery] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);

  // Only the tags of the items in the open place (a folder, a smart bin…), counted there; the
  // other filters don't change the list. Checked tags stay, even at 0, so they can be unchecked.
  const inPlace = useInSource();
  const allTags = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of items) if (inPlace(it)) for (const t of it.tags) m.set(t, (m.get(t) ?? 0) + 1);
    for (const t of f.tags) if (!m.has(t)) m.set(t, 0);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [items, inPlace, f.tags]);
  const anyTags = useMemo(() => items.some((it) => it.deletedAt === null && it.tags.length), [items]);

  const up = (p: Partial<Filters>) => set(p);

  // The search box takes the room the buttons leave, so the buttons and Clear never move.
  // The bar stays on one line: when the search box would get narrower than SEARCH_MIN, the
  // buttons show only their icons, and get their names back as soon as there is room again.
  const bar = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  const fullWidth = useRef(0);
  const check = () => {
    const el = bar.current;
    if (!el) return;
    if (compact) {
      if (el.clientWidth >= fullWidth.current) setCompact(false);
      return;
    }
    const kids = ([...el.children] as HTMLElement[]).filter((k) => k.offsetParent !== null);
    if (!kids.length) return;
    const cs = getComputedStyle(el);
    const gap = parseFloat(cs.columnGap) || 0;
    const need =
      kids.reduce((w, k) => {
        const m = getComputedStyle(k);
        const kw = k.classList.contains("search") ? SEARCH_MIN : k.offsetWidth;
        return w + kw + parseFloat(m.marginLeft) + parseFloat(m.marginRight);
      }, 0) +
      gap * (kids.length - 1) +
      parseFloat(cs.paddingLeft) +
      parseFloat(cs.paddingRight) +
      8;
    fullWidth.current = need;
    const wraps = kids.some((k) => k.offsetTop > kids[0].offsetTop + 4);
    if (wraps || el.clientWidth < need) setCompact(true);
  };
  useLayoutEffect(check);
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const ro = new ResizeObserver(() => check());
    ro.observe(el);
    return () => ro.disconnect();
  });

  return (
    <div ref={bar} className={`filterbar ${compact ? "compact" : ""}`}>
      <div className="search">
        <Search size={14} />
        <input
          id="search-input"
          placeholder={t("Search names, tags, notes, links…")}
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
        label={t("Rating")}
        active={f.rating !== null}
        summary={f.rating !== null ? `${f.ratingOp === ">=" ? "≥" : f.ratingOp === "<=" ? "≤" : "="} ${f.rating}` : undefined}
      >
        <div className="pop-title">{t("Rating")}</div>
        <div className="seg small">
          {([">=", "=", "<="] as const).map((op) => (
            <button key={op} className={f.ratingOp === op ? "on" : ""} onClick={() => up({ ratingOp: op })}>
              {op === ">=" ? t("At least") : op === "=" ? t("Exactly") : t("At most")}
            </button>
          ))}
        </div>
        <div className="rating-rows">
          {[0, 1, 2, 3, 4, 5].map((r) => (
            <button key={r} className={`pop-row ${f.rating === r ? "on" : ""}`} onClick={() => up({ rating: f.rating === r ? null : r })}>
              {r === 0 ? (
                <span className="muted">{t("No stars")}</span>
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

      <button
        className={`chip fav-chip ${f.favorites ? "active" : ""}`}
        onClick={() => up({ favorites: !f.favorites })}
        title={t("Show only favorites")}
      >
        <Heart size={13} fill={f.favorites ? "currentColor" : undefined} />
        <span className="chip-label">{t("Favorites")}</span>
      </button>

      <Chip
        icon={<Tag size={13} />}
        label={t("Label")}
        active={f.labels.length > 0}
        summary={f.labels.map((l) => (l === "none" ? t("No label") : (LABELS.find((x) => x.key === l)?.label ?? l))).join(", ")}
      >
        <div className="pop-title">{t("Color label")}</div>
        {[...LABELS, { key: "none", label: t("No label"), color: "transparent" }].map((l) => (
          <label key={l.key} className={`check-row ${f.labels.includes(l.key) ? "on" : ""}`}>
            <input type="checkbox" checked={f.labels.includes(l.key)} onChange={() => up({ labels: toggle(f.labels, l.key) })} />
            <i className="dot" style={{ background: l.color, borderColor: l.key === "none" ? "#666" : l.color }} />
            {l.label}
          </label>
        ))}
      </Chip>

      <Chip
        icon={<Film size={13} />}
        label={t("Type")}
        active={f.kinds.length > 0}
        summary={f.kinds.map((k) => (k === "image" ? t("Images") : k === "gif" ? t("GIFs") : t("Videos"))).join(", ")}
      >
        <div className="pop-title">{t("Type")}</div>
        {(["image", "gif", "video"] as const).map((k) => (
          <label key={k} className={`check-row ${f.kinds.includes(k) ? "on" : ""}`}>
            <input type="checkbox" checked={f.kinds.includes(k)} onChange={() => up({ kinds: toggle(f.kinds, k) })} />
            {k === "image" ? t("Images") : k === "gif" ? t("GIFs") : t("Videos")}
          </label>
        ))}
      </Chip>

      <Chip
        icon={<Shapes size={13} />}
        label={t("Shape")}
        active={f.orientations.length > 0}
        summary={f.orientations.map((o) => ORIENTS.find((x) => x.key === o)?.label).join(", ")}
      >
        <div className="pop-title">{t("Aspect ratio")}</div>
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
        label={t("Color")}
        wide
        active={f.colors.length > 0 || !!f.colorHex || f.tones.length > 0}
        summary={[
          ...f.colors.map((c) => FAMILIES.find((x) => x.key === c)?.label ?? c),
          ...(f.colorHex ? [f.colorHex] : []),
          ...f.tones.map((tone) => TONES.find((x) => x.key === tone)?.label ?? tone),
        ].join(", ")}
      >
        <div className="pop-title">{t("Dominant color")}</div>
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
        <div className="pop-title">{t("Tone")}</div>
        <div className="tone-row">
          {TONES.map((tone) => (
            <button key={tone.key} className={`tag-chip ${f.tones.includes(tone.key) ? "on" : ""}`} onClick={() => up({ tones: toggle(f.tones, tone.key) })}>
              {tone.label}
            </button>
          ))}
        </div>
        <div className="pop-title">
          {t("Exact color")}
          {f.colorHex && (
            <button className="icon-btn tiny ml-auto" title={t("Clear exact color")} onClick={() => up({ colorHex: null })}>
              <X size={12} />
            </button>
          )}
        </div>
        <div className="exact-color">
          <button
            className={`color-well ${f.colorHex ? "" : "unset"} ${pickerOpen ? "open" : ""}`}
            style={f.colorHex ? { background: f.colorHex } : undefined}
            title={f.colorHex ? t("{hex} — click to change", { hex: f.colorHex }) : t("Pick a color")}
            onClick={() => setPickerOpen((o) => !o)}
          />
          <div className={`tol ${f.colorHex ? "" : "off"}`}>
            <div className="tol-head">
              <span className="muted">{t("Tolerance")}</span>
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
              <span className="muted">{t("Amount in the image")}</span>
              <span className="tol-value">{t(AMOUNT_LABELS[f.colorAmount] ?? "Any")}</span>
            </div>
            <StepSlider
              steps={AMOUNT_STEPS}
              value={f.colorAmount}
              onChange={(colorAmount) => f.colorHex && up({ colorAmount })}
              format={(v) => (v ? t("at least {p}%", { p: Math.round(v * 100) }) : t("any amount"))}
            />
          </div>
        </div>
        {pickerOpen && <ColorPicker value={f.colorHex ?? "#ffbb00"} onChange={(colorHex) => up({ colorHex })} />}
      </Chip>

      <Chip
        icon={<Tags size={13} />}
        label={t("Tags")}
        active={f.tags.length > 0}
        summary={f.tags.join(", ")}
      >
        {f.tags.length > 0 && (
          <div className="tag-filtering">
            <div className="pop-title">
              {t("Filtering by")}
              <button className="link-btn ml-auto" onClick={() => up({ tags: [] })}>
                {t("Clear tags")}
              </button>
            </div>
            <div className="tag-filtering-list">
              {f.tags.map((tag) => (
                <span key={tag} className="tag-chip">
                  {tag}
                  <button title={t("Stop filtering by {tag}", { tag })} onClick={() => up({ tags: f.tags.filter((x) => x !== tag) })}>
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
            <div className="muted small">
              {f.tags.length === 1
                ? t("Showing items with this tag.")
                : f.tagMode === "any"
                  ? t("Showing items with any of these tags.")
                  : t("Showing items with all of these tags.")}
            </div>
          </div>
        )}
        <div className="pop-title">
          {t("Tags")}
          <div className="seg small inline">
            <button className={f.tagMode === "any" ? "on" : ""} onClick={() => up({ tagMode: "any" })}>
              {t("Any")}
            </button>
            <button className={f.tagMode === "all" ? "on" : ""} onClick={() => up({ tagMode: "all" })}>
              {t("All")}
            </button>
          </div>
        </div>
        <input className="pop-input" placeholder={t("Find tag…")} value={tagQuery} onChange={(e) => setTagQuery(e.target.value)} />
        <div className="pop-scroll">
          {allTags
            .filter(([t]) => t.toLowerCase().includes(tagQuery.toLowerCase()))
            .map(([t, c]) => (
              <label key={t} className={`check-row ${f.tags.includes(t) ? "on" : ""}`}>
                <input type="checkbox" checked={f.tags.includes(t)} onChange={() => up({ tags: toggle(f.tags, t) })} />
                {t}
                <span className="muted ml-auto">{c}</span>
              </label>
            ))}
          {!allTags.length && <div className="muted pad">{anyTags ? t("No tags here.") : t("No tags yet.")}</div>}
        </div>
      </Chip>

      <Chip
        icon={<SlidersHorizontal size={13} />}
        label={t("More")}
        active={!!f.minWidth || !!f.site.trim()}
        summary={[f.minWidth ? `≥${f.minWidth}px` : "", f.site].filter(Boolean).join(", ")}
      >
        <div className="pop-title">{t("Minimum size (longest side)")}</div>
        <div className="tone-row">
          {[null, 1000, 2000, 3000, 4000].map((w) => (
            <button key={String(w)} className={`tag-chip ${f.minWidth === w ? "on" : ""}`} onClick={() => up({ minWidth: w })}>
              {w ? `${w}px` : t("Any")}
            </button>
          ))}
        </div>
        <div className="pop-title">{t("Source website")}</div>
        <input className="pop-input" placeholder={t("e.g. pinterest")} value={f.site} onChange={(e) => up({ site: e.target.value })} />
      </Chip>

      <button
        className={`chip clear-btn ${n > 0 ? "armed" : ""}`}
        disabled={n === 0}
        title={n > 0 ? t("Clear all filters ({n})", { n }) : t("No filters to clear")}
        onClick={() => useStore.getState().resetFilters()}
      >
        <X size={13} />
        <span className="chip-label">{t("Clear")}</span>
      </button>
    </div>
  );
}
