import { useMemo, useState } from "react";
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
  Plus,
  Settings,
  Tag,
  Trash2,
} from "../icons";
import type { Folder } from "../api";
import type { Source } from "../filter";
import { useStore } from "../store";
import { newFolder, newTag } from "../actions";
import { catalogMenu } from "../catalog";
import { folderMenu, tagMenu, trashMenu } from "./menus";
import { folderColor } from "../folderColor";
import { useDrop } from "./dropState";

function same(a: Source, b: Source) {
  if (a.kind !== b.kind) return false;
  if (a.kind === "folder" && b.kind === "folder") return a.id === b.id;
  if (a.kind === "tag" && b.kind === "tag") return a.tag === b.tag;
  return true;
}

function NavItem({
  icon,
  label,
  count,
  source,
  extra,
}: {
  icon: React.ReactNode;
  label: string;
  count?: number;
  source: Source;
  extra?: React.ReactNode;
}) {
  const current = useStore((s) => s.source);
  const active = same(current, source);
  return (
    <div className={`nav-item ${active ? "active" : ""}`} onClick={() => useStore.getState().setSource(source)}>
      <span className="nav-icon">{icon}</span>
      <span className="nav-label">{label}</span>
      {extra}
      {count !== undefined && <span className="nav-count">{count}</span>}
    </div>
  );
}

export function Sidebar() {
  const items = useStore((s) => s.items);
  const folders = useStore((s) => s.folders);
  const declaredTags = useStore((s) => s.tagList);
  const lib = useStore((s) => s.lib)!;
  const platform = useStore((s) => s.app?.platform);
  const [tagQuery, setTagQuery] = useState("");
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

  const tagList = useMemo(() => {
    const q = tagQuery.trim().toLowerCase();
    const all = new Map(counts.tags);
    for (const t of declaredTags) if (!all.has(t)) all.set(t, 0);
    return [...all.entries()]
      .filter(([t]) => !q || t.toLowerCase().includes(q))
      .sort((a, b) => a[0].localeCompare(b[0]));
  }, [counts.tags, declaredTags, tagQuery]);
  const tagTotal = new Set([...counts.tags.keys(), ...declaredTags]).size;

  return (
    <aside className="sidebar left">
      <div className={`brand ${platform === "macos" ? "mac" : ""}`} data-tauri-drag-region>
        <button
          className="brand-btn"
          title="Catalog menu"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            catalogMenu(r.left, r.bottom + 4);
          }}
        >
          <BrandMark />
          <span className="brand-name">Collector</span>
          <ChevronDown size={12} className="brand-caret" />
        </button>
      </div>

      <div className="side-scroll">
        <div className="side-section">
          <NavItem icon={<Images size={15} />} label="All Items" count={counts.all} source={{ kind: "all" }} />
          <NavItem icon={<Clock size={15} />} label="Recently Added" count={counts.recent} source={{ kind: "recent" }} />
          <NavItem icon={<Heart size={15} />} label="Favorites" count={counts.favorites} source={{ kind: "favorites" }} />
          <NavItem icon={<FolderX size={15} />} label="Uncategorized" count={counts.uncategorized} source={{ kind: "uncategorized" }} />
          <NavItem icon={<Hash size={15} />} label="Untagged" count={counts.untagged} source={{ kind: "untagged" }} />
          <NavItem icon={<Copy size={15} />} label="Possible Duplicates" count={dupGroups ?? undefined} source={{ kind: "similar" }} />
          <div
            onContextMenu={(e) => {
              e.preventDefault();
              trashMenu(e.clientX, e.clientY);
            }}
          >
            <NavItem icon={<Trash2 size={15} />} label="Trash" count={counts.trash} source={{ kind: "trash" }} />
          </div>
        </div>

        <div className="side-section">
          <div className="side-head">
            <span>Folders</span>
            <button className="icon-btn" title="New folder" onClick={() => newFolder(null)}>
              <Plus size={14} />
            </button>
          </div>
          {(children.tree.get(null) ?? []).map((f) => (
            <FolderRow key={f.id} folder={f} depth={0} tree={children.tree} byId={children.byId} counts={counts.folder} />
          ))}
          {!folders.length && (
            <button className="side-empty" onClick={() => newFolder(null)}>
              <Plus size={13} /> Create your first folder
            </button>
          )}
        </div>

        <div className="side-section">
          <div className="side-head">
            <span>
              Tags{tagTotal > 0 && <span className="side-head-count">({tagTotal})</span>}
            </span>
            <button className="icon-btn" title="New tag" onClick={() => newTag()}>
              <Plus size={14} />
            </button>
          </div>
          {tagTotal > 8 && (
            <input
              className="side-search"
              placeholder="Find tag…"
              value={tagQuery}
              onChange={(e) => setTagQuery(e.target.value)}
            />
          )}
          {tagList.map(([t, n]) => (
            <div
              key={t}
              onContextMenu={(e) => {
                e.preventDefault();
                tagMenu(e.clientX, e.clientY, t);
              }}
            >
              <NavItem icon={<Tag size={14} />} label={t} count={n} source={{ kind: "tag", tag: t }} />
            </div>
          ))}
          {!tagTotal && <div className="side-note">Tags you add to items show up here. Use + to create one now.</div>}
        </div>
      </div>

      <div className="side-foot">
        <div className="lib-chip" title={lib.path}>
          <span className="sync-dot" />
          <span className="lib-name">{lib.name}</span>
        </div>
        <button className="icon-btn" title="Settings" onClick={() => useStore.getState().setSettings(true)}>
          <Settings size={16} />
        </button>
      </div>
    </aside>
  );
}

function FolderRow({
  folder,
  depth,
  tree,
  byId,
  counts,
}: {
  folder: Folder;
  depth: number;
  tree: Map<string | null, Folder[]>;
  byId: Map<string, Folder>;
  counts: Map<string, number>;
}) {
  const color = folderColor(folder, byId);
  const expanded = useStore((s) => s.expanded[folder.id]);
  const current = useStore((s) => s.source);
  const dropFolder = useDrop((s) => s.folderId);
  const kids = tree.get(folder.id) ?? [];
  const active = current.kind === "folder" && current.id === folder.id;
  return (
    <>
      <div
        className={`nav-item folder ${active ? "active" : ""} ${dropFolder === folder.id ? "drop" : ""}`}
        style={{ paddingLeft: 10 + depth * 14 }}
        data-folder-id={folder.id}
        onClick={() => useStore.getState().setSource({ kind: "folder", id: folder.id })}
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
        <span className="nav-count">{counts.get(folder.id) ?? 0}</span>
      </div>
      {expanded && kids.length > 0 && (
        // The vertical guide runs under this folder's chevron, so its subfolders read as one group.
        <div className="folder-children" style={{ "--guide-x": `${17 + depth * 14}px` } as React.CSSProperties}>
          {kids.map((k) => (
            <FolderRow key={k.id} folder={k} depth={depth + 1} tree={tree} byId={byId} counts={counts} />
          ))}
        </div>
      )}
    </>
  );
}
