import { getVersion } from "@tauri-apps/api/app";
import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { BrandMark } from "./common";
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Folder as FolderIcon,
  FolderOpen,
  FolderX,
  Hash,
  Heart,
  Images,
  Imports,
  Plus,
  Settings,
  SmartBin,
  SmartFolder,
  SortAsc,
  SortDesc,
  Sparkle,
  Tag,
  Trash2,
} from "../icons";
import type { Bin, Folder, Kind } from "../api";
import { binMatcher, folderTree, parseRules } from "../bins";
import type { Source } from "../filter";
import { useStore } from "../store";
import { newFolder, useUi } from "../actions";
import { mergeTags, newTag, newTagGroup, setTagsGroup } from "../tagActions";
import { batchWhen, importBatches, type Batch } from "../batches";
import { kindLabel } from "../filter";
import { listedTagIds, sortGroups, sortTagIds, tagById, tagHex, tagName } from "../tags";
import { ask } from "@tauri-apps/plugin-dialog";
import { catalogMenu } from "../catalog";
import { binMenu, folderMenu, tagGroupMenu, tagMenu, tagSortMenu, trashMenu } from "./menus";
import { FOLDER_COLORS, folderColor } from "../folderColor";
import { useDrop } from "./dropState";
import { t } from "../i18n";

// ----- picking several folders and tags (Ctrl/Cmd adds or removes one, Shift a run) -----

type Pick = { type: "folder"; id: string } | { type: "tag"; tag: string };
const samePick = (a: Pick, b: Pick) => (a.type === "folder" ? b.type === "folder" && a.id === b.id : b.type === "tag" && a.tag === b.tag);
/** The folders and tags making up the open place. */
function picksOf(src: Source): Pick[] {
  if (src.kind === "folder") return [{ type: "folder", id: src.id }];
  if (src.kind === "tag") return [{ type: "tag", tag: src.tag }];
  if (src.kind === "multi") return [...src.folders.map((id) => ({ type: "folder" as const, id })), ...src.tags.map((tag) => ({ type: "tag" as const, tag }))];
  return [];
}
function sourceOf(picks: Pick[], mode: "any" | "all"): Source {
  if (!picks.length) return { kind: "all" };
  if (picks.length === 1) return picks[0].type === "folder" ? { kind: "folder", id: picks[0].id } : { kind: "tag", tag: picks[0].tag };
  return {
    kind: "multi",
    folders: picks.flatMap((p) => (p.type === "folder" ? [p.id] : [])),
    tags: picks.flatMap((p) => (p.type === "tag" ? [p.tag] : [])),
    mode,
  };
}
/** The last folder or tag clicked: where a Shift+click run starts. */
let pickAnchor: Pick | null = null;
/** Folders and tags in the order the left panel shows them (Shift+click takes the ones between). */
const shownOrder: { folder: Pick[]; tag: Pick[] } = { folder: [], tag: [] };

function pickClick(e: React.MouseEvent, p: Pick) {
  const s = useStore.getState();
  const mode = s.source.kind === "multi" ? s.source.mode : "all";
  const cur = picksOf(s.source);
  if (e.ctrlKey || e.metaKey) {
    const next = cur.some((x) => samePick(x, p)) ? cur.filter((x) => !samePick(x, p)) : [...cur, p];
    pickAnchor = p;
    s.setSource(sourceOf(next, mode));
    return;
  }
  if (e.shiftKey && pickAnchor && pickAnchor.type === p.type) {
    const order = shownOrder[p.type];
    const a = order.findIndex((x) => samePick(x, pickAnchor!));
    const b = order.findIndex((x) => samePick(x, p));
    if (a >= 0 && b >= 0) {
      const run = order.slice(Math.min(a, b), Math.max(a, b) + 1);
      // The run replaces the picks of its kind; picks of the other kind stay.
      s.setSource(sourceOf([...cur.filter((x) => x.type !== p.type), ...run], mode));
      return;
    }
  }
  pickAnchor = p;
  s.setSource(sourceOf([p], mode));
}

function same(a: Source, b: Source) {
  if (a.kind !== b.kind) return false;
  if (a.kind === "folder" && b.kind === "folder") return a.id === b.id;
  if (a.kind === "tag" && b.kind === "tag") return a.tag === b.tag;
  if (a.kind === "bin" && b.kind === "bin") return a.id === b.id;
  if (a.kind === "batch" && b.kind === "batch") return a.key === b.key;
  return true;
}

function NavItem({
  icon,
  label,
  count,
  source,
  extra,
  mark,
  drop,
  hint,
  pick,
}: {
  icon: React.ReactNode;
  label: string;
  count?: number;
  source: Source;
  extra?: React.ReactNode;
  /** Right after the name (a favorite tag's star); stays visible when the name is cut. */
  mark?: React.ReactNode;
  /** Items can be dropped here: "tag:<name>" or "favorites". */
  drop?: string;
  /** What this list holds, shown on hover. */
  hint?: string;
  /** A tag: Ctrl/Shift+click picks several. */
  pick?: Pick;
}) {
  const tagDropOn = useTagDrag((s) => !!drop && s.over === drop);
  const current = useStore((s) => s.source);
  const dropOn = useDrop((s) => (drop ? s.target === drop : false));
  const active = pick ? picksOf(current).some((x) => samePick(x, pick)) : same(current, source);
  return (
    <div
      className={`nav-item ${active ? "active" : ""} ${dropOn || tagDropOn ? "drop" : ""}`}
      data-drop={drop}
      title={hint}
      onClick={(e) => (pick ? pickClick(e, pick) : useStore.getState().setSource(source))}
    >
      <span className="nav-icon">{icon}</span>
      {mark ? (
        <span className="nav-label-wrap">
          <span className="nav-label">{label}</span>
          {mark}
        </span>
      ) : (
        <span className="nav-label">{label}</span>
      )}
      {extra}
      {count !== undefined && <span className="nav-count">{count}</span>}
    </div>
  );
}

/** The installed version, beside the name. */
function AppVersion() {
  const [v, setV] = useState("");
  useEffect(() => {
    getVersion().then(setV, () => {});
  }, []);
  return v ? <span className="brand-version">{v}</span> : null;
}

export function Sidebar() {
  const items = useStore((s) => s.items);
  const folders = useStore((s) => s.folders);
  const tags = useStore((s) => s.tags);
  const tagGroups = useStore((s) => s.tagGroups);
  const tagSort = useStore((s) => s.prefs.tagSort);
  const favFirst = useStore((s) => s.prefs.tagFavFirst);
  const lib = useStore((s) => s.lib)!;
  const platform = useStore((s) => s.app?.platform);
  const [tagQuery, setTagQuery] = useState("");
  const [newAt, setNewAt] = useState<{ x: number; y: number } | null>(null);
  const [newTagAt, setNewTagAt] = useState<{ x: number; y: number } | null>(null);
  const bins = useStore((s) => s.bins);
  const binsOpen = useStore((s) => s.expanded["smart-bins"] !== false);
  // How many items each smart bin has right now.
  const binCounts = useMemo(() => {
    const tree = folderTree(folders);
    const m = new Map<string, number>();
    for (const b of bins) {
      const test = binMatcher(parseRules(b.rules), tree);
      let n = 0;
      for (const it of items) if (test(it)) n++;
      m.set(b.id, n);
    }
    return m;
  }, [bins, items, folders]);
  // Number of groups of look-alike items (searched in the background).
  const dupGroups = useStore((s) => s.similarGroups?.length ?? null);

  const counts = useMemo(() => {
    const now = Date.now();
    let all = 0,
      uncategorized = 0,
      untagged = 0,
      recent = 0,
      favorites = 0,
      trash = 0;
    const folder = new Map<string, number>();
    const tags = new Map<string, number>();
    for (const it of items) {
      if (it.deletedAt !== null) {
        trash++;
        continue;
      }
      all++;
      if (!it.folders.length) uncategorized++;
      if (!it.tags.length) untagged++;
      if (now - it.importedAt < 7 * 86400000) recent++;
      if (it.flag === 1) favorites++;
      for (const f of it.folders) folder.set(f, (folder.get(f) ?? 0) + 1);
      for (const t of it.tags) tags.set(t, (tags.get(t) ?? 0) + 1);
    }
    return { all, uncategorized, untagged, recent, favorites, trash, folder, tags };
  }, [items]);

  const folderDragging = useFolderDrag((s) => !!s.id);
  const folderTopOver = useFolderDrag((s) => s.over === "top");
  const children = useMemo(() => {
    const m = new Map<string | null, Folder[]>();
    const ids = new Set(folders.map((f) => f.id));
    const byId = new Map(folders.map((f) => [f.id, f]));
    for (const f of folders) {
      const p = f.parent && ids.has(f.parent) ? f.parent : null;
      if (!m.has(p)) m.set(p, []);
      m.get(p)!.push(f);
    }
    return { tree: m, byId };
  }, [folders]);

  // Items in a folder or any of its subfolders, each item counted once: what a collapsed folder shows.
  const folderTotals = useMemo(() => {
    const out = new Map<string, number>();
    for (const it of items) {
      if (it.deletedAt !== null || !it.folders.length) continue;
      const seen = new Set<string>();
      for (const id of it.folders) {
        // Up to the top folder; it stops at a folder already counted (also guards against a parent loop).
        for (let f = children.byId.get(id); f && !seen.has(f.id); f = f.parent ? children.byId.get(f.parent) : undefined) seen.add(f.id);
      }
      for (const id of seen) out.set(id, (out.get(id) ?? 0) + 1);
    }
    return out;
  }, [items, children]);

  // Every tag in the order chosen, then split by group (groups in their order, the rest last).
  const allTags = useMemo(
    () => sortTagIds(listedTagIds(tags, counts.tags), (id) => counts.tags.get(id) ?? 0, tagSort, favFirst),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tags, counts.tags, tagSort, favFirst],
  );
  const tagTotal = allTags.length;
  const q = tagQuery.trim().toLowerCase();
  const shownTags = q ? allTags.filter((id) => tagName(id).toLowerCase().includes(q)) : allTags;
  const groups = useMemo(() => sortGroups(tagGroups), [tagGroups]);
  const groupIds = new Set(groups.map((g) => g.id));
  const inGroup = (id: string) => {
    const g = tagById(id)?.group;
    return g && groupIds.has(g) ? g : null;
  };
  const tagList = shownTags.map((id) => [id, counts.tags.get(id) ?? 0] as [string, number]);

  // What Shift+click runs over: the folders as shown (open ones with their subfolders), and the tags.
  const expandedMap = useStore((s) => s.expanded);
  const flat: Pick[] = [];
  const walk = (parent: string | null) => {
    for (const f of children.tree.get(parent) ?? []) {
      flat.push({ type: "folder", id: f.id });
      if (expandedMap[f.id]) walk(f.id);
    }
  };
  walk(null);
  shownOrder.folder = flat;
  const expandedGroups = expandedMap;
  const grouped = groups.map((g) => ({ g, ids: tagList.filter(([id]) => inGroup(id) === g.id) }));
  const loose = tagList.filter(([id]) => !inGroup(id));
  const groupOpen = (id: string) => !!q || expandedGroups[`tg:${id}`] !== false;
  shownOrder.tag = [...grouped.flatMap(({ g, ids }) => (groupOpen(g.id) ? ids : [])), ...loose].map(([tag]) => ({ type: "tag", tag }));
  const tagRow = ([id, n]: [string, number], indent = false) => (
    <TagRow key={id} id={id} count={n} indent={indent} />
  );

  return (
    <aside className="sidebar left">
      <div className={`brand ${platform === "macos" ? "mac" : ""}`} data-tauri-drag-region>
        <button
          className="brand-btn"
          title={t("Catalog menu")}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            catalogMenu(r.left, r.bottom + 4);
          }}
        >
          <BrandMark />
          <span className="brand-name">Collector</span>
          <AppVersion />
          <ChevronDown size={12} className="brand-caret" />
        </button>
      </div>

      <div className="side-scroll">
        <div className="side-section">
          <NavItem icon={<Images size={15} />} label={t("All Items")} count={counts.all} source={{ kind: "all" }} hint={t("Everything in this catalog, except what is in Trash")} />
          <NavItem icon={<Clock size={15} />} label={t("Recently Added")} count={counts.recent} source={{ kind: "recent" }} hint={t("Items added to the catalog in the last 7 days")} />
          <ImportsList />
          <NavItem icon={<Heart size={15} />} label={t("Favorites")} count={counts.favorites} source={{ kind: "favorites" }} drop="favorites" hint={t("Items marked as favorite (P adds, U removes). Drop items here to add them")} />
          <NavItem icon={<FolderX size={15} />} label={t("Uncategorized")} count={counts.uncategorized} source={{ kind: "uncategorized" }} hint={t("Items that are not in any folder")} />
          <NavItem icon={<Hash size={15} />} label={t("Untagged")} count={counts.untagged} source={{ kind: "untagged" }} hint={t("Items that have no tags yet")} />
          <NavItem icon={<Sparkle size={15} />} label={t("Tagging")} source={{ kind: "tagging", tag: null }} hint={t("Pick a tag and the local AI shows the pictures that look like they fit it, to tag many at once")} />
          <NavItem icon={<Copy size={15} />} label={t("Possible Duplicates")} count={dupGroups ?? undefined} source={{ kind: "similar" }} hint={t("Groups of items that look the same or nearly the same, to review and clean up")} />
          <div
            onContextMenu={(e) => {
              e.preventDefault();
              trashMenu(e.clientX, e.clientY);
            }}
          >
            <NavItem icon={<Trash2 size={15} />} label={t("Trash")} count={counts.trash} source={{ kind: "trash" }} hint={t("Deleted items, until you empty the Trash")} />
          </div>
        </div>

        <div className="side-section">
          <div className={`side-head ${folderTopOver ? "folder-top-drop" : ""}`} data-folder-drop="top" title={folderDragging ? t("Drop here to make it a top folder") : undefined}>
            <span>{t("Folders")}</span>
            <button
              className="icon-btn"
              title={t("New folder or smart bin")}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setNewAt(newAt ? null : { x: r.left, y: r.bottom + 6 });
              }}
            >
              <Plus size={14} />
            </button>
            {newAt && (
              <NewChooser at={newAt} onClose={() => setNewAt(null)}>
                <button className="new-pop-row" onClick={() => (setNewAt(null), newFolder(null))}>
                  <span className="new-pop-icon">
                    <FolderIcon size={18} />
                  </span>
                  <span className="new-pop-text">
                    <b>{t("Folder")}</b>
                    <span>{t("Put items in it yourself.")}</span>
                  </span>
                </button>
                <button className="new-pop-row" onClick={() => (setNewAt(null), useUi.getState().openBinEditor({ id: null }))}>
                  <span className="new-pop-icon">
                    <SmartBin size={18} />
                  </span>
                  <span className="new-pop-text">
                    <b>{t("Smart Bin")}</b>
                    <span>{t("Fills itself with the items that match your rules.")}</span>
                  </span>
                </button>
              </NewChooser>
            )}
          </div>
          {bins.length > 0 && (
            <>
              <div
                className="nav-item folder smart-group"
                style={{ paddingLeft: 10 }}
                onClick={() => useStore.getState().toggleExpanded("smart-bins", !binsOpen)}
              >
                <span className={`twisty ${binsOpen ? "open" : ""}`}>
                  <ChevronRight size={12} />
                </span>
                <span className="nav-icon">
                  {binsOpen ? <FolderOpen size={15} /> : <SmartFolder size={15} />}
                </span>
                <span className="nav-label">{t("Smart Bins")}</span>
                <span className="nav-count">{bins.length}</span>
              </div>
              {binsOpen && (
                <div className="folder-children" style={{ "--guide-x": "17px" } as React.CSSProperties}>
                  {bins.map((b) => (
                    <BinRow key={b.id} bin={b} count={binCounts.get(b.id) ?? 0} />
                  ))}
                </div>
              )}
            </>
          )}
          {(children.tree.get(null) ?? []).map((f) => (
            <FolderRow key={f.id} folder={f} depth={0} tree={children.tree} byId={children.byId} counts={counts.folder} totals={folderTotals} />
          ))}
          {!folders.length && !bins.length && (
            <button className="side-empty" onClick={() => newFolder(null)}>
              <Plus size={13} /> {t("Create your first folder")}
            </button>
          )}
        </div>

        <div className="side-section">
          <div className="side-head">
            <span>
              {t("Tags")}{tagTotal > 0 && <span className="side-head-count">({tagTotal})</span>}
            </span>
            <span className="side-head-tools">
              <button
                className="icon-btn"
                title={tagSort === "count" ? t("Tags by number of items") : t("Tags by name")}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  tagSortMenu(r.left, r.bottom + 4);
                }}
              >
                {tagSort === "count" ? <SortDesc size={14} /> : <SortAsc size={14} />}
              </button>
              <button
                className="icon-btn"
                title={t("New tag or tag group")}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setNewTagAt(newTagAt ? null : { x: r.left, y: r.bottom + 6 });
                }}
              >
                <Plus size={14} />
              </button>
              <button className="icon-btn" title={t("Manage Tags…")} onClick={() => useUi.getState().openTagManager(true)}>
                <Settings size={14} />
              </button>
            </span>
            {newTagAt && (
              <NewChooser at={newTagAt} onClose={() => setNewTagAt(null)}>
                <button className="new-pop-row" onClick={() => (setNewTagAt(null), newTag())}>
                  <span className="new-pop-icon">
                    <Tag size={18} />
                  </span>
                  <span className="new-pop-text">
                    <b>{t("Tag")}</b>
                    <span>{t("A word you put on items to find them later.")}</span>
                  </span>
                </button>
                <button className="new-pop-row" onClick={() => (setNewTagAt(null), newTagGroup())}>
                  <span className="new-pop-icon">
                    <FolderIcon size={18} />
                  </span>
                  <span className="new-pop-text">
                    <b>{t("Tag Group")}</b>
                    <span>{t("Keeps related tags together, like “People” or “Places”.")}</span>
                  </span>
                </button>
              </NewChooser>
            )}
          </div>
          {tagTotal > 8 && (
            <input
              className="side-search"
              placeholder={t("Find tag…")}
              value={tagQuery}
              onChange={(e) => setTagQuery(e.target.value)}
            />
          )}
          {grouped.map(({ g, ids }) =>
            q && !ids.length ? null : (
              <div key={g.id}>
                <TagGroupRow id={g.id} name={g.name} color={g.color} count={ids.length} open={groupOpen(g.id)} />
                {groupOpen(g.id) && ids.map((x) => tagRow(x, true))}
              </div>
            ),
          )}
          {groups.length > 0 && loose.length > 0 && !q && <div className="tag-loose-head" data-tag-drop="group:">{t("Other tags")}</div>}
          {loose.map((x) => tagRow(x))}
          {q && !tagList.length && <div className="side-note">{t("No tag matches “{q}”", { q: tagQuery.trim() })}</div>}
          {!tagTotal && <div className="side-note">{t("Tags you add to items show up here. Use + to create one now.")}</div>}
        </div>
      </div>

      <div className="side-foot">
        <div className="lib-chip" title={lib.path}>
          <span className="sync-dot" />
          <span className="lib-name">{lib.name}</span>
        </div>
        <button className="icon-btn" title={t("Settings")} onClick={() => useStore.getState().setSettings(true)}>
          <Settings size={16} />
        </button>
      </div>
    </aside>
  );
}

// ----- imports: the items that came in together (see batches.ts) -----

const IMPORTS_STEP = 12;
/** Smaller imports (a paste, a few files) are left out of the list. */
const BATCH_MIN = 10;

/** What an import brought: "12 Images, 3 Videos". */
function batchSummary(b: Batch) {
  return Object.entries(b.kinds)
    .sort((x, y) => (y[1] ?? 0) - (x[1] ?? 0))
    .map(([k, n]) => `${n} ${kindLabel(k as Kind)}`)
    .join(", ");
}

/** "Import Batches" in the left panel (only imports of BATCH_MIN items or more): opens into the list of imports, newest first; each one shows its items. */
function ImportsList() {
  const items = useStore((s) => s.items);
  const folders = useStore((s) => s.folders);
  const open = useStore((s) => !!s.expanded["imports"]);
  const current = useStore((s) => (s.source.kind === "batch" ? s.source.key : null));
  const [shown, setShown] = useState(IMPORTS_STEP);
  const batches = useMemo(() => (open || current ? importBatches(items).filter((b) => b.ids.length >= BATCH_MIN) : []), [items, open, current]);
  return (
    <>
      {/* Lined up with the lists above it; the arrow that opens it is on the right. */}
      <div
        className="nav-item imports-head"
        title={t("Imports of {n} items or more, newest first: click one to see what came in with it", { n: BATCH_MIN })}
        onClick={() => useStore.getState().toggleExpanded("imports", !open)}
      >
        <span className="nav-icon">
          <Imports size={15} />
        </span>
        <span className="nav-label">{t("Import Batches")}</span>
        <span className={`twisty ${open ? "open" : ""}`}>
          <ChevronRight size={12} />
        </span>
      </div>
      {open && (
        <div className="folder-children" style={{ "--guide-x": "17px" } as React.CSSProperties}>
          {batches.slice(0, shown).map((b) => {
            const folder = b.folder ? folders.find((f) => f.id === b.folder)?.name : null;
            const summary = batchSummary(b);
            return (
              <div
                key={b.key}
                className={`nav-item folder import-row ${current === b.key ? "active" : ""}`}
                style={{ paddingLeft: 24 }}
                title={folder ? `${summary} · ${t("in “{name}”", { name: folder })}` : summary}
                onClick={() => useStore.getState().setSource({ kind: "batch", key: b.key })}
              >
                <span className="twisty hidden">
                  <ChevronRight size={12} />
                </span>
                <span className="nav-label">{batchWhen(b.start)}</span>
                <span className="nav-count">{b.ids.length}</span>
              </div>
            );
          })}
          {batches.length > shown && (
            <button className="side-more" onClick={() => setShown(shown + IMPORTS_STEP * 2)}>
              {t("Show more ({n})", { n: batches.length - shown })}
            </button>
          )}
          {!batches.length && <div className="side-note">{t("No imports of 10 items or more yet.")}</div>}
        </div>
      )}
    </>
  );
}

/** The "+" next to Folders: a new folder or a new smart bin. */
function NewChooser({ at, onClose, children }: { at: { x: number; y: number }; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") (e.stopPropagation(), onClose());
    };
    // After the click that opened it.
    const t = setTimeout(() => window.addEventListener("mousedown", down));
    window.addEventListener("keydown", key, true);
    return () => {
      clearTimeout(t);
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key, true);
    };
  }, [onClose]);
  return (
    <div ref={ref} className="new-pop" style={{ left: Math.max(8, at.x - 12), top: at.y }}>
      {children}
    </div>
  );
}

function BinRow({ bin, count }: { bin: Bin; count: number }) {
  const active = useStore((s) => s.source.kind === "bin" && s.source.id === bin.id);
  const binHex = FOLDER_COLORS.find((c) => c.key === bin.color)?.hex;
  return (
    <div
      className={`nav-item folder ${active ? "active" : ""}`}
      style={{ paddingLeft: 24 }}
      title={t("Smart bin: double-click to edit its rules")}
      onClick={() => useStore.getState().setSource({ kind: "bin", id: bin.id })}
      onDoubleClick={() => useUi.getState().openBinEditor({ id: bin.id })}
      onContextMenu={(e) => {
        e.preventDefault();
        binMenu(e.clientX, e.clientY, bin);
      }}
    >
      <span className="twisty hidden">
        <ChevronRight size={12} />
      </span>
      <span className="nav-icon" style={binHex ? { color: binHex } : undefined}>
        <SmartBin size={15} />
      </span>
      <span className="nav-label">{bin.name}</span>
      <span className="nav-count">{count}</span>
    </div>
  );
}

function FolderRow({
  folder,
  depth,
  tree,
  byId,
  counts,
  totals,
}: {
  folder: Folder;
  depth: number;
  tree: Map<string | null, Folder[]>;
  byId: Map<string, Folder>;
  /** Items in the folder itself. */
  counts: Map<string, number>;
  /** Items in the folder and its subfolders, each once. */
  totals: Map<string, number>;
}) {
  const color = folderColor(folder, byId);
  const expanded = useStore((s) => s.expanded[folder.id]);
  const current = useStore((s) => s.source);
  const dropOn = useDrop((s) => s.target === `folder:${folder.id}`);
  const folderDropOn = useFolderDrag((s) => s.over === folder.id);
  const dragged = useFolderDrag((s) => s.id === folder.id);
  const kids = tree.get(folder.id) ?? [];
  const active = (current.kind === "folder" && current.id === folder.id) || (current.kind === "multi" && current.folders.includes(folder.id));
  return (
    <>
      <div
        className={`nav-item folder ${active ? "active" : ""} ${dropOn || folderDropOn ? "drop" : ""} ${dragged ? "folder-dragged" : ""}`}
        style={{ paddingLeft: 10 + depth * 14 }}
        data-drop={`folder:${folder.id}`}
        data-folder-drop={folder.id}
        onMouseDown={(e) => startFolderDrag(e, folder.id)}
        onClick={(e) => pickClick(e, { type: "folder", id: folder.id })}
        onContextMenu={(e) => {
          e.preventDefault();
          folderMenu(e.clientX, e.clientY, folder.id, folder.name);
        }}
      >
        <span
          className={`twisty ${kids.length ? "" : "hidden"} ${expanded ? "open" : ""}`}
          onClick={(e) => {
            e.stopPropagation();
            useStore.getState().toggleExpanded(folder.id);
          }}
        >
          <ChevronRight size={12} />
        </span>
        <span className="nav-icon" style={color ? { color: color.hex } : undefined}>
          {active || expanded ? (
            <FolderOpen size={15} weight={color ? "fill" : "regular"} />
          ) : (
            <FolderIcon size={15} weight={color ? "fill" : "regular"} />
          )}
        </span>
        <span className="nav-label">{folder.name}</span>
        {/* Collapsed, a folder with subfolders counts everything inside; open, each row counts only
            its own items, and a folder with none of its own shows no number. */}
        {kids.length && !expanded ? (
          <span className="nav-count">{totals.get(folder.id) ?? 0}</span>
        ) : kids.length && !counts.get(folder.id) ? null : (
          <span className="nav-count">{counts.get(folder.id) ?? 0}</span>
        )}
      </div>
      {expanded && kids.length > 0 && (
        // The vertical guide runs under this folder's chevron, so its subfolders read as one group.
        <div className="folder-children" style={{ "--guide-x": `${17 + depth * 14}px` } as React.CSSProperties}>
          {kids.map((k) => (
            <FolderRow key={k.id} folder={k} depth={depth + 1} tree={tree} byId={byId} counts={counts} totals={totals} />
          ))}
        </div>
      )}
    </>
  );
}

// ----- dragging a folder: onto another to put it inside, onto the Folders heading to bring it to the top -----

const useFolderDrag = create<{ id: string | null; over: string | null; x: number; y: number }>(() => ({ id: null, over: null, x: 0, y: 0 }));

/** The folder and every folder under it, at any depth. */
function folderAndBelow(id: string): Set<string> {
  const folders = useStore.getState().folders;
  const out = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const f of folders) {
      if (f.parent && out.has(f.parent) && !out.has(f.id)) {
        out.add(f.id);
        grew = true;
      }
    }
  }
  return out;
}

function startFolderDrag(e: React.MouseEvent, id: string) {
  if (e.button !== 0 || (e.target as HTMLElement).closest(".twisty")) return;
  const x0 = e.clientX,
    y0 = e.clientY;
  let moving = false;
  // A folder can't go into itself or into one of its own subfolders.
  let blocked: Set<string> | null = null;
  // Holding over a closed folder opens it, so a subfolder deep down can be reached.
  let openTimer: number | undefined;
  const move = (ev: MouseEvent) => {
    if (!moving && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
    if (!moving) {
      moving = true;
      blocked = folderAndBelow(id);
      document.body.classList.add("dragging-tag");
    }
    const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-folder-drop]");
    let over = el?.dataset.folderDrop ?? null;
    if (over && blocked!.has(over)) over = null;
    const parent = useStore.getState().folders.find((f) => f.id === id)?.parent ?? null;
    // Already there: nothing would change.
    if (over === (parent ?? "top")) over = null;
    const prev = useFolderDrag.getState().over;
    if (over !== prev) {
      clearTimeout(openTimer);
      if (over && over !== "top" && !useStore.getState().expanded[over]) {
        const target = over;
        openTimer = window.setTimeout(() => useStore.getState().toggleExpanded(target, true), 700);
      }
    }
    useFolderDrag.setState({ id, over, x: ev.clientX, y: ev.clientY });
  };
  const up = async () => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up, true);
    clearTimeout(openTimer);
    document.body.classList.remove("dragging-tag");
    const { over } = useFolderDrag.getState();
    useFolderDrag.setState({ id: null, over: null });
    if (!moving) return;
    // The click that ends a drag must not open the folder.
    const swallow = (ev: MouseEvent) => (ev.stopPropagation(), ev.preventDefault());
    window.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", swallow, true), 50);
    if (!over) return;
    const st = useStore.getState();
    const into = over === "top" ? null : over;
    await st.changeFolder(id, "parent", into);
    if (into) st.toggleExpanded(into, true);
    const name = st.folders.find((f) => f.id === id)?.name ?? "";
    st.toast(
      into
        ? t("Moved “{folder}” into “{into}”", { folder: name, into: st.folders.find((f) => f.id === into)?.name ?? "" })
        : t("“{folder}” is now a top folder", { folder: name }),
      "ok",
    );
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up, true);
}

/** The name of the folder being dragged, following the pointer. */
export function FolderDragGhost() {
  const d = useFolderDrag();
  const name = useStore((s) => (d.id ? s.folders.find((f) => f.id === d.id)?.name : null));
  if (!d.id || !name) return null;
  return (
    <div className="tag-drag-ghost" style={{ left: d.x + 12, top: d.y + 8 }}>
      <FolderIcon size={13} /> {name}
    </div>
  );
}

// ----- tags: rows, groups, and dragging a tag (onto another to merge, onto a group to file it) -----


const useTagDrag = create<{ id: string | null; over: string | null; x: number; y: number }>(() => ({ id: null, over: null, x: 0, y: 0 }));

/** Where a dragged tag would land: "tag:<id>", "group:<id>" or "group:" (out of any group). */
function tagDropAt(x: number, y: number): string | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-tag-drop],[data-drop]");
  const v = el?.dataset.tagDrop ?? el?.dataset.drop ?? null;
  return v && (v.startsWith("tag:") || v.startsWith("group:")) ? v : null;
}

function startTagDrag(e: React.MouseEvent, id: string) {
  if (e.button !== 0) return;
  const x0 = e.clientX,
    y0 = e.clientY;
  let moving = false;
  const move = (ev: MouseEvent) => {
    if (!moving && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
    moving = true;
    document.body.classList.add("dragging-tag");
    const over = tagDropAt(ev.clientX, ev.clientY);
    useTagDrag.setState({ id, over: over === `tag:${id}` ? null : over, x: ev.clientX, y: ev.clientY });
  };
  const up = async () => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up, true);
    document.body.classList.remove("dragging-tag");
    const { over } = useTagDrag.getState();
    useTagDrag.setState({ id: null, over: null });
    if (!moving || !over) return;
    // The click that ends a drag must not open the tag.
    const swallow = (ev: MouseEvent) => (ev.stopPropagation(), ev.preventDefault());
    window.addEventListener("click", swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", swallow, true), 50);
    if (over.startsWith("group:")) {
      const g = over.slice(6) || null;
      if ((tagById(id)?.group ?? null) !== g) await setTagsGroup([id], g);
      return;
    }
    const into = over.slice(4);
    const ok = await ask(t("Merge the tag “{from}” into “{into}”? Its items get “{into}”, and “{from}” goes away. You can undo this.", { from: tagName(id), into: tagName(into) }), {
      title: t("Merge tags"),
      kind: "info",
      okLabel: t("Merge"),
      cancelLabel: t("Cancel"),
    });
    if (ok) await mergeTags([id], into);
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up, true);
}

/** The name of the tag being dragged, following the pointer. */
export function TagDragGhost() {
  const d = useTagDrag();
  if (!d.id) return null;
  const hex = tagHex(d.id);
  return (
    <div className="tag-drag-ghost" style={{ left: d.x + 12, top: d.y + 8 }}>
      <Tag size={12} weight={tagById(d.id)?.fav ? "fill" : "regular"} style={hex ? { color: hex } : undefined} /> {tagName(d.id)}
    </div>
  );
}

function TagRow({ id, count, indent }: { id: string; count: number; indent: boolean }) {
  const tag = tagById(id);
  const hex = tagHex(id);
  return (
    <div
      className={indent ? "tag-in-group" : undefined}
      onMouseDown={(e) => startTagDrag(e, id)}
      onContextMenu={(e) => {
        e.preventDefault();
        tagMenu(e.clientX, e.clientY, id);
      }}
    >
      <NavItem
        // Filled: a favorite tag; its color, if it has one.
        icon={<Tag size={14} weight={tag?.fav ? "fill" : "regular"} style={hex ? { color: hex } : undefined} />}
        label={tagName(id)}
        count={count}
        source={{ kind: "tag", tag: id }}
        drop={`tag:${id}`}
        pick={{ type: "tag", tag: id }}
        hint={tag?.fav ? t("Favorite tag") : undefined}
      />
    </div>
  );
}

function TagGroupRow({ id, name, color, count, open }: { id: string; name: string; color: string | null; count: number; open: boolean }) {
  const over = useTagDrag((s) => s.over === `group:${id}`);
  const hex = FOLDER_COLORS.find((c) => c.key === color)?.hex;
  return (
    <div
      className={`nav-item tag-group ${over ? "drop" : ""}`}
      data-tag-drop={`group:${id}`}
      title={t("Tag group: drag tags here to put them in it")}
      onClick={() => useStore.getState().toggleExpanded(`tg:${id}`, !open)}
      onContextMenu={(e) => {
        e.preventDefault();
        tagGroupMenu(e.clientX, e.clientY, id);
      }}
    >
      <span className={`twisty ${open ? "open" : ""}`}>
        <ChevronRight size={12} />
      </span>
      <span className="nav-icon" style={hex ? { color: hex } : undefined}>
        {open ? <FolderOpen size={15} weight={hex ? "fill" : "regular"} /> : <FolderIcon size={15} weight={hex ? "fill" : "regular"} />}
      </span>
      <span className="nav-label">{name}</span>
      <span className="nav-count">{count}</span>
    </div>
  );
}
