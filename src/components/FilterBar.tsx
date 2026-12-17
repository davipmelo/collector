import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Circle, Sparkle, Heart, Minus, Palette, Search, Shapes, Star, Tag, X, Film, SlidersHorizontal, ChevronRight } from "../icons";
import { useStore } from "../store";
import { useAi } from "../ai";
import { useDrop } from "./dropState";
import { LABELS, activeFilterCount, isSpan, kindLabel, type Filters, type Orientation, type TagCountOp } from "../filter";
import { HueSlider, Popover, RangeSlider, StarIcon, ValueSlider } from "./common";
import { t } from "../i18n";
import { useInSource } from "../source";
import { sortGroups, sortTagIds, tagById, tagHex, tagName } from "../tags";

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
  const searchDrop = useDrop((s) => s.target === "search");
  const n = activeFilterCount(f);
  const tagsOn = f.tags.length > 0 || f.tagsNot.length > 0 || !!f.tagCount;

  const up = (p: Partial<Filters>) => set(p);

  const ai = useAi((s) => s.status);
  const searching = useAi((s) => s.searching);
  const toggleMeaning = () => {
    if (!f.meaning && !ai?.installed) {
      // The AI isn't on this computer yet: Tagging has the button that downloads it.
      const s = useStore.getState();
      s.setSource({ kind: "tagging", tag: null });
      s.toast(t("Search by meaning needs the local AI: download it here first."), "info");
      return;
    }
    up({ meaning: !f.meaning });
    document.getElementById("search-input")?.focus();
  };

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
      <div className={`search ${searchDrop ? "drop" : ""}`} data-drop="search">
        {f.meaning && searching ? <span className="spinner tiny" /> : <Search size={14} />}
        <input
          id="search-input"
          placeholder={f.meaning ? t("Describe what is in the picture…") : t("Search names, tags, notes, links…")}
          value={f.text}
          onChange={(e) => up({ text: e.target.value })}
          onKeyDown={(e) => e.key === "Escape" && (e.currentTarget.blur(), up({ text: "" }))}
        />
        {f.text && (
          <button className="icon-btn tiny" onClick={() => up({ text: "" })}>
            <X size={12} />
          </button>
        )}
        {ai?.available && (
          <button
            className={`icon-btn tiny meaning-btn ${f.meaning ? "on" : ""}`}
            aria-pressed={f.meaning}
            onClick={toggleMeaning}
            title={
              f.meaning
                ? t("Searching by meaning. Click to search names, tags and notes again")
                : t("Search by meaning: describe what is in the picture and the local AI finds it, tagged or not")
            }
          >
            <Sparkle size={14} weight={f.meaning ? "fill" : "regular"} />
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
        icon={<Circle size={13} />}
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
        {(["image", "gif", "video", "youtube", "text", "pdf", "link"] as const).map((k) => (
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
        icon={<Tag size={13} />}
        label={t("Tags")}
        active={tagsOn}
        popClass="tags-pop"
        summary={[
          ...f.tags.map(tagName),
          ...f.tagsNot.map((x) => `−${tagName(x)}`),
          ...(f.tagCount ? [tagCountLabel(f.tagCount)] : []),
        ].join(", ")}
      >
        <TagsMenu />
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
        title={n > 0 ? t("Clear all filters ({n}) · C", { n }) : t("No filters to clear")}
        onClick={() => useStore.getState().resetFilters()}
      >
        <X size={13} />
        <span className="chip-label">{t("Clear")}</span>
      </button>
    </div>
  );
}

const TAG_OPS: { op: TagCountOp; sign: string }[] = [
  { op: "lt", sign: "<" },
  { op: "le", sign: "≤" },
  { op: "eq", sign: "=" },
  { op: "ge", sign: "≥" },
  { op: "gt", sign: ">" },
];

function tagCountLabel(c: NonNullable<Filters["tagCount"]>): string {
  if (c.op === "eq" && c.n === 0) return t("No tags");
  if (c.op === "eq") return c.n === 1 ? t("1 tag") : t("{n} tags", { n: c.n });
  return t("{op} {n} tags", { op: TAG_OPS.find((o) => o.op === c.op)!.sign, n: c.n });
}

/** Number of tags: Any, None, or a comparison (<, ≤, =, ≥, >) with a number typed in. */
function TagCountRow() {
  const c = useStore((s) => s.filters.tagCount);
  const set = useStore((s) => s.setFilters);
  const none = !!c && c.op === "eq" && c.n === 0;
  const custom = !!c && !none;
  // What is typed, kept while the box is empty or being edited.
  const [txt, setTxt] = useState(custom ? String(c!.n) : "");
  useEffect(() => {
    if (custom) setTxt(String(c!.n));
  }, [c?.op, c?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const op = custom ? c!.op : null;
  const apply = (o: TagCountOp, v: string) => {
    const n = parseInt(v, 10);
    set({ tagCount: Number.isFinite(n) && n >= 0 ? { op: o, n } : null });
  };
  return (
    <div className="tag-count-row">
      <div className="tag-count-ctl">
        <span className="muted small">{t("Number of tags")}</span>
        <div className="seg small">
          <button className={!c ? "on" : ""} onClick={() => set({ tagCount: null })} title={t("Any number of tags")}>
            {t("Any")}
          </button>
          <button className={none ? "on" : ""} onClick={() => set({ tagCount: { op: "eq", n: 0 } })} title={t("No tags")}>
            {t("None")}
          </button>
        </div>
      </div>
      <div className="tag-count-ctl">
        <div className="seg small">
          {TAG_OPS.map((o) => (
            <button key={o.op} className={op === o.op ? "on" : ""} onClick={() => apply(o.op, txt || "1")} title={tagCountLabel({ op: o.op, n: Number(txt) || 1 })}>
              {o.sign}
            </button>
          ))}
        </div>
        <input
          className="field tag-count-n"
          type="number"
          min={0}
          step={1}
          placeholder="n"
          value={txt}
          onChange={(e) => {
            setTxt(e.target.value);
            apply(op ?? "eq", e.target.value);
          }}
        />
      </div>
    </div>
  );
}

/**
 * The Tags menu: the search, Any/All and the number of tags stay at the top; the tags scroll
 * below, almost to the bottom of the window. A click on a tag cycles: with it → without it → off.
 */
function TagsMenu() {
  const f = useStore((s) => s.filters);
  const set = useStore((s) => s.setFilters);
  const items = useStore((s) => s.items);
  const tags = useStore((s) => s.tags);
  const tagGroups = useStore((s) => s.tagGroups);
  const tagSort = useStore((s) => s.prefs.tagSort);
  const favFirst = useStore((s) => s.prefs.tagFavFirst);
  const [q, setQ] = useState("");
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const box = useRef<HTMLDivElement>(null);

  // As tall as the window allows: the menu ends 16 px above the window's bottom edge.
  useLayoutEffect(() => {
    const pop = box.current?.closest<HTMLElement>(".popover");
    if (!pop) return;
    const fit = () => {
      const top = pop.getBoundingClientRect().top;
      pop.style.maxHeight = `${Math.max(220, window.innerHeight - top - 16)}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  useEffect(() => {
    box.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, []);

  // Only the tags of the items in the open place (a folder, a smart bin…), counted there; the
  // other filters don't change the list. Tags in use by the filter stay, even at 0.
  const inPlace = useInSource();
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of items) if (inPlace(it)) for (const x of it.tags) m.set(x, (m.get(x) ?? 0) + 1);
    for (const x of [...f.tags, ...f.tagsNot]) if (!m.has(x)) m.set(x, 0);
    return m;
  }, [items, inPlace, f.tags, f.tagsNot]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ordered = useMemo(() => sortTagIds([...counts.keys()], (id) => counts.get(id) ?? 0, tagSort, favFirst), [counts, tagSort, favFirst, tags]);
  const anyTags = useMemo(() => items.some((it) => it.deletedAt === null && it.tags.length), [items]);
  const query = q.trim().toLowerCase();
  const shown = query ? ordered.filter((id) => tagName(id).toLowerCase().includes(query)) : ordered;
  const groups = useMemo(() => sortGroups(tagGroups), [tagGroups]);
  const groupIds = new Set(groups.map((g) => g.id));
  const groupOf = (id: string) => {
    const g = tagById(id)?.group;
    return g && groupIds.has(g) ? g : null;
  };

  const state = (id: string): "in" | "out" | "off" => (f.tags.includes(id) ? "in" : f.tagsNot.includes(id) ? "out" : "off");
  const cycle = (id: string, back = false) => {
    const s = state(id);
    const next = back ? (s === "off" ? "out" : s === "out" ? "in" : "off") : s === "off" ? "in" : s === "in" ? "out" : "off";
    set({
      tags: next === "in" ? [...f.tags.filter((x) => x !== id), id] : f.tags.filter((x) => x !== id),
      tagsNot: next === "out" ? [...f.tagsNot.filter((x) => x !== id), id] : f.tagsNot.filter((x) => x !== id),
    });
  };
  const row = (id: string, indent = false) => {
    const st = state(id);
    const hex = tagHex(id);
    return (
      <button
        key={id}
        className={`check-row tri ${st} ${indent ? "indent" : ""} ${query && shown[0] === id ? "next" : ""}`}
        title={st === "off" ? t("Click: items with this tag") : st === "in" ? t("Click: items without this tag") : t("Click: stop filtering by this tag")}
        onClick={(e) => cycle(id, e.shiftKey)}
        onContextMenu={(e) => (e.preventDefault(), cycle(id, true))}
      >
        <span className="tri-box">{st === "in" ? "✓" : st === "out" ? <Minus size={10} weight="bold" /> : null}</span>
        {hex && <i className="tag-dot" style={{ background: hex }} />}
        <span className="tri-name">{tagName(id)}</span>
        {tagById(id)?.fav && <Star size={10} weight="fill" className="tag-fav-mark" />}
        <span className="muted ml-auto">{counts.get(id) ?? 0}</span>
      </button>
    );
  };
  const used = f.tags.length + f.tagsNot.length;
  // The tags in use by the filter (with or without) go to the top, A to Z, while nothing is typed.
  const picked = query ? [] : [...f.tags, ...f.tagsNot].filter((id) => counts.has(id)).sort((a, b) => tagName(a).localeCompare(tagName(b), undefined, { sensitivity: "base" }));
  const rest = picked.length ? shown.filter((id) => !picked.includes(id)) : shown;
  const loose = rest.filter((id) => !groupOf(id));
  return (
    <div ref={box} className="tags-menu">
      <div className="tags-menu-head">
        <div className="pop-title">
          {t("Tags")}
          <div className="seg small inline" title={t("With several tags checked: items with any of them, or with all of them")}>
            <button className={f.tagMode === "all" ? "on" : ""} onClick={() => set({ tagMode: "all" })}>
              {t("All")}
            </button>
            <button className={f.tagMode === "any" ? "on" : ""} onClick={() => set({ tagMode: "any" })}>
              {t("Any")}
            </button>
          </div>
          {used > 0 && (
            <button className="link-btn ml-auto" onClick={() => set({ tags: [], tagsNot: [] })}>
              {t("Clear tags")}
            </button>
          )}
        </div>
        <input
          className="pop-input"
          placeholder={t("Find tag… (Tab adds the first one)")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && shown.length) (e.preventDefault(), cycle(shown[0]));
            // Tab: the first tag found goes into the filter, and the box is cleared for the next one.
            if (e.key === "Tab" && !e.shiftKey && query) {
              e.preventDefault();
              if (shown.length && state(shown[0]) === "off") cycle(shown[0]);
              setQ("");
            }
          }}
        />
        <TagCountRow />
      </div>
      <div className="pop-scroll tags-menu-list">
        {picked.length > 0 && (
          <div className="tags-menu-picked">
            <div className="tags-menu-group static">{t("In the filter")}</div>
            {picked.map((id) => row(id))}
          </div>
        )}
        {groups.map((g) => {
          const ids = rest.filter((id) => groupOf(id) === g.id);
          if (!ids.length) return null;
          const open = !!query || !closed.has(g.id);
          return (
            <div key={g.id}>
              <button
                className="tags-menu-group"
                onClick={() => setClosed((c) => (c.has(g.id) ? new Set([...c].filter((x) => x !== g.id)) : new Set([...c, g.id])))}
              >
                <span className={`twisty ${open ? "open" : ""}`}>
                  <ChevronRight size={11} />
                </span>
                {g.name}
                <span className="muted ml-auto">{ids.length}</span>
              </button>
              {open && ids.map((id) => row(id, true))}
            </div>
          );
        })}
        {groups.length > 0 && loose.length > 0 && rest.length !== loose.length && <div className="tags-menu-group static">{t("Other tags")}</div>}
        {loose.map((id) => row(id))}
        {!shown.length && <div className="muted pad">{query ? t("Nothing matches") : anyTags ? t("No tags here.") : t("No tags yet.")}</div>}
      </div>
    </div>
  );
}
