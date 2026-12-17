// Adding and removing tags on one or more items: the right panel's tag box and the tag panel (T)
// are the same component, so they behave the same way.
//
// With nothing typed, the right panel's list offers the tags used last on this computer, then
// tags that go with these items (tags that usually come with theirs, and tags of pictures that
// look like them), then the rest in the order chosen for tag lists. The tag panel has room for every
// tag instead, as chips to recognize rather than remember (see TagBoard): the local AI's likely
// ones first, the recent ones, then each group, with the chance that each fits.
// While typing, the tags that match (accents don't matter): those starting with the text first,
// then those containing it. The first is already picked, so Enter adds an existing tag; making a
// new one is the last row. A comma adds what is typed. Backspace in an empty field removes the
// last tag.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Item } from "../api";
import { useStore } from "../store";
import { undoGroup } from "../history";
import { Plus, Sparkle, X } from "../icons";
import { t } from "../i18n";
import { listedTagIds, noteRecentTag, recentTags, sortGroups, sortTagIds, suggestTags, tagById, tagByName, tagCounts, tagHex, tagName } from "../tags";
import { ensureTag } from "../tagActions";
import { TagSuggestions, useTagChances } from "./TagSuggestions";

/** A tag as a chip, with its color. */
export function TagChip({ id, onClick, onRemove, fresh }: { id: string; onClick?: () => void; onRemove?: () => void; fresh?: boolean }) {
  const hex = tagHex(id);
  return (
    <span className={`tag-chip item-tag ${hex ? "colored" : ""} ${fresh ? "fresh" : ""}`} style={hex ? ({ "--tag-color": hex } as React.CSSProperties) : undefined}>
      {hex && <i className="tag-dot" />}
      <span onClick={onClick}>{tagName(id)}</span>
      {onRemove && (
        <button onClick={onRemove} title={t("Remove tag")}>
          <X size={11} />
        </button>
      )}
    </span>
  );
}

/** Lowercase and without accents, to compare what is typed with names ("pos" finds "Pós"). */
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** A tag likely enough to be offered first in the tag panel (the right panel asks for more). */
const BOARD_MIN_CHANCE = 0.25;
const BOARD_SUGGESTED = 8;

/** The mouse really moved (a list that opens under a still pointer must not change what Enter adds). */
const moved = (e: React.MouseEvent) => e.movementX !== 0 || e.movementY !== 0;

type Section = { key: string; title: string; ids: string[] };

/** The tag panel's tags, all in view: sections of chips, each with the AI's chance that it fits. */
function TagBoard({
  sections,
  chances,
  stale,
  hi,
  onPick,
  boardRef,
}: {
  sections: Section[];
  chances: Map<string, number>;
  /** The chances are still the last picture's. */
  stale: boolean;
  /** The chip picked with the arrow keys, counted along all sections (-1: none). */
  hi: number;
  onPick: (id: string) => void;
  boardRef: React.RefObject<HTMLDivElement | null>;
}) {
  let i = -1;
  return (
    <div className={`tag-board ${stale ? "stale" : ""}`} ref={boardRef}>
      {sections.map((s) => (
        <section key={s.key}>
          <div className="tag-suggest-head">
            {s.key === "suggested" && <Sparkle size={12} />}
            {s.title}
          </div>
          <div className="tag-board-chips">
            {s.ids.map((id) => {
              const at = ++i;
              const hex = tagHex(id);
              const p = chances.get(id);
              const note = tagById(id)?.note?.trim();
              const tip = [p !== undefined ? t("{p}% chance of fitting", { p: Math.round(p * 100) }) : "", note ?? ""].filter(Boolean).join(" · ");
              return (
                <button
                  key={id}
                  data-at={at}
                  className={`tag-chip ${hex ? "colored" : ""} ${at === hi ? "hi" : ""}`}
                  style={hex ? ({ "--tag-color": hex } as React.CSSProperties) : undefined}
                  title={tip || undefined}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onPick(id)}
                >
                  {hex && <i className="tag-dot" />}
                  <span className="tag-board-name">{tagName(id)}</span>
                  {p !== undefined && p >= 0.1 && <span className="tag-board-pct">{Math.round(p * 100)}%</span>}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

type Row = { id: string; n: number; why?: "recent" | "suggested" };

export function TagEditor({
  items,
  inline = false,
  autoFocus = false,
  limit = 8,
  onEscape,
  onStep,
}: {
  items: Item[];
  /** The list of tags is part of the layout (the tag panel) instead of floating over it. */
  inline?: boolean;
  autoFocus?: boolean;
  limit?: number;
  onEscape?: () => void;
  /** ← and → in the empty field: go to another item. */
  onStep?: (key: string, shift: boolean) => void;
}) {
  const all = useStore((s) => s.items);
  const tags = useStore((s) => s.tags);
  const tagSort = useStore((s) => s.prefs.tagSort);
  const favFirst = useStore((s) => s.prefs.tagFavFirst);
  const change = useStore((s) => s.change);
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState(autoFocus);
  const [hi, setHi] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const ids = items.map((i) => i.id);

  const common = useMemo(() => {
    if (!items.length) return [];
    return items[0].tags.filter((t) => items.every((i) => i.tags.includes(t)));
  }, [items]);
  const counts = useMemo(() => tagCounts(all), [all]);
  // Tags just put on these same items pop in (not every tag when another item is picked).
  const shown = useRef<{ key: string; tags: Set<string> } | null>(null);
  const fresh = new Set<string>();
  if (shown.current?.key === ids.join(",")) for (const tg of common) if (!shown.current.tags.has(tg)) fresh.add(tg);
  useEffect(() => {
    shown.current = { key: ids.join(","), tags: new Set(common) };
  });
  const ordered = useMemo(
    () => sortTagIds(listedTagIds(tags, counts), (id) => counts.get(id) ?? 0, tagSort, favFirst),
    [tags, counts, tagSort, favFirst],
  );
  // Suggestions for these items (worked out when the field is used, not on every change).
  const [suggested, setSuggested] = useState<string[]>([]);
  const idKey = ids.join(",");
  useEffect(() => {
    if (!focus && !inline) return;
    setSuggested(suggestTags(items, useStore.getState().items, 6));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idKey, focus, inline, common.length]);

  // The tag panel's board: likely tags, recent ones, then every tag by its group.
  const groups = useStore((s) => s.tagGroups);
  const { chances, stale } = useTagChances(items, inline);
  const sections = useMemo((): Section[] => {
    if (!inline) return [];
    const have = new Set(common);
    const turnedDown = (id: string) => items.every((i) => i.notTags?.includes(id) || i.tags.includes(id));
    const likely = [...chances].filter(([id, p]) => p >= BOARD_MIN_CHANCE && !have.has(id) && !turnedDown(id)).map(([id]) => id);
    const first = [...new Set([...likely, ...suggested.filter((id) => !have.has(id))])].slice(0, BOARD_SUGGESTED);
    const recent = recentTags().filter((id) => !have.has(id) && !first.includes(id)).slice(0, 6);
    // In each group the likely ones lead; the rest keep the order chosen for tag lists.
    const lead = (id: string) => ((chances.get(id) ?? 0) >= 0.1 ? chances.get(id)! : 0);
    const byChance = (ids: string[]) => ids.map((id, i) => ({ id, i })).sort((a, b) => lead(b.id) - lead(a.id) || a.i - b.i).map((x) => x.id);
    const rest = ordered.filter((id) => !have.has(id));
    const known = new Set(groups.map((g) => g.id));
    const inGroup = (id: string) => {
      const g = tagById(id)?.group;
      return g && known.has(g) ? g : null;
    };
    const out: Section[] = [
      { key: "suggested", title: t("Suggested"), ids: first },
      { key: "recent", title: t("Recent"), ids: recent },
      ...sortGroups(groups).map((g) => ({ key: g.id, title: g.name, ids: byChance(rest.filter((id) => inGroup(id) === g.id)) })),
    ];
    const loose = byChance(rest.filter((id) => !inGroup(id)));
    out.push({ key: "loose", title: out.slice(2).some((s) => s.ids.length) ? t("Other tags") : t("All tags"), ids: loose });
    return out.filter((s) => s.ids.length);
  }, [inline, common, chances, suggested, ordered, groups, items]);
  const flat = useMemo(() => sections.flatMap((s) => s.ids), [sections]);
  const boardRef = useRef<HTMLDivElement>(null);

  const query = fold(q.trim());
  const suggestions: Row[] = useMemo(() => {
    const have = new Set(common);
    const row = (id: string, why?: Row["why"]): Row => ({ id, n: counts.get(id) ?? 0, why });
    if (!query) {
      const out: Row[] = [];
      const seen = new Set<string>();
      const push = (id: string, why?: Row["why"]) => {
        if (have.has(id) || seen.has(id)) return;
        seen.add(id);
        out.push(row(id, why));
      };
      for (const id of recentTags().slice(0, 4)) push(id, "recent");
      for (const id of suggested) push(id, "suggested");
      for (const id of ordered) push(id);
      return out.slice(0, Math.max(limit, out.findIndex((r) => !r.why) + 3));
    }
    const pool = ordered.filter((id) => !have.has(id));
    const name = (id: string) => fold(tagName(id));
    // The very name typed comes before longer ones ("Art" before "Art Nouveau").
    const starts = pool.filter((id) => name(id).startsWith(query)).sort((a, b) => Number(name(b) === query) - Number(name(a) === query));
    const contains = pool.filter((id) => !name(id).startsWith(query) && name(id).includes(query));
    return [...starts, ...contains].slice(0, limit).map((id) => row(id));
  }, [counts, common, query, limit, ordered, suggested]);
  const exact = tagByName(q);
  const board = inline && !query;
  /** Rows the arrows go through while typing: the tags found, then "new tag". */
  const rows = suggestions.length + (query && !exact ? 1 : 0);

  // Typing picks the first tag found (not when the items already have the very tag typed).
  const already = !!exact && common.includes(exact.id);
  useEffect(() => setHi(query && !already ? 0 : -1), [query, already]);
  // The chances arrive a moment after the board shows and reorder it: the picked tag stays picked.
  const lastFlat = useRef(flat);
  useEffect(() => {
    const before = lastFlat.current;
    lastFlat.current = flat;
    if (board && before !== flat) setHi((h) => (h < 0 ? -1 : flat.indexOf(before[h])));
  }, [flat, board]);
  // The board changes when a tag is added: nothing stays picked by accident.
  useEffect(() => {
    if (board) setHi(-1);
  }, [board, common.length, idKey]);
  // Another item: back to the top, where the likely ones are.
  useEffect(() => {
    if (boardRef.current) boardRef.current.scrollTop = 0;
  }, [idKey]);
  /** Scrolls to the picked one only when the keyboard picked it. */
  const byKey = useRef(false);
  useEffect(() => {
    if (!byKey.current) return;
    byKey.current = false;
    (board ? boardRef : listRef).current?.querySelector(board ? ".hi" : ".on")?.scrollIntoView({ block: "nearest" });
  }, [hi, board]);

  /** Add a tag by id, or by name (an existing tag of that name in any case, or a new one). */
  const add = async (v: { id: string } | { name: string }) => {
    let id: string | null = "id" in v ? v.id : null;
    if (!id) {
      const name = (v as { name: string }).name.trim().replace(/,+$/, "").trim();
      if (!name) return;
      id = await ensureTag(name);
    }
    if (!id) return;
    noteRecentTag(id);
    await change(ids, `tag:${id}`, true);
    setQ("");
    input.current?.focus();
  };
  const addTyped = (text: string) => undoGroup("add tag", () => add({ name: text }));
  const remove = (id: string) => change(ids, `tag:${id}`, false);

  const open = (inline || focus) && (suggestions.length > 0 || !!query);
  let lastWhy: Row["why"] | "none" | null = null;
  return (
    <div className={`tag-editor ${inline ? "inline" : ""}`}>
      <div className="tag-list">
        {common.map((tag) => (
          <TagChip key={tag} id={tag} fresh={fresh.has(tag)} onClick={() => useStore.getState().setSource({ kind: "tag", tag })} onRemove={() => remove(tag)} />
        ))}
      </div>
      {!inline && <TagSuggestions items={items} />}
      <div className="tag-input-wrap">
        <input
          ref={input}
          id={inline ? "tag-panel-input" : undefined}
          autoFocus={autoFocus}
          className={`field ${inline ? "big" : ""}`}
          placeholder={inline ? t("Type to search your tags…") : t("Add tag…")}
          value={q}
          onChange={(e) => {
            const v = e.target.value;
            // Pasting or typing "a, b, c" adds the finished entries.
            if (v.includes(",")) {
              const parts = v.split(",");
              const last = parts.pop() ?? "";
              undoGroup("add tag", async () => {
                for (const p of parts) await add({ name: p });
              });
              setQ(last.trimStart());
            } else setQ(v);
          }}
          onFocus={() => setFocus(true)}
          onBlur={() => setTimeout(() => setFocus(false), 150)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (!q && onStep && (e.key === "ArrowLeft" || e.key === "ArrowRight") && !(e.metaKey || e.ctrlKey || e.altKey)) {
              e.preventDefault();
              onStep(e.key, e.shiftKey);
            } else if (board && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
              // Through every chip in reading order; up from the first one leaves the board.
              e.preventDefault();
              byKey.current = true;
              setHi((h) => (e.key === "ArrowDown" ? Math.min(flat.length - 1, h + 1) : Math.max(-1, h - 1)));
            } else if (e.key === "ArrowDown" && rows) {
              e.preventDefault();
              byKey.current = true;
              setHi((h) => (h + 1) % rows);
            } else if (e.key === "ArrowUp" && rows) {
              e.preventDefault();
              byKey.current = true;
              setHi((h) => (h <= 0 ? rows - 1 : h - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (board && hi >= 0 && flat[hi]) add({ id: flat[hi] });
              else if (!board && hi >= 0 && suggestions[hi]) add({ id: suggestions[hi].id });
              else if (q.trim()) addTyped(q);
            } else if (e.key === "Tab" && query && suggestions.length) {
              e.preventDefault();
              add({ id: suggestions[Math.max(0, hi)].id });
            } else if (e.key === "Backspace" && !q && common.length) {
              remove(common[common.length - 1]);
            } else if (e.key === "Escape") {
              e.stopPropagation();
              // First what is typed, then the panel.
              if (onEscape && q) setQ("");
              else if (onEscape) onEscape();
              else (e.target as HTMLElement).blur();
            }
          }}
        />
        {board && <TagBoard sections={sections} chances={chances} stale={stale} hi={hi} onPick={(id) => add({ id })} boardRef={boardRef} />}
        {open && !board && (
          <div ref={listRef} className={`tag-suggest ${inline ? "inline" : "pop"}`}>
            {suggestions.map((r, i) => {
              const why = r.why ?? "none";
              const head =
                !query && why !== lastWhy ? (why === "recent" ? t("Recent") : why === "suggested" ? t("Suggested") : lastWhy ? t("All tags") : null) : null;
              lastWhy = why;
              return (
                <div key={r.id} style={{ display: "contents" }}>
                  {head && <div className="tag-suggest-head">{head}</div>}
                  <button
                    className={`tag-suggest-row ${i === hi ? "on" : ""}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseMove={(e) => moved(e) && setHi(i)}
                    onClick={() => add({ id: r.id })}
                  >
                    <TagChip id={r.id} />
                    <span className="muted small">{r.n}</span>
                  </button>
                </div>
              );
            })}
            {query && !exact && (
              <button
                className={`tag-suggest-row new ${hi === suggestions.length ? "on" : ""}`}
                onMouseDown={(e) => e.preventDefault()}
                onMouseMove={(e) => moved(e) && setHi(suggestions.length)}
                onClick={() => addTyped(q)}
              >
                <Plus size={12} />
                <span className="muted small">
                  {t("Create the new tag")} “<b>{q.trim()}</b>”
                </span>
              </button>
            )}
            {!suggestions.length && !query && <div className="muted small tag-suggest-empty">{t("No tags yet")}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
