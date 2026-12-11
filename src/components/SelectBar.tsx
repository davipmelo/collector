// Selection mode's bar, along the bottom of the gallery: how many items are marked, and what
// to do with them (tag, file in a folder, favorite, more, Trash). Done (or X, or Esc) leaves.

import { Check, DotsThree, Folder, Heart, RotateCcw, Tag, Trash2, X } from "../icons";
import { acceptForTag, rejectForTag } from "../ai";
import { tagName } from "../tags";
import { useStore } from "../store";
import { getVisibleOrder, openingAbove, restore, trash, useUi } from "../actions";
import { folderPickMenu, itemMenu } from "./menus";
import { t, tn } from "../i18n";

export function SelectBar() {
  const on = useStore((s) => s.selectMode);
  const view = useStore((s) => s.view);
  const selection = useStore((s) => s.selection);
  const items = useStore((s) => s.items);
  const inTrash = useStore((s) => s.source.kind === "trash");
  const taggingTag = useStore((s) => (s.source.kind === "tagging" ? s.source.tag : null));
  if (!on || view !== "mosaic") return null;
  const n = selection.length;
  const sel = new Set(selection);
  const chosen = items.filter((i) => sel.has(i.id));
  const allFav = n > 0 && chosen.every((i) => i.flag === 1);
  const st = () => useStore.getState();
  /** Opens a menu just above the button that was clicked. */
  const above = (e: React.MouseEvent, open: (x: number, y: number) => void) => {
    const r = e.currentTarget.getBoundingClientRect();
    openingAbove(() => open(r.left, r.top - 8));
  };
  const shown = getVisibleOrder();
  const shownAllMarked = shown.length > 0 && shown.every((id) => sel.has(id));
  return (
    <div className="select-bar" onMouseDown={(e) => e.stopPropagation()}>
      <span className="sb-count">{n ? tn(n, "1 selected", "{n} selected") : t("Click items to select them")}</span>
      <button
        className="ghost-btn small"
        onClick={() => {
          // Adds what is shown here to the marks (marks from other places stay).
          st().select([...new Set([...selection, ...getVisibleOrder()])]);
        }}
        disabled={shownAllMarked}
        title={t("Select everything shown here (Ctrl+A)")}
      >
        {t("Select all")}
      </button>
      <button className="ghost-btn small" disabled={!n} onClick={() => st().select([], null, null)} title={t("Unmark every item")}>
        {t("Select none")}
      </button>
      <span className="sb-sep" />
      {taggingTag && (
        <>
          <button className="ghost-btn small" disabled={!n} onClick={() => rejectForTag(selection)} title={t("These pictures don't fit this tag: they leave the list and are not suggested for it again")}>
            <X size={13} /> {t("Doesn't fit")}
          </button>
          <button className="primary-btn small" disabled={!n} onClick={() => acceptForTag(selection)}>
            <Check size={14} /> {t("Add “{tag}”", { tag: tagName(taggingTag) })}
          </button>
          <span className="sb-sep" />
        </>
      )}
      {!inTrash && !taggingTag && (
        <>
          <button className="ghost-btn small" disabled={!n} onClick={() => useUi.getState().openTagDialog(selection)}>
            <Tag size={13} /> {t("Tag…")}
          </button>
          <button className="ghost-btn small" disabled={!n} onClick={(e) => above(e, (x, y) => folderPickMenu(x, y, selection))}>
            <Folder size={13} /> {t("Folder…")}
          </button>
          <button className="ghost-btn small" disabled={!n} onClick={() => st().change(selection, "flag", allFav ? 0 : 1)} title={allFav ? t("Remove from Favorites") : t("Add to Favorites")}>
            <Heart size={13} fill={allFav ? "currentColor" : undefined} />
          </button>
        </>
      )}
      <button
        className="ghost-btn small"
        disabled={!n}
        title={t("Rating, color label, copy, export…")}
        onClick={(e) => above(e, (x, y) => itemMenu(x, y, selection[0]))}
      >
        <DotsThree size={15} weight="bold" />
      </button>
      {inTrash ? (
        <button className="ghost-btn small" disabled={!n} onClick={() => restore(selection)}>
          <RotateCcw size={13} /> {t("Restore")}
        </button>
      ) : (
        <button className="ghost-btn small danger" disabled={!n} onClick={() => trash(selection)} title={t("Move to Trash")}>
          <Trash2 size={13} />
        </button>
      )}
      <span className="sb-sep" />
      <button className="ghost-btn small" onClick={() => st().setSelectMode(false)} title={t("Leave selection mode (X or Esc). The items stay selected.")}>
        <X size={13} /> {t("Done")}
      </button>
    </div>
  );
}
