import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Heart, Palette, Search, Shapes, Star, Tag, Tags, X, Film, SlidersHorizontal } from "../icons";
import { useStore } from "../store";
import { LABELS, activeFilterCount, isSpan, kindLabel, type Filters, type Orientation } from "../filter";
import { HueSlider, Popover, RangeSlider, StarIcon, ValueSlider } from "./common";
import { t } from "../i18n";
import { useInSource } from "../source";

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
  popClass = "",
}: {
  icon: ReactNode;
  label: string;
  active: boolean;
  /** What is being filtered, shown on hover (the chip itself never changes size). */
  summary?: string;
  children: ReactNode;
  wide?: boolean;
  /** Extra class for the dropdown. */
  popClass?: string;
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
      <Popover open={open} onClose={() => setOpen(false)} className={`filter-pop ${wide ? "wide" : ""} ${popClass}`}>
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

const spanText = (v: [number, number]) => `${v[0]}–${v[1]}`;

/**
 * One part of the Look menu: a title with what it is set to on the right (and a × to reset it),
 * then its controls. Parts are set apart by space and a hairline, so they read as separate.
 */
function LookSection({ title, value, onReset, children }: { title: string; value: ReactNode; onReset?: () => void; children: ReactNode }) {
  return (
    <section className="look-sec">
      <div className="look-head">
        <span className="look-title">{title}</span>
        <span className={`look-val ${onReset ? "set" : ""}`}>{value}</span>
        {onReset && (
          <button className="icon-btn tiny" title={t("Reset")} onClick={onReset}>
            <X size={12} />
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

/** A brightness or saturation span: the two-handled slider and what its ends mean. */
function LookSpan({
  title,
  value,
  track,
  ends,
  onChange,
}: {
  title: string;
  value: [number, number];
  track: string;
  ends: [string, string];
  onChange: (v: [number, number]) => void;
}) {
  const on = isSpan(value);
  return (
    <LookSection title={title} value={on ? spanText(value) : t("Any")} onReset={on ? () => onChange([0, 100]) : undefined}>
      <RangeSlider value={value} onChange={onChange} track={track} label={title} />
      <div className="range-ends">
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </div>
    </LookSection>
  );
}

/** One span inside a section with several (Contrast): name and value above, ends below. */
function LookSubSpan({ title, value, first, onChange }: { title: string; value: [number, number]; first?: boolean; onChange: (v: [number, number]) => void }) {
  return (
    <div className="look-sub" style={first ? { marginTop: 4 } : undefined}>
      <div className="look-subhead">
        <span>{title}</span>
        <span className="look-val">{isSpan(value) ? spanText(value) : t("Any")}</span>
      </div>
      <RangeSlider value={value} onChange={onChange} track="plain" label={title} />
      <div className="range-ends">
        <span>{t("Flat")}</span>
        <span>{t("Strong")}</span>
      </div>
    </div>
  );
}

export function FilterBar() {
  const f = useStore((s) => s.filters);
  const set = useStore((s) => s.setFilters);
  const items = useStore((s) => s.items);
  const n = activeFilterCount(f);
  const [tagQuery, setTagQuery] = useState("");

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
        summary={f.kinds.map(kindLabel).join(", ")}
      >
        <div className="pop-title">{t("Type")}</div>
        {(["image", "gif", "video", "youtube", "text"] as const).map((k) => (
          <label key={k} className={`check-row ${f.kinds.includes(k) ? "on" : ""}`}>
            <input type="checkbox" checked={f.kinds.includes(k)} onChange={() => up({ kinds: toggle(f.kinds, k) })} />
            {kindLabel(k)}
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
        label={t("Look")}
        wide
        popClass="look-pop"
        active={f.hue !== null || isSpan(f.brightness) || isSpan(f.contrast) || isSpan(f.colorContrast) || isSpan(f.saturation)}
        summary={[
          ...(f.hue !== null ? [`${t("Color")} ${f.hue}° ±${f.hueRange}°`] : []),
          ...(isSpan(f.contrast) ? [`${t("Light contrast")} ${spanText(f.contrast)}`] : []),
          ...(isSpan(f.colorContrast) ? [`${t("Color contrast")} ${spanText(f.colorContrast)}`] : []),
          ...(isSpan(f.brightness) ? [`${t("Brightness")} ${spanText(f.brightness)}`] : []),
          ...(isSpan(f.saturation) ? [`${t("Saturation")} ${spanText(f.saturation)}`] : []),
        ].join(", ")}
      >
        <LookSection
          title={t("Color")}
          value={
            f.hue === null ? (
              t("Any")
            ) : (
              <>
                <i className="look-swatch" style={{ background: `hsl(${f.hue} 85% 55%)` }} />
                {f.hue}°
              </>
            )
          }
          onReset={f.hue !== null ? () => up({ hue: null }) : undefined}
        >
          <HueSlider value={f.hue} range={f.hueRange} onChange={(hue) => up({ hue })} />
          <div className="look-hint">{f.hue === null ? t("Click the strip to pick a color") : t("Drag along the strip to change the color")}</div>
          {/* Always there, so the menu keeps its size: dimmed until a color is picked. */}
          <div className={`look-subs ${f.hue === null ? "off" : ""}`} aria-disabled={f.hue === null || undefined}>
            <div className="look-sub">
              <div className="look-subhead">
                <span>{t("Tolerance")}</span>
                <span className="look-val">±{f.hueRange}°</span>
              </div>
              <ValueSlider value={f.hueRange} min={5} max={90} onChange={(hueRange) => up({ hueRange })} label={t("Tolerance")} />
            </div>
            <div className="look-sub">
              <div className="look-subhead">
                <span>{t("Amount in the image")}</span>
                <span className="look-val">{f.colorAmount > 0 ? t("at least {p}%", { p: Math.round(f.colorAmount * 100) }) : t("any amount")}</span>
              </div>
              <ValueSlider
                value={Math.round(f.colorAmount * 100)}
                min={0}
                max={100}
                onChange={(p) => up({ colorAmount: p / 100 })}
                label={t("Amount in the image")}
              />
            </div>
          </div>
        </LookSection>
        <LookSection
          title={t("Contrast")}
          value={
            isSpan(f.contrast) || isSpan(f.colorContrast)
              ? [
                  ...(isSpan(f.contrast) ? [`${t("Lightness")} ${spanText(f.contrast)}`] : []),
                  ...(isSpan(f.colorContrast) ? [`${t("Color")} ${spanText(f.colorContrast)}`] : []),
                ].join(" · ")
              : t("Any")
          }
          onReset={isSpan(f.contrast) || isSpan(f.colorContrast) ? () => up({ contrast: [0, 100], colorContrast: [0, 100] }) : undefined}
        >
          <LookSubSpan title={t("Lightness")} value={f.contrast} first onChange={(contrast) => up({ contrast })} />
          <LookSubSpan title={t("Color")} value={f.colorContrast} onChange={(colorContrast) => up({ colorContrast })} />
        </LookSection>
        <LookSpan
          title={t("Brightness")}
          value={f.brightness}
          track="linear-gradient(90deg, #0b0b0c, #77777b, #f6f6f6)"
          ends={[t("Dark"), t("Light")]}
          onChange={(brightness) => up({ brightness })}
        />
        <LookSpan
          title={t("Saturation")}
          value={f.saturation}
          track="linear-gradient(90deg, #8a8a8a, #b58a6a, #ff5a1f)"
          ends={[t("Soft"), t("Vivid")]}
          onChange={(saturation) => up({ saturation })}
        />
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
