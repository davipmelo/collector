// Adding and removing tags on one or more items: the right panel's tag box and the Add Tag…
// dialog are the same component, so they behave the same way.
//
// With nothing typed, the list offers the tags used last on this computer, then tags that go
// with these items (tags that usually come with theirs, and tags of pictures that look like
// them), then the rest in the order chosen for tag lists. While typing, the tags that match:
// those starting with the text first, then those containing it. ↑/↓ pick one, Enter or a click
// adds it; Enter with none picked adds what is typed (a name typed in another case goes to the
// existing tag). A comma also adds what is typed. Backspace in an empty field removes the last tag.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Item } from "../api";
import { useStore } from "../store";
import { undoGroup } from "../history";
import { X } from "../icons";
import { t } from "../i18n";
import { listedTagIds, noteRecentTag, recentTags, sortTagIds, suggestTags, tagByName, tagCounts, tagHex, tagName } from "../tags";
import { ensureTag } from "../tagActions";
import { TagSuggestions } from "./TagSuggestions";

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

type Row = { id: string; n: number; why?: "recent" | "suggested" };

export function TagEditor({
  items,
  inline = false,
  autoFocus = false,
  limit = 8,
  onEscape,
}: {
  items: Item[];
  /** The list of tags is part of the layout (in a dialog) instead of floating over it. */
  inline?: boolean;
  autoFocus?: boolean;
  limit?: number;
  onEscape?: () => void;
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

  const query = q.trim().toLowerCase();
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
    const name = (id: string) => tagName(id).toLowerCase();
    const starts = pool.filter((id) => name(id).startsWith(query));
    const contains = pool.filter((id) => !name(id).startsWith(query) && name(id).includes(query));
    return [...starts, ...contains].slice(0, limit).map((id) => row(id));
  }, [counts, common, query, limit, ordered, suggested]);
  const exact = tagByName(query);

  useEffect(() => setHi(-1), [query]);
  useEffect(() => {
    listRef.current?.querySelector(".on")?.scrollIntoView({ block: "nearest" });
  }, [hi]);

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
            if (e.key === "ArrowDown" && suggestions.length) {
              e.preventDefault();
              setHi((h) => (h + 1) % suggestions.length);
            } else if (e.key === "ArrowUp" && suggestions.length) {
              e.preventDefault();
              setHi((h) => (h <= 0 ? suggestions.length - 1 : h - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (hi >= 0 && suggestions[hi]) add({ id: suggestions[hi].id });
              else if (q.trim()) addTyped(q);
              else onEscape?.();
            } else if (e.key === "Tab" && query && suggestions.length) {
              e.preventDefault();
              add({ id: suggestions[Math.max(0, hi)].id });
            } else if (e.key === "Backspace" && !q && common.length) {
              remove(common[common.length - 1]);
            } else if (e.key === "Escape") {
              e.stopPropagation();
              if (onEscape) onEscape();
              else (e.target as HTMLElement).blur();
            }
          }}
        />
        {open && (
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
                    onMouseEnter={() => setHi(i)}
                    onClick={() => add({ id: r.id })}
                  >
                    <TagChip id={r.id} />
                    <span className="muted small">{r.n}</span>
                  </button>
                </div>
              );
            })}
            {query && !exact && (
              <button className="tag-suggest-row new" onMouseDown={(e) => e.preventDefault()} onClick={() => addTyped(q)}>
                <span className="muted small">
                  {t("Enter: new tag")} “<b>{q.trim()}</b>”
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
