// The ? sheet: every keyboard shortcut, grouped by what it is for.

import { useEffect } from "react";
import { useUi } from "../actions";
import { X } from "../icons";
import { Keys } from "./Guide";
import { t } from "../i18n";

const mac = navigator.userAgent.includes("Mac");
const mod = mac ? "⌘" : "Ctrl";
const shift = mac ? "⇧" : "Shift";
const del = mac ? "⌫" : "Del";

type Row = [string[], string];

function groups(): { title: string; rows: Row[] }[] {
  return [
    {
      title: t("Views"),
      rows: [
        [["M"], t("Mosaic")],
        [["G"], t("Grid")],
        [["L"], t("List")],
        [["N"], t("Cloud of tags")],
        [["E"], t("Single item (double-click too)")],
        [["J"], t("Grid: show information")],
        [["F"], t("Only the pictures")],
        [["Tab"], t("Hide or show the side panels")],
        [["Esc"], t("Back: single view, selection, the place before")],
      ],
    },
    {
      title: t("Moving and selecting"),
      rows: [
        [["←", "→", "↑", "↓"], t("Previous, next, above, below (or W A S D)")],
        [[shift, "←", "→"], t("Select a run of items")],
        [[mod, "A"], t("Select everything shown")],
        [["X"], t("Selection mode (Space marks the item)")],
      ],
    },
    {
      title: t("Marking"),
      rows: [
        [["0", "–", "5"], t("Stars (0 removes them)")],
        [["P"], t("Favorite")],
        [["U"], t("Not a favorite")],
        [["6", "–", "9"], t("Color labels: red, yellow, green, blue")],
        [["T"], t("Tags for the selection")],
        [[del], t("Remove from the open folder or tag (elsewhere: to the Trash)")],
        [[mod, del], t("Move to the Trash")],
      ],
    },
    {
      title: t("Finding"),
      rows: [
        [[mod, "F"], t("Search")],
        [["C"], t("Clear the filters")],
      ],
    },
    {
      title: t("Adding and copying"),
      rows: [
        [[mod, "V"], t("Paste: pictures, files, links, text")],
        [[mod, "I"], t("Import files")],
        [[mod, "C"], t("Copy: the picture, the text or the link (several items: the files)")],
        [[mod, shift, "C"], t("Copy the tags of the selection")],
        [[mod, shift, "V"], t("Paste the copied tags on the selection")],
      ],
    },
    {
      title: t("Single item"),
      rows: [
        [["←", "→"], t("Previous and next item")],
        [["Space"], t("Play or pause a video")],
        [[t("Drag")], t("Move a zoomed picture around")],
        [["C"], t("Save the video frame as a picture")],
        [["PgUp", "PgDn"], t("PDF: previous and next page")],
      ],
    },
    {
      title: t("App"),
      rows: [
        [[mod, "Z"], t("Undo")],
        [[mod, shift, "Z"], t("Redo")],
        [[mod, "O"], t("Open a catalog")],
        [[mod, ","], t("Settings")],
        [["?"], t("This sheet")],
      ],
    },
  ];
}

export function ShortcutsSheet() {
  const open = useUi((s) => s.shortcuts);
  const close = () => useUi.getState().openShortcuts(false);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "?") (e.preventDefault(), e.stopPropagation(), close());
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [open]);
  if (!open) return null;
  return (
    <div className="modal-back" onMouseDown={close}>
      <div className="modal shortcuts-sheet" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{t("Keyboard shortcuts")}</h2>
          <button className="icon-btn" onClick={close} title={t("Close (Esc)")}>
            <X size={15} />
          </button>
        </div>
        <div className="sc-cols">
          {groups().map((g) => (
            <section key={g.title} className="sc-group">
              <h3>{g.title}</h3>
              <div className="guide-keys-grid">
                {g.rows.map(([k, what]) => (
                  <div key={what} style={{ display: "contents" }}>
                    <Keys k={k} />
                    <span>{what}</span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
