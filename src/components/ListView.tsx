// The list view: one row per item, with columns. It lives inside the gallery (Mosaic.tsx), which
// lays the rows out, shows only those on screen, and handles selection, the selection box,
// dragging and the keyboard exactly as for the mosaic and the grid.
//
// Two row heights (the size slider, J, or ⌘/Alt + wheel): tall rows show a picture and a second
// line with the tags and folders; short rows fit many items at once. A click on a heading sorts
// by it (the same sort as the toolbar's); a right-click chooses the columns; dragging a heading's
// edge makes it wider or narrower. Columns and widths are kept on this computer.

import { memo } from "react";
import { thumbUrl, type Item, type LibInfo } from "../api";
import { aspectLabel, dims, formatBytes, formatDuration, hostOf, kindLabel, LABELS, type SortKey } from "../filter";
import { DEFAULT_LIST_COLS, useStore, type ListColKey } from "../store";
import { useThumbSrc } from "../thumbCache";
import { useUi } from "../actions";
import { itemMenu } from "./menus";
import { StarIcon } from "./common";
import { CheckCircle, Columns, FilePdf, FileText, Film, Folder, Globe, Heart, ImageIcon, Play, SortIcon, TextT } from "../icons";
import { tagHex, tagName } from "../tags";
import { shortDate, watchDrag } from "./Mosaic";
import { t } from "../i18n";

const PAD = 18;

interface ColDef {
  label: () => string;
  /** Sorts by this (the toolbar's sort). */
  sort?: SortKey;
  right?: boolean;
  min: number;
}

const COLS: Record<ListColKey, ColDef> = {
  detail: { label: () => t("Details"), min: 80 },
  kind: { label: () => t("Type"), min: 60 },
  ext: { label: () => t("Format"), min: 50 },
  dims: { label: () => t("Dimensions"), min: 70 },
  size: { label: () => t("Size"), sort: "size", min: 60 },
  rating: { label: () => t("Rating"), sort: "rating", min: 70 },
  label: { label: () => t("Label"), min: 60 },
  tags: { label: () => t("Tags"), min: 80 },
  folders: { label: () => t("Folders"), min: 80 },
  imported: { label: () => t("Added"), sort: "imported", min: 80 },
  created: { label: () => t("Created"), sort: "created", min: 80 },
  site: { label: () => t("Site"), min: 70 },
};
const ALL_KEYS = Object.keys(COLS) as ListColKey[];

/** Room for the check circle (selection mode) and the picture, before the name. */
const lead = (dense: boolean, selectMode: boolean) => (selectMode ? 30 : 0) + (dense ? 30 : 66);

function colStyle(key: string, w: number): React.CSSProperties {
  return { width: `var(--lc-${key}, ${w}px)` };
}

/** The headings, kept at the top while the list scrolls. */
export function ListHead({ width }: { width: number }) {
  const cols = useStore((s) => s.prefs.listCols);
  const sort = useStore((s) => s.prefs.sort);
  const dense = useStore((s) => s.prefs.listDense);
  const selectMode = useStore((s) => s.selectMode);
  const setPrefs = useStore((s) => s.setPrefs);

  const sortBy = (key: SortKey) => {
    if (sort.key === key) setPrefs({ sort: { key, desc: !sort.desc } });
    else setPrefs({ sort: { key, desc: key !== "name" } });
  };
  const arrow = (key: SortKey | undefined) =>
    key && sort.key === key ? <span className="lh-sort"><SortIcon by={sort.key} desc={sort.desc} size={12} /></span> : null;

  const chooseCols = (e: React.MouseEvent, x = e.clientX, y = e.clientY) => {
    e.preventDefault();
    const on = new Set(cols.map((c) => c.key));
    useUi.getState().openMenu(x, y, [
      ...ALL_KEYS.map((key) => ({
        label: COLS[key].label(),
        check: on.has(key),
        onClick: () =>
          setPrefs({
            listCols: on.has(key)
              ? cols.filter((c) => c.key !== key)
              : [...cols, { key, w: DEFAULT_LIST_COLS.find((d) => d.key === key)?.w ?? 110 }],
          }),
      })),
      { divider: true },
      { label: t("Reset Columns"), onClick: () => setPrefs({ listCols: DEFAULT_LIST_COLS }) },
    ]);
  };

  /** Drag a heading's right edge: the width follows live (a CSS variable), and is saved at the end. */
  const resize = (e: React.PointerEvent, key: ListColKey, w0: number) => {
    e.preventDefault();
    e.stopPropagation();
    const host = (e.currentTarget as HTMLElement).closest<HTMLElement>(".mosaic");
    const x0 = e.clientX;
    let w = w0;
    const move = (ev: PointerEvent) => {
      w = Math.max(COLS[key].min, Math.min(600, Math.round(w0 + ev.clientX - x0)));
      host?.style.setProperty(`--lc-${key}`, `${w}px`);
    };
    const up = () => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      document.body.classList.remove("col-resizing");
      host?.style.removeProperty(`--lc-${key}`);
      const now = useStore.getState().prefs.listCols;
      setPrefs({ listCols: now.map((c) => (c.key === key ? { ...c, w } : c)) });
      // The click that ends the drag must not sort.
      const stop = (ev: Event) => ev.stopPropagation();
      window.addEventListener("click", stop, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", stop, true), 0);
    };
    document.body.classList.add("col-resizing");
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
  };

  return (
    <div className="list-head" style={{ marginLeft: PAD, width }} onContextMenu={chooseCols} title={t("Click to sort · right-click to choose the columns")}>
      <span className="lh-lead" style={{ width: lead(dense, selectMode) }} />
      <button className={`lh-cell lh-name ${sort.key === "name" ? "on" : ""}`} onClick={() => sortBy("name")}>
        {t("Name")}
        {arrow("name")}
      </button>
      {cols.map((c) => {
        const def = COLS[c.key];
        if (!def) return null;
        return (
          <div key={c.key} className={`lh-cell ${def.right ? "right" : ""} ${def.sort && sort.key === def.sort ? "on" : ""}`} style={colStyle(c.key, c.w)}>
            {def.sort ? (
              <button onClick={() => sortBy(def.sort!)}>
                {def.label()}
                {arrow(def.sort)}
              </button>
            ) : (
              <span>{def.label()}</span>
            )}
            <span className="lh-grip" onPointerDown={(e) => resize(e, c.key, c.w)} onClick={(e) => e.stopPropagation()} />
          </div>
        );
      })}
      <button
        className="lh-cols"
        title={t("Choose the columns")}
        onClick={(e) => {
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          chooseCols(e, r.right - 200, r.bottom + 4);
        }}
      >
        <Columns size={14} />
      </button>
    </div>
  );
}

/** What a row says about its item in the Details column, by type. */
export function detailOf(it: Item): string {
  const m = it.media;
  switch (it.kind) {
    case "text":
      return (it.text ?? "").split("\n").map((l) => l.trim()).find(Boolean) ?? t("Empty text");
    case "pdf":
      if (m?.locked) return t("Locked with a password");
      if (m?.broken) return t("Could not be read");
      return m?.pages ? (m.pages === 1 ? t("1 page") : t("{n} pages", { n: m.pages })) : "PDF";
    case "link":
      return m?.site || hostOf(it.sourceUrl);
    case "video":
      return formatDuration(it.duration ?? m?.dur) || t("Video");
    case "youtube":
      return "YouTube";
    case "gif":
      return "GIF";
    default: {
      const [w, h] = dims(it);
      return w && h ? aspectLabel(w, h) : "";
    }
  }
}

/** A small icon for each type, for the Type column. */
function KindIcon({ kind }: { kind: string }) {
  const size = 13;
  switch (kind) {
    case "video":
    case "youtube":
      return <Film size={size} />;
    case "gif":
      return <Play size={size} />;
    case "text":
      return <TextT size={size} />;
    case "pdf":
      return <FilePdf size={size} />;
    case "link":
      return <Globe size={size} />;
    default:
      return <ImageIcon size={size} />;
  }
}

const KIND_ONE: Record<string, () => string> = {
  image: () => t("Image"),
  gif: () => "GIF",
  video: () => t("Video"),
  youtube: () => "YouTube",
  text: () => t("Text"),
  pdf: () => "PDF",
  link: () => t("Link"),
};

interface RowProps {
  item: Item;
  pos: { x: number; y: number; w: number; h: number };
  lib: LibInfo;
  dense: boolean;
  selected: boolean;
  focused: boolean;
  selectMode: boolean;
  onClick: (e: React.MouseEvent, id: string) => void;
  onOpen: (id: string) => void;
  onPress?: (e: React.PointerEvent, id: string) => void;
}

export const ListRow = memo(function ListRow({ item, pos, lib, dense, selected, focused, selectMode, onClick, onOpen, onPress }: RowProps) {
  const cols = useStore((s) => s.prefs.listCols);
  const folders = useStore((s) => s.folders);
  const thumb = thumbUrl(lib, item, item.media?.phash ?? 0);
  const shown = useThumbSrc(thumb);
  const [w, h] = dims(item);
  const label = LABELS.find((l) => l.key === item.label);
  const folderNames = item.folders.map((id) => folders.find((f) => f.id === id)?.name).filter(Boolean) as string[];

  const pic = shown ? (
    <img src={shown} draggable={false} alt="" />
  ) : item.kind === "text" ? (
    <FileText size={dense ? 14 : 22} />
  ) : item.kind === "pdf" ? (
    <FilePdf size={dense ? 14 : 22} />
  ) : item.kind === "link" ? (
    item.media?.icon ? <img className="favicon" src={item.media.icon} alt="" /> : <Globe size={dense ? 14 : 22} />
  ) : (
    <span className="lr-ext">{item.ext.toUpperCase()}</span>
  );

  const tagChips = (max: number) =>
    item.tags.slice(0, max).map((id) => {
      const hex = tagHex(id);
      return (
        <span key={id} className={`cap-tag ${hex ? "colored" : ""}`} style={hex ? ({ "--tag-color": hex } as React.CSSProperties) : undefined}>
          {hex && <i className="tag-dot" />}
          {tagName(id)}
        </span>
      );
    });

  const cell = (key: ListColKey): React.ReactNode => {
    switch (key) {
      case "detail":
        return detailOf(item);
      case "kind":
        return (
          <span className={`lr-kind k-${item.kind}`}>
            <KindIcon kind={item.kind} />
            {KIND_ONE[item.kind]?.() ?? kindLabel(item.kind)}
          </span>
        );
      case "ext":
        return item.kind === "youtube" || item.kind === "link" ? "—" : item.ext.toUpperCase();
      case "dims":
        return w && h ? `${w} × ${h}` : "—";
      case "size":
        return item.kind === "youtube" || item.kind === "link" ? "—" : formatBytes(item.size);
      case "rating":
        return (
          <span className="lr-stars">
            {Array.from({ length: 5 }, (_, i) => (
              <StarIcon key={i} filled={i < item.rating} size={10} />
            ))}
          </span>
        );
      case "label":
        return label ? (
          <span className="lr-label">
            <i style={{ background: label.color }} />
            {label.label}
          </span>
        ) : (
          ""
        );
      case "tags":
        return <span className="lr-tags">{tagChips(8)}</span>;
      case "folders":
        return folderNames.join(", ");
      case "imported":
        return shortDate(item.importedAt);
      case "created":
        return item.createdAt ? shortDate(item.createdAt) : "—";
      case "site":
        return hostOf(item.sourceUrl);
    }
  };
  const title = (key: ListColKey): string | undefined => {
    if (key === "tags") return item.tags.map(tagName).join(", ");
    if (key === "folders") return folderNames.join(", ");
    if (key === "detail") return detailOf(item);
    if (key === "site") return item.sourceUrl ?? undefined;
    return undefined;
  };

  return (
    <div
      className={`list-row ${selected ? "selected" : ""} ${focused ? "focused" : ""}`}
      style={{ transform: `translate(${pos.x + PAD}px, ${pos.y + PAD}px)`, width: pos.w, height: pos.h }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        if (onPress) onPress(e, item.id);
        else watchDrag(item.id, e.clientX, e.clientY);
      }}
      onClick={(e) => onClick(e, item.id)}
      onDoubleClick={() => onOpen(item.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        const s = useStore.getState();
        if (!s.selectMode && !s.selection.includes(item.id)) s.select([item.id], item.id, item.id);
        itemMenu(e.clientX, e.clientY, item.id);
      }}
    >
      {selectMode && (
        <span className={`lr-check ${selected ? "on" : ""}`}>{selected ? <CheckCircle size={18} weight="fill" /> : <i />}</span>
      )}
      <span className={`lr-pic k-${item.kind}`}>
        {pic}
        {!dense && (item.kind === "video" || item.kind === "youtube") && (
          <span className="lr-play">
            <Play size={9} fill="currentColor" />
          </span>
        )}
      </span>
      <span className="lr-name">
        <span className="lr-title">
          {item.flag === 1 && <Heart size={11} fill="currentColor" className="lr-fav" />}
          <span className="lr-text" title={item.name}>
            {item.name || t("Untitled")}
          </span>
        </span>
        {!dense && (
          <span className="lr-sub">
            {folderNames.length > 0 && (
              <span className="lr-folders" title={folderNames.join(", ")}>
                <Folder size={11} />
                {folderNames.join(", ")}
              </span>
            )}
            {tagChips(6)}
            {!item.tags.length && !folderNames.length && <span className="cap-none">{detailOf(item)}</span>}
          </span>
        )}
      </span>
      {cols.map((c) =>
        COLS[c.key] ? (
          <span key={c.key} className={`lr-cell c-${c.key} ${COLS[c.key].right ? "right" : ""}`} style={colStyle(c.key, c.w)} title={title(c.key)}>
            {cell(c.key)}
          </span>
        ) : null,
      )}
      {/* Under the headings' columns button, so the columns line up. */}
      <span className="lr-end" />
    </div>
  );
});
