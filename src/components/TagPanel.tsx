// The tag panel (T): every tag at hand beside the picture, never over it. It takes the right
// panel's place while open and follows the selection, so one picture after another can be tagged
// without closing it. The field is ready to type in; ← and → in it go to another picture.

import { useEffect, useMemo, useRef } from "react";
import { useStore } from "../store";
import { useUi } from "../actions";
import { X } from "../icons";
import { t, tn } from "../i18n";
import { PreviewPicture } from "./Inspector";
import { galleryNav } from "./Mosaic";
import { TagEditor } from "./TagEditor";

export function TagPanel() {
  const ids = useUi((s) => s.tagDialog);
  const close = () => useUi.getState().openTagDialog(null);
  const all = useStore((s) => s.items);
  const single = useStore((s) => s.view === "single");
  const selection = useStore((s) => s.selection);
  const last = useRef(selection);
  useEffect(() => {
    if (last.current === selection) return;
    last.current = selection;
    // In selection mode the keys keep marking items, so the field doesn't take them back.
    if (useStore.getState().selectMode) useUi.setState({ tagDialog: selection });
    else useUi.getState().openTagDialog(selection);
  }, [selection]);
  const items = useMemo(() => {
    const set = new Set(ids);
    return all.filter((i) => set.has(i.id));
  }, [ids, all]);

  return (
    <aside className="sidebar right tag-panel" aria-label={t("Tags")}>
      <div className="tag-panel-head">
        <h2>{t("Tags")}</h2>
        {items.length > 1 && <span className="muted small">{tn(items.length, "{n} item", "{n} items")}</span>}
        <button className="icon-btn" onClick={close} title={t("Close (Esc)")}>
          <X size={15} />
        </button>
      </div>
      {items.length ? (
        <>
          {/* In the single view the picture is already large beside the panel. */}
          {!single && <PreviewPicture items={items} />}
          <TagEditor items={items} inline autoFocus limit={30} onEscape={close} onStep={(key, shift) => galleryNav.step?.(key, shift)} />
          <div className="tag-panel-hint">{t("← → other picture · ↑ ↓ pick · Enter add · Esc close")}</div>
        </>
      ) : (
        <p className="muted tag-panel-empty">{t("Select a picture to tag it.")}</p>
      )}
    </aside>
  );
}
