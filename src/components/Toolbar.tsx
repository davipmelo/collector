import { useState } from "react";
import {
  ClipboardPaste,
  Download,
  FolderInput,
  ImagePlus,
  LayoutGrid,
  PanelLeft,
  PanelRight,
  SlidersHorizontal,
  SortAsc,
  SortDesc,
  Square,
  Trash2,
  Upload,
} from "../icons";
import { useStore } from "../store";
import { emptyTrash, exportZip, importDialog, importFolderDialog } from "../actions";
import { activeFilterCount, type SortKey } from "../filter";
import { Popover, StepSlider } from "./common";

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
  const inTrash = useStore((s) => s.source.kind === "trash");
  const trashCount = useStore((s) => (s.source.kind === "trash" ? s.items.filter((i) => i.deletedAt !== null).length : 0));
  const showFilters = useStore((s) => s.showFilters);
  const nFilters = useStore((s) => activeFilterCount(s.filters));
  const setPrefs = useStore((s) => s.setPrefs);
  const [importOpen, setImportOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const mod = navigator.userAgent.includes("Mac") ? "⌘" : "Ctrl+";
  const sortInfo = SORTS.find((s) => s.key === prefs.sort.key);

  return (
    <div className="toolbar" data-tauri-drag-region>
      <div className="tb-left" data-tauri-drag-region>
        <button
          className={`icon-btn ${prefs.showLeft ? "" : "dim"}`}
          title="Toggle left panel"
          onClick={() => setPrefs({ showLeft: !prefs.showLeft })}
        >
          <PanelLeft size={16} />
        </button>
        <div className="tb-title" data-tauri-drag-region>
          <h1 data-tauri-drag-region>{title}</h1>
          <span className="tb-count">{count.toLocaleString()} items</span>
        </div>
      </div>

      <div className="tb-right">
        <div className="seg view-seg">
          <button className={view === "mosaic" ? "on" : ""} onClick={() => useStore.getState().setView("mosaic")} title="Mosaic (G)">
            <LayoutGrid size={15} />
          </button>
          <button
            className={view === "single" ? "on" : ""}
            disabled={!focusId}
            onClick={() => useStore.getState().setView("single")}
            title="Single item (E)"
          >
            <Square size={15} />
          </button>
        </div>

        {view === "mosaic" && (
          <StepSlider
            className="zoom-slider"
            steps={ZOOM_STEPS}
            value={prefs.zoom}
            onChange={(zoom) => setPrefs({ zoom })}
            title="Thumbnail size"
            format={(v) => `${v} px`}
          />
        )}

        <div className="pop-anchor">
          <div className="sort-btn">
            <button
              className="ghost-btn sort-dir"
              disabled={prefs.sort.key === "random"}
              onClick={() => setPrefs({ sort: { ...prefs.sort, desc: !prefs.sort.desc } })}
              title={sortInfo?.asc ? `${prefs.sort.desc ? sortInfo.desc : sortInfo.asc} — click to reverse` : "Shuffled"}
            >
              {prefs.sort.desc ? <SortDesc size={15} /> : <SortAsc size={15} />}
            </button>
            <button className="ghost-btn sort-key" onClick={() => setSortOpen((o) => !o)} title="Sort by">
              {sortInfo?.label}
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
                {s.label}
              </button>
            ))}
            <div className="pop-divider" />
            <button
              className={`pop-row ${!prefs.sort.desc ? "on" : ""}`}
              disabled={prefs.sort.key === "random"}
              onClick={() => setPrefs({ sort: { ...prefs.sort, desc: false } })}
            >
              <SortAsc size={14} /> Ascending{sortInfo?.asc ? ` · ${sortInfo.asc}` : ""}
            </button>
            <button
              className={`pop-row ${prefs.sort.desc ? "on" : ""}`}
              disabled={prefs.sort.key === "random"}
              onClick={() => setPrefs({ sort: { ...prefs.sort, desc: true } })}
            >
              <SortDesc size={14} /> Descending{sortInfo?.desc ? ` · ${sortInfo.desc}` : ""}
            </button>
          </Popover>
        </div>

        <button
          className={`ghost-btn ${showFilters ? "on" : ""}`}
          onClick={() => useStore.setState({ showFilters: !showFilters })}
          title="Filters"
        >
          <SlidersHorizontal size={15} /> Filters
          {nFilters > 0 && <span className="pill">{nFilters}</span>}
        </button>

        {inTrash && (
          <button className="ghost-btn danger" disabled={!trashCount} onClick={() => emptyTrash()} title="Permanently delete everything in Trash">
            <Trash2 size={15} /> Empty Trash
          </button>
        )}

        <button
          className="ghost-btn"
          disabled={!nSelected}
          onClick={() => exportZip(useStore.getState().selection)}
          title={nSelected ? `Export the ${nSelected} selected item${nSelected > 1 ? "s" : ""} as a ZIP` : "Select items to export them as a ZIP"}
        >
          <Upload size={15} /> Export
        </button>

        <div className="pop-anchor">
          <button className="primary-btn" onClick={() => setImportOpen((o) => !o)} title={`Import (${mod}I opens the file picker)`}>
            <Download size={15} /> Import
          </button>
          <Popover open={importOpen} onClose={() => setImportOpen(false)} align="right" className="menu-pop">
            <button className="pop-row" onClick={() => (setImportOpen(false), importDialog())}>
              <ImagePlus size={14} /> Import files…
            </button>
            <button className="pop-row" onClick={() => (setImportOpen(false), importFolderDialog())}>
              <FolderInput size={14} /> Import a folder…
            </button>
            <button className="pop-row" onClick={() => (setImportOpen(false), useStore.getState().paste())}>
              <ClipboardPaste size={14} /> Paste from clipboard <span className="kbd">{mod}V</span>
            </button>
          </Popover>
        </div>

        <button
          className={`icon-btn ${prefs.showRight ? "" : "dim"}`}
          title="Toggle right panel"
          onClick={() => setPrefs({ showRight: !prefs.showRight })}
        >
          <PanelRight size={16} />
        </button>
      </div>
    </div>
  );
}
