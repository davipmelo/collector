// Adding and removing tags on one or more items: the right panel's tag box and the Add Tag…
// dialog are the same component, so they behave the same way.
//
// While typing, the catalog's tags that match show under the field: those starting with the
// text first, then those containing it, each most used first. ↑/↓ pick one, Enter or a click
// adds it; Enter with none picked adds what is typed (a name typed in another case goes to the
// existing tag). A comma also adds what is typed. Backspace in an empty field removes the last tag.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Item } from "../api";
import { useStore } from "../store";
import { undoGroup } from "../history";
import { X } from "../icons";
import { t } from "../i18n";

/** Every tag in the catalog with how many items have it. */
function tagCounts(items: Item[], tagList: string[]) {
  const m = new Map<string, number>();
  for (const t of tagList) m.set(t, 0);
  for (const it of items) if (it.deletedAt === null) for (const t of it.tags) m.set(t, (m.get(t) ?? 0) + 1);
  return m;
}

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
  const tagList = useStore((s) => s.tagList);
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
  const counts = useMemo(() => tagCounts(all, tagList), [all, tagList]);

  const query = q.trim().toLowerCase();
  const suggestions = useMemo(() => {
    const pool = [...counts.entries()].filter(([t]) => !common.includes(t));
    const byUse = (a: [string, number], b: [string, number]) => b[1] - a[1] || a[0].localeCompare(b[0]);
    if (!query) return pool.sort(byUse).slice(0, limit);
    const starts = pool.filter(([t]) => t.toLowerCase().startsWith(query)).sort(byUse);
    const contains = pool.filter(([t]) => !t.toLowerCase().startsWith(query) && t.toLowerCase().includes(query)).sort(byUse);
    return [...starts, ...contains].slice(0, limit);
  }, [counts, common, query, limit]);
  const exact = [...counts.keys()].find((t) => t.toLowerCase() === query);

  useEffect(() => setHi(-1), [query]);
  useEffect(() => {
    listRef.current?.querySelector(".on")?.scrollIntoView({ block: "nearest" });
  }, [hi]);

  const add = (t: string) => {
    let tag = t.trim().replace(/,+$/, "").trim();
    if (!tag) return;
    // A name typed in another case is the existing tag, not a new one.
    tag = [...counts.keys()].find((x) => x.toLowerCase() === tag.toLowerCase()) ?? tag;
    change(ids, `tag:${tag}`, true);
    setQ("");
    input.current?.focus();
  };
  const remove = (t: string) => change(ids, `tag:${t}`, false);

  const open = (inline || focus) && (suggestions.length > 0 || !!query);
  return (
    <div className={`tag-editor ${inline ? "inline" : ""}`}>
      <div className="tag-list">
        {common.map((tag) => (
          <span key={tag} className="tag-chip item-tag">
            <span onClick={() => useStore.getState().setSource({ kind: "tag", tag })}>{tag}</span>
            <button onClick={() => remove(tag)} title={t("Remove tag")}>
              <X size={11} />
            </button>
          </span>
        ))}
      </div>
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
              undoGroup("add tag", async () => parts.forEach(add));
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
              if (hi >= 0 && suggestions[hi]) add(suggestions[hi][0]);
              else if (q.trim()) add(q);
              else onEscape?.();
            } else if (e.key === "Tab" && query && suggestions.length) {
              e.preventDefault();
              add(suggestions[Math.max(0, hi)][0]);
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
            {suggestions.map(([t, n], i) => (
              <button
                key={t}
                className={`tag-suggest-row ${i === hi ? "on" : ""}`}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setHi(i)}
                onClick={() => add(t)}
              >
                <span className="tag-chip item-tag">{t}</span>
                <span className="muted small">{n}</span>
              </button>
            ))}
            {query && !exact && (
              <button
                className="tag-suggest-row new"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => add(q)}
              >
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
