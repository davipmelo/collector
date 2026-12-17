import { useState } from "react";
import {
  ChevronDown,
  ClipboardPaste,
  FileText,
  FolderInput,
  LinkIcon,
  ListRows,
  Graph,
  Plus,
  ImagePlus,
  LayoutGrid,
  Mosaic,
  PanelLeft,
  PanelRight,
  Rescan,
  SelectMode,
  SortIcon,
  Square,
  FitWhole,
  FitFill,
  Trash2,
  Upload,
} from "../icons";
import { useStore } from "../store";
import { useUi, addLinkDialog, emptyTrash, exportZip, importDialog, importFolderDialog, newText } from "../actions";
import { byMeaning, type SortKey } from "../filter";
import { Popover, StepSlider } from "./common";
import { useLayout } from "../layout";
import { t, tn } from "../i18n";
import { openCloud } from "../cloud/state";

/** Thumbnail sizes (px) the mosaic zoom slider snaps to. */
export const ZOOM_STEPS = [100, 140, 190, 250, 330, 440, 560];

/** Each sort with what ascending and descending mean for it, in plain words. */
const SORTS: { key: SortKey; label: string; asc: string; desc: string }[] = [
  { key: "imported", label: "Date added", asc: "Oldest first", desc: "Newest first" },
  { key: "created", label: "Date created", asc: "Oldest first", desc: "Newest first" },
  { key: "rating", label: "Rating", asc: "Lowest first", desc: "Highest first" },
  { key: "name", label: "Name", asc: "A to Z", desc: "Z to A" },
  { key: "size", label: "File size", asc: "Smallest first", desc: "Largest first" },
  { key: "random", label: "Shuffle", asc: "", desc: "" },
];

export function Toolbar({ title, count }: { title: string; count: number }) {
  const view = useStore((s) => s.view);
  const prefs = useStore((s) => s.prefs);
  const focusId = useStore((s) => s.focusId);
  const nSelected = useStore((s) => s.selection.length);
  const selectMode = useStore((s) => s.selectMode);
  const source = useStore((s) => s.source);
  /** Searching by meaning: the order is how close each picture is. */
  const relevance = useStore((s) => byMeaning(s.filters));
  const multi = source.kind === "multi" ? source : null;
  const dupLevel = useStore((s) => s.dupLevel);
  const dupScanning = useStore((s) => s.dupScanning);
  const inTrash = useStore((s) => s.source.kind === "trash");
  const trashCount = useStore((s) => (s.source.kind === "trash" ? s.items.filter((i) => i.deletedAt !== null).length : 0));
  const setPrefs = useStore((s) => s.setPrefs);
  const [importOpen, setImportOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const mod = navigator.userAgent.includes("Mac") ? "⌘" : "Ctrl+";
  const sortInfo = SORTS.find((s) => s.key === prefs.sort.key);
  const auto = useLayout((s) => s.auto);
  const pinned = useLayout((s) => s.pinned);
  const tagOpen = useUi((s) => !!s.tagDialog);
  /** In a narrow window a panel button opens the panel over the gallery instead. */
  const togglePanel = (side: "left" | "right") => {
    const lay = useLayout.getState();
    // The tag panel is in the right panel's place: the button closes it.
    if (side === "right" && tagOpen) return useUi.getState().openTagDialog(null);
    if (lay.auto[side]) lay.pin(side, !lay.pinned[side]);
    else setPrefs(side === "left" ? { showLeft: !prefs.showLeft } : { showRight: !prefs.showRight });
  };
  const leftOn = auto.left ? pinned.left : prefs.showLeft;
  const rightOn = tagOpen || (auto.right ? pinned.right : prefs.showRight);

  return (
    <div className="toolbar" data-tauri-drag-region>
      <div className="tb-left" data-tauri-drag-region>
        <button
          className={`icon-btn ${leftOn ? "" : "dim"}`}
          title={t("Toggle left panel (Tab hides or shows both)")}
          data-panel-toggle
          onClick={() => togglePanel("left")}
        >
          <PanelLeft size={16} />
        </button>
        <div className="tb-title" data-tauri-drag-region>
          <h1 data-tauri-drag-region>{title}</h1>
          <span className="tb-count">{tn(count, "{n} item", "{n} items")}</span>
          {multi && (
            <div className="seg small inline tb-match" title={t("Several folders and tags are open (Ctrl or Shift+click in the left panel)")}>
              <button
                className={multi.mode === "all" ? "on" : ""}
                onClick={() => useStore.getState().setSource({ ...multi, mode: "all" })}
                title={t("Only items in all of them")}
              >
                {t("All")}
              </button>
              <button
                className={multi.mode === "any" ? "on" : ""}
                onClick={() => useStore.getState().setSource({ ...multi, mode: "any" })}
                title={t("Items in any of them")}
              >
                {t("Any")}
              </button>
            </div>
          )}
          {source.kind === "similar" && (
            <>
              <div className="seg small inline tb-match" title={t("How alike two items must be to show up here")}>
                {(
                  [
                    ["strict", t("Strict"), t("Only the same picture, at another size or in another format")],
                    ["normal", t("Normal"), t("Also cropped, zoomed, with bars around it, retouched or in black and white (with the local AI, it finds more of these)")],
                    ["loose", t("Loose"), t("Also more cropped or more changed copies; some may just look alike")],
                  ] as const
                ).map(([level, label, hint]) => (
                  <button key={level} className={dupLevel === level ? "on" : ""} onClick={() => useStore.getState().setDupLevel(level)} title={hint}>
                    {label}
                  </button>
                ))}
              </div>
              <button
                className={`icon-btn tb-rescan ${dupScanning ? "busy" : ""}`}
                disabled={dupScanning}
                onClick={() => useStore.getState().rescanDuplicates()}
                title={dupScanning ? t("Looking for duplicates…") : t("Look for duplicates again")}
              >
                <Rescan size={15} />
              </button>
            </>
          )}
        </div>
      </div>

      <div className="tb-right">
        <div className="seg view-seg">
          <button
            className={view === "mosaic" && prefs.gallery === "mosaic" ? "on" : ""}
            onClick={() => (setPrefs({ gallery: "mosaic" }), useStore.getState().setView("mosaic"))}
            title={t("Mosaic (M)")}
          >
            <Mosaic size={15} />
          </button>
          <button
            className={view === "mosaic" && prefs.gallery === "grid" ? "on" : ""}
            onClick={() => (setPrefs({ gallery: "grid" }), useStore.getState().setView("mosaic"))}
            title={t("Grid (G) · J shows or hides the information")}
          >
            <LayoutGrid size={15} />
          </button>
          <button
            className={view === "mosaic" && prefs.gallery === "list" ? "on" : ""}
            onClick={() => (setPrefs({ gallery: "list" }), useStore.getState().setView("mosaic"))}
            title={t("List (L)")}
          >
            <ListRows size={15} />
          </button>
          <button
            className={view === "mosaic" && prefs.gallery === "cloud" ? "on" : ""}
            onClick={() => openCloud()}
            title={t("Cloud (N): the tags and what they have in common")}
          >
            <Graph size={15} />
          </button>
          <button
            className={view === "single" ? "on" : ""}
            disabled={!focusId}
            onClick={() => useStore.getState().setView("single")}
            title={t("Single item (E)")}
          >
            <Square size={15} />
          </button>
        </div>

        <button
          className={`icon-btn ${selectMode ? "on" : ""}`}
          onClick={() => useStore.getState().setSelectMode(!selectMode)}
          title={selectMode ? t("Leave selection mode (X)") : t("Selection mode (X): click items to select them, then act on all of them")}
        >
          <SelectMode size={16} />
        </button>

        {view === "mosaic" && prefs.gallery === "grid" && (
          <button
            className="icon-btn"
            aria-pressed={prefs.gridWhole}
            onClick={() => setPrefs({ gridWhole: !prefs.gridWhole })}
            title={prefs.gridWhole ? t("Showing whole pictures. Click to fill the squares") : t("Pictures fill the squares (cropped). Click to show them whole")}
          >
            {prefs.gridWhole ? <FitWhole size={16} /> : <FitFill size={16} />}
          </button>
        )}

        {view === "mosaic" && prefs.gallery !== "list" && prefs.gallery !== "cloud" && (
          <StepSlider
            className="zoom-slider"
            steps={ZOOM_STEPS}
            value={prefs.zoom}
            onChange={(zoom) => setPrefs({ zoom })}
            title={t("Thumbnail size")}
            format={(v) => `${v} px`}
          />
        )}

        <div className="pop-anchor">
          <div className="sort-btn">
            <button
              className="ghost-btn sort-dir"
              disabled={relevance || prefs.sort.key === "random"}
              onClick={() => setPrefs({ sort: { ...prefs.sort, desc: !prefs.sort.desc } })}
              title={sortInfo?.asc ? t("{order} — click to reverse", { order: t(prefs.sort.desc ? sortInfo.desc : sortInfo.asc) }) : t("Shuffled")}
            >
              <SortIcon by={prefs.sort.key} desc={prefs.sort.desc} size={15} />
            </button>
            <button className="ghost-btn sort-key" onClick={() => setSortOpen((o) => !o)} disabled={relevance} title={relevance ? t("Searching by meaning: the closest pictures come first") : t("Sort by")}>
              <span className="sort-label">{relevance ? t("Relevance") : sortInfo && t(sortInfo.label)}</span>
              <ChevronDown size={12} className="sort-caret" />
            </button>
          </div>
          <Popover open={sortOpen} onClose={() => setSortOpen(false)} align="right" className="menu-pop">
            {SORTS.map((s) => (
              <button
                key={s.key}
                className={`pop-row ${prefs.sort.key === s.key ? "on" : ""}`}
                onClick={() => {
                  setPrefs({ sort: { ...prefs.sort, key: s.key } });
                  setSortOpen(false);
                }}
              >
                {t(s.label)}
              </button>
            ))}
          </Popover>
        </div>

        {inTrash && (
          <button className="ghost-btn danger" disabled={!trashCount} onClick={() => emptyTrash()} title={t("Permanently delete everything in Trash")}>
            <Trash2 size={15} />
            <span className="btn-label">{t("Empty Trash")}</span>
          </button>
        )}

        <div className="pop-anchor">
          <button className="primary-btn" onClick={() => setImportOpen((o) => !o)} title={t("Add to the catalog: files, a folder, a paste, a text or a link")}>
            <Plus size={15} weight="bold" />
            <span className="btn-label">{t("New")}</span>
          </button>
          <Popover open={importOpen} onClose={() => setImportOpen(false)} align="right" className="menu-pop new-menu">
            <button className="pop-row" onClick={() => (setImportOpen(false), importDialog())}>
              <ImagePlus size={14} /> {t("Import files…")} <span className="kbd ml-auto">{mod}I</span>
            </button>
            <button className="pop-row" onClick={() => (setImportOpen(false), importFolderDialog())}>
              <FolderInput size={14} /> {t("Import a folder…")}
            </button>
            <button className="pop-row" onClick={() => (setImportOpen(false), useStore.getState().paste())}>
              <ClipboardPaste size={14} /> {t("Paste")} <span className="kbd ml-auto">{mod}V</span>
            </button>
            <div className="pop-divider" />
            <button className="pop-row" onClick={() => (setImportOpen(false), newText())}>
              <FileText size={14} /> {t("New text")}
            </button>
            <button className="pop-row" onClick={() => (setImportOpen(false), addLinkDialog())}>
              <LinkIcon size={14} /> {t("Add link…")}
            </button>
          </Popover>
        </div>

        <button
          className="ghost-btn tb-export"
          disabled={!nSelected}
          onClick={() => exportZip(useStore.getState().selection)}
          title={nSelected ? tn(nSelected, "Export the selected item as a ZIP", "Export the {n} selected items as a ZIP") : t("Select items to export them as a ZIP")}
        >
          <Upload size={15} />
          <span className="btn-label">{t("Export")}</span>
        </button>

        <button
          className={`icon-btn ${rightOn ? "" : "dim"}`}
          title={t("Toggle right panel (Tab hides or shows both)")}
          data-panel-toggle
          onClick={() => togglePanel("right")}
        >
          <PanelRight size={16} />
        </button>
      </div>
    </div>
  );
}

