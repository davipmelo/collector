import { useState } from "react";
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  ChevronDown,
  ClipboardPaste,
  FolderInput,
  ImagePlus,
  LayoutGrid,
  PanelLeft,
  PanelRight,
  SlidersHorizontal,
  Square,
} from "lucide-react";
import { useStore } from "../store";
import { importDialog, importFolderDialog } from "../actions";
import { activeFilterCount, type SortKey } from "../filter";
import { Popover } from "./common";

const SORTS: { key: SortKey; label: string }[] = [
  { key: "imported", label: "Date added" },
  { key: "created", label: "Date created" },
  { key: "rating", label: "Rating" },
  { key: "name", label: "Name" },
  { key: "size", label: "File size" },
  { key: "random", label: "Shuffle" },
];

export function Toolbar({ title, count }: { title: string; count: number }) {
  const view = useStore((s) => s.view);
  const prefs = useStore((s) => s.prefs);
  const focusId = useStore((s) => s.focusId);
  const showFilters = useStore((s) => s.showFilters);
  const nFilters = useStore((s) => activeFilterCount(s.filters));
  const setPrefs = useStore((s) => s.setPrefs);
  const [importOpen, setImportOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const mod = navigator.userAgent.includes("Mac") ? "⌘" : "Ctrl+";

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
          <input
            className="zoom-slider"
            type="range"
            min={140}
            max={560}
            step={10}
            value={prefs.zoom}
            onChange={(e) => setPrefs({ zoom: Number(e.target.value) })}
            title="Thumbnail size"
          />
        )}

        <div className="pop-anchor">
          <button className="ghost-btn" onClick={() => setSortOpen((o) => !o)} title="Sort">
            {prefs.sort.desc ? <ArrowDownWideNarrow size={15} /> : <ArrowUpNarrowWide size={15} />}
            {SORTS.find((s) => s.key === prefs.sort.key)?.label}
          </button>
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
            <button className="pop-row" onClick={() => setPrefs({ sort: { ...prefs.sort, desc: !prefs.sort.desc } })}>
              {prefs.sort.desc ? "Descending" : "Ascending"} — click to flip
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

        <div className="pop-anchor split">
          <button className="primary-btn" onClick={() => importDialog()} title={`Import files (${mod}I)`}>
            <ImagePlus size={15} /> Import
          </button>
          <button className="primary-btn caret" onClick={() => setImportOpen((o) => !o)}>
            <ChevronDown size={14} />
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
