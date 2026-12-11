// Manage Tags…: every tag in a table, to tidy many at once (color, group, favorite, merge,
// delete), and to write what each tag means (its description, which Tagging's AI reads). Opened from the Tags sort button, a tag's right-click menu, or the right panel.

import { useEffect, useMemo, useState } from "react";
import { useStore } from "../store";
import { useUi } from "../actions";
import { changeTag, changeTags, deleteTags, newTag, newTagGroup, promptMerge, renameTag } from "../tagActions";
import { listedTagIds, sortGroups, tagById, tagCounts, tagHex, tagName } from "../tags";
import { FOLDER_COLORS } from "../folderColor";
import { ArrowDown, ArrowUp, Star, Tag, Trash2, X, ArrowsMerge, Pencil, Plus } from "../icons";
import { tagMenu } from "./menus";
import { t, tn } from "../i18n";

type Col = "name" | "count" | "used" | "group";

export function TagManager() {
  const open = useUi((s) => s.tagManager);
  if (!open) return null;
  return <Manager />;
}

function Manager() {
  const close = () => useUi.getState().openTagManager(false);
  const tags = useStore((s) => s.tags);
  const tagGroups = useStore((s) => s.tagGroups);
  const items = useStore((s) => s.items);
  const [q, setQ] = useState("");
  const [unused, setUnused] = useState(false);
  const [sort, setSort] = useState<{ col: Col; desc: boolean }>({ col: "name", desc: false });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // Esc in a description puts the text back (see DescCell), it doesn't close the window.
      if ((e.target as HTMLElement | null)?.classList?.contains("tm-desc-input")) return;
      if (e.key === "Escape" && !useUi.getState().prompt && !useUi.getState().menu) (e.stopPropagation(), close());
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);

  const counts = useMemo(() => tagCounts(items), [items]);
  const groups = useMemo(() => sortGroups(tagGroups), [tagGroups]);
  const groupName = (id: string | null) => (id ? (groups.find((g) => g.id === id)?.name ?? "") : "");
  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    let ids = listedTagIds(tags, counts);
    if (query) ids = ids.filter((id) => tagName(id).toLowerCase().includes(query));
    if (unused) ids = ids.filter((id) => !counts.get(id));
    const dir = sort.desc ? -1 : 1;
    const name = (id: string) => tagName(id).toLowerCase();
    return ids.sort((a, b) => {
      let d = 0;
      if (sort.col === "count") d = (counts.get(a) ?? 0) - (counts.get(b) ?? 0);
      else if (sort.col === "used") d = (tagById(a)?.lastUsed ?? 0) - (tagById(b)?.lastUsed ?? 0);
      else if (sort.col === "group") d = groupName(tagById(a)?.group ?? null).localeCompare(groupName(tagById(b)?.group ?? null));
      return d * dir || name(a).localeCompare(name(b));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tags, counts, q, unused, sort, groups]);

  // Picked tags that are no longer listed (deleted, merged) drop out.
  useEffect(() => {
    setPicked((p) => {
      const alive = new Set(rows);
      const next = new Set([...p].filter((x) => alive.has(x)));
      return next.size === p.size ? p : next;
    });
  }, [rows]);

  const sel = [...picked];
  const click = (e: React.MouseEvent, id: string) => {
    if (e.shiftKey && anchor) {
      const a = rows.indexOf(anchor),
        b = rows.indexOf(id);
      if (a >= 0 && b >= 0) {
        const run = rows.slice(Math.min(a, b), Math.max(a, b) + 1);
        setPicked(new Set([...picked, ...run]));
        return;
      }
    }
    if (e.metaKey || e.ctrlKey) {
      const next = new Set(picked);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setPicked(next);
    } else setPicked(new Set([id]));
    setAnchor(id);
  };
  const head = (col: Col, label: string, cls = "") => (
    <button className={`tm-th ${cls} ${sort.col === col ? "on" : ""}`} onClick={() => setSort((s) => ({ col, desc: s.col === col ? !s.desc : col !== "name" && col !== "group" }))}>
      {label}
      {sort.col === col && (sort.desc ? <ArrowDown size={10} /> : <ArrowUp size={10} />)}
    </button>
  );
  const unusedCount = useMemo(() => listedTagIds(tags, counts).filter((id) => !counts.get(id)).length, [tags, counts]);
  const allFav = sel.length > 0 && sel.every((id) => tagById(id)?.fav);

  const colorMenu = (e: React.MouseEvent, ids: string[]) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    useUi.getState().openMenu(r.left, r.bottom + 4, [
      { label: t("No color"), onClick: () => changeTags(ids, "color", null) },
      ...FOLDER_COLORS.map((c) => ({ label: c.name, onClick: () => changeTags(ids, "color", c.key) })),
    ]);
  };
  const groupMenu = (e: React.MouseEvent, ids: string[]) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    useUi.getState().openMenu(r.left, r.bottom + 4, [
      { label: t("New Group…"), onClick: () => newTagGroup(ids) },
      { divider: true },
      { label: t("No group"), onClick: () => changeTags(ids, "group", null) },
      ...groups.map((g) => ({ label: g.name, onClick: () => changeTags(ids, "group", g.id) })),
    ]);
  };

  return (
    <div className="modal-back" onMouseDown={close}>
      <div className="modal tag-manager" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{t("Manage Tags")}</h2>
          <button className="icon-btn" onClick={close} title={t("Close (Esc)")}>
            <X size={15} />
          </button>
        </div>
        <div className="tm-tools">
          <input className="field" placeholder={t("Find tag…")} value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
          <label className={`tm-toggle ${unused ? "on" : ""}`} title={t("Tags no item has")}>
            <input type="checkbox" checked={unused} onChange={(e) => setUnused(e.target.checked)} />
            {t("Unused only")} <span className="muted">({unusedCount})</span>
          </label>
          <span className="ml-auto" />
          <button className="ghost-btn small" onClick={() => newTag(false)}>
            <Plus size={13} /> {t("New tag")}
          </button>
          <button className="ghost-btn small" onClick={() => newTagGroup()}>
            <Plus size={13} /> {t("New group")}
          </button>
        </div>
        <div className="tm-table">
          <div className="tm-row tm-headrow">
            <span className="tm-check">
              <input
                type="checkbox"
                checked={rows.length > 0 && sel.length === rows.length}
                ref={(el) => {
                  if (el) el.indeterminate = sel.length > 0 && sel.length < rows.length;
                }}
                onChange={(e) => setPicked(e.target.checked ? new Set(rows) : new Set())}
              />
            </span>
            {head("name", t("Name"), "tm-name")}
            <span className="tm-th tm-desc" title={t("What the tag means, in your words. Tagging's AI reads it to find the pictures that fit.")}>
              {t("Description")}
            </span>
            <span className="tm-th tm-fav">
              <Star size={11} />
            </span>
            {head("group", t("Group"), "tm-group")}
            {head("count", t("Items"), "tm-count")}
            {head("used", t("Last used"), "tm-used")}
          </div>
          <div className="tm-body">
            {rows.map((id) => {
              const tag = tagById(id);
              const hex = tagHex(id);
              const on = picked.has(id);
              const n = counts.get(id) ?? 0;
              return (
                <div
                  key={id}
                  className={`tm-row ${on ? "on" : ""}`}
                  onClick={(e) => click(e, id)}
                  onDoubleClick={() => renameTag(id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    if (!on) setPicked(new Set([id]));
                    tagMenu(e.clientX, e.clientY, id);
                  }}
                >
                  <span className="tm-check" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => {
                        const next = new Set(picked);
                        if (on) next.delete(id);
                        else next.add(id);
                        setPicked(next);
                        setAnchor(id);
                      }}
                    />
                  </span>
                  <span className="tm-name">
                    <button className="tm-color" title={t("Color")} onClick={(e) => (e.stopPropagation(), colorMenu(e, on ? sel : [id]))}>
                      <Tag size={13} weight={tag?.fav ? "fill" : "regular"} style={hex ? { color: hex } : undefined} />
                    </button>
                    <span className="tm-label">{tagName(id)}</span>
                  </span>
                  <DescCell id={id} value={tag?.note ?? ""} />
                  <span className="tm-fav">
                    <button
                      className={`icon-btn tiny ${tag?.fav ? "fav-on" : ""}`}
                      title={tag?.fav ? t("Remove from Favorite Tags") : t("Add to Favorite Tags")}
                      onClick={(e) => (e.stopPropagation(), changeTags(on ? sel : [id], "fav", !tag?.fav))}
                    >
                      <Star size={12} weight={tag?.fav ? "fill" : "regular"} />
                    </button>
                  </span>
                  <span className="tm-group">
                    <button className="tm-group-btn" onClick={(e) => (e.stopPropagation(), groupMenu(e, on ? sel : [id]))}>
                      {groupName(tag?.group ?? null) || <span className="muted">—</span>}
                    </button>
                  </span>
                  <span className={`tm-count ${n ? "" : "muted"}`}>{n.toLocaleString()}</span>
                  <span className="tm-used muted">{tag?.lastUsed ? new Date(tag.lastUsed).toLocaleDateString() : "—"}</span>
                </div>
              );
            })}
            {!rows.length && <div className="muted pad">{q || unused ? t("Nothing matches") : t("No tags yet.")}</div>}
          </div>
        </div>
        <div className="modal-actions tm-actions">
          <span className="muted small">
            {sel.length ? tn(sel.length, "1 tag selected", "{n} tags selected") : t("Click to select · Shift or {mod}+click for several · Double-click to rename", { mod: navigator.userAgent.includes("Mac") ? "⌘" : "Ctrl" })}
          </span>
          <span className="ml-auto" />
          <button className="ghost-btn small" disabled={sel.length !== 1} title={t("Rename the selected tag (or double-click it)")} onClick={() => renameTag(sel[0])}>
            <Pencil size={12} /> {t("Rename…")}
          </button>
          <button className="ghost-btn small" disabled={!sel.length} onClick={(e) => colorMenu(e, sel)}>
            {t("Color")}
          </button>
          <button className="ghost-btn small" disabled={!sel.length} onClick={(e) => groupMenu(e, sel)}>
            {t("Group")}
          </button>
          <button className="ghost-btn small" disabled={!sel.length} onClick={() => changeTags(sel, "fav", !allFav)}>
            <Star size={12} weight={allFav ? "fill" : "regular"} /> {allFav ? t("Unfavorite") : t("Favorite")}
          </button>
          <button className="ghost-btn small" disabled={!sel.length} onClick={() => promptMerge(sel)}>
            <ArrowsMerge size={12} /> {t("Merge…")}
          </button>
          <button className="ghost-btn small danger" disabled={!sel.length} onClick={() => deleteTags(sel)}>
            <Trash2 size={12} /> {t("Delete…")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** A tag's description, written right in its row (Enter or leaving the field saves it). Also in Tagging's list of tags. */
export function DescCell({ id, value, placeholder }: { id: string; value: string; placeholder?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => {
    const next = v.trim();
    if (next !== value.trim()) changeTag(id, "note", next || null);
  };
  return (
    <span className="tm-desc" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <input
        className="tm-desc-input"
        value={v}
        placeholder={placeholder ?? t("Add a description…")}
        title={v || undefined}
        onChange={(e) => setV(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") (e.target as HTMLElement).blur();
          if (e.key === "Escape") {
            setV(value);
            setTimeout(() => (e.target as HTMLElement).blur());
          }
        }}
      />
    </span>
  );
}
