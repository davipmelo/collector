// Possible Duplicates. In the mosaic view: every group as a row to scroll through.
// In the single view: one group at a time, large, side by side.
// In both, each item can be kept (the rest go to Trash and hand over their tags,
// folders and notes), or the group can be marked as not duplicates.

import { useMemo } from "react";
import { ChevronLeft, ChevronRight, Star } from "../icons";
import { originalUrl, thumbUrl, type Item } from "../api";
import { dims, formatBytes } from "../filter";
import { useStore } from "../store";
import { bestOf, keepOne, monoCopies, notDuplicates } from "../duplicates";
import { itemMenu } from "./menus";
import { t, tn } from "../i18n";

/** Groups of the visible items, in the order Possible Duplicates lists them. */
function useGroups(visible: Item[]): Item[][] {
  const groups = useStore((s) => s.similarGroups);
  return useMemo(() => {
    const byId = new Map(visible.map((i) => [i.id, i]));
    return (groups ?? [])
      .map((g) => g.map((id) => byId.get(id)).filter((i): i is Item => !!i))
      .filter((g) => g.length > 1);
  }, [groups, visible]);
}

/** On the picture's corner, so a long name never pushes it out of sight. */
function BestBadge() {
  return (
    <span className="dup-best" title={t("The largest of the group: the most pixels, then the biggest file (in color, if some copies are black and white)")}>
      <Star size={11} weight="fill" /> {t("Best quality")}
    </span>
  );
}

/** On the other corner: this copy is black and white, the others are in color. */
function MonoBadge() {
  return (
    <span className="dup-mono" title={t("A black-and-white copy: the others in the group are in color")}>
      {t("B&W")}
    </span>
  );
}

function Facts({ item }: { item: Item }) {
  const [w, h] = dims(item);
  return (
    <div className="dup-facts">
      <div className="dup-name" title={item.name}>
        {item.name}
      </div>
      <div className="muted small">
        {w && h ? `${w} × ${h}` : t("Size unknown")} · {formatBytes(item.size)} · {item.ext.toUpperCase()}
      </div>
      <div className="muted small">{t("Added {date}", { date: new Date(item.importedAt).toLocaleDateString() })}</div>
    </div>
  );
}

function GroupActions({ group }: { group: Item[] }) {
  return (
    <button className="ghost-btn small" onClick={() => notDuplicates(group)} title={t("These are different images: stop suggesting them")}>
      {t("Not duplicates")}
    </button>
  );
}

/** A click on a picture: selects it, or in selection mode marks/unmarks it and keeps the rest. */
function clickItem(id: string) {
  const s = useStore.getState();
  if (!s.selectMode) return s.select([id], id, id);
  const has = s.selection.includes(id);
  s.select(has ? s.selection.filter((x) => x !== id) : [...s.selection, id], id, id);
}

function openItem(id: string) {
  const s = useStore.getState();
  s.select([id], id, id);
  s.setView("single");
}

/** Mosaic view: all groups, one row each. */
export function DuplicateList({ items }: { items: Item[] }) {
  const groups = useGroups(items);
  const lib = useStore((s) => s.lib)!;
  const thumbVersion = useStore((s) => s.thumbVersion);
  const selection = useStore((s) => s.selection);
  if (!groups.length) return null;
  return (
    <div className="dup-list">
      <div className="dup-intro muted">
        {tn(groups.length, "1 group of items that look the same.", "{n} groups of items that look the same.")}{" "}
        {t("Keep the one you want (the others go to Trash and pass on their tags, folders and notes), or mark the group as not duplicates. Double-click to compare them large.")}
      </div>
      {groups.map((g, gi) => {
        const best = bestOf(g);
        const mono = monoCopies(g);
        return (
          <section key={g.map((i) => i.id).join()} className="dup-group">
            <div className="dup-head">
              <span>
                {t("Group {i} · {n} items", { i: gi + 1, n: g.length })}
              </span>
              <GroupActions group={g} />
            </div>
            <div className="dup-row">
              {g.map((it) => {
                const src = thumbUrl(lib, it, thumbVersion);
                return (
                  <div key={it.id} className={`dup-card ${selection.includes(it.id) ? "selected" : ""}`}>
                    <div
                      className="dup-thumb"
                      onClick={() => clickItem(it.id)}
                      onDoubleClick={() => !useStore.getState().selectMode && openItem(it.id)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        if (!useStore.getState().selectMode) useStore.getState().select([it.id], it.id, it.id);
                        itemMenu(e.clientX, e.clientY, it.id);
                      }}
                    >
                      {src ? <img src={src} alt="" draggable={false} /> : <span className="muted">{it.ext.toUpperCase()}</span>}
                      {it.id === best?.id && <BestBadge />}
                      {mono.has(it.id) && <MonoBadge />}
                    </div>
                    <Facts item={it} />
                    <button className="primary-btn small" onClick={() => keepOne(g, it.id)}>
                      {t("Keep this one")}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Single view: the group of the focused item, large. */
export function DuplicateCompare({ items }: { items: Item[] }) {
  const groups = useGroups(items);
  const focusId = useStore((s) => s.focusId);
  const lib = useStore((s) => s.lib)!;
  const thumbVersion = useStore((s) => s.thumbVersion);
  if (!groups.length) {
    return (
      <div className="viewer empty-note">
        <p>{t("No possible duplicates left.")}</p>
        {useStore.getState().dupLevel !== "loose" && <p className="muted small">{t("To look further, choose Loose at the top.")}</p>}
      </div>
    );
  }
  let gi = groups.findIndex((g) => g.some((i) => i.id === focusId));
  if (gi < 0) gi = 0;
  const g = groups[gi];
  const best = bestOf(g);
  const mono = monoCopies(g);
  const goGroup = (d: number) => {
    const next = groups[gi + d];
    if (next) useStore.getState().select([next[0].id], next[0].id, next[0].id);
  };
  return (
    <div className="viewer dup-compare">
      <div className="viewer-top dup-compare-top">
        <button className="icon-btn" disabled={gi === 0} onClick={() => goGroup(-1)} title={t("Previous group")}>
          <ChevronLeft size={16} />
        </button>
        <span>
          {t("Group {i} of {n}", { i: gi + 1, n: groups.length })}
        </span>
        <button className="icon-btn" disabled={gi === groups.length - 1} onClick={() => goGroup(1)} title={t("Next group")}>
          <ChevronRight size={16} />
        </button>
        <GroupActions group={g} />
      </div>
      <div className="dup-compare-row">
        {g.map((it) => {
          const src = it.kind === "image" ? originalUrl(lib, it) : thumbUrl(lib, it, thumbVersion);
          return (
            <div key={it.id} className={`dup-compare-card ${it.id === focusId ? "focused" : ""}`}>
              <div className="dup-compare-img" onClick={() => useStore.getState().select([it.id], it.id, it.id)}>
                {src && <img src={src} alt="" draggable={false} />}
                {it.id === best?.id && <BestBadge />}
                {mono.has(it.id) && <MonoBadge />}
              </div>
              <Facts item={it} />
              <button className="primary-btn small" onClick={() => keepOne(g, it.id)}>
                {t("Keep this one")}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
