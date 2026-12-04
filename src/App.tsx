import { useEffect, useMemo, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { ClipboardPaste, ImagePlus, SearchX } from "lucide-react";
import { useStore } from "./store";
import { inSource, matches, sortItems, type Source } from "./filter";
import { copySmart, importDialog, isDraggingOut, trash, useUi } from "./actions";
import { Sidebar } from "./components/Sidebar";
import { Inspector } from "./components/Inspector";
import { Toolbar } from "./components/Toolbar";
import { FilterBar } from "./components/FilterBar";
import { Mosaic } from "./components/Mosaic";
import { Viewer } from "./components/Viewer";
import { ContextMenu, DropOverlay, Prompt, Settings, Toasts, Welcome } from "./components/Overlays";
import { GradientDefs } from "./components/common";
import { useDrop } from "./components/dropState";
import type { Item } from "./api";
import { useTheme } from "./theme";

function sourceTitle(src: Source, folders: { id: string; name: string }[]) {
  switch (src.kind) {
    case "all":
      return "All Items";
    case "recent":
      return "Recently Added";
    case "uncategorized":
      return "Uncategorized";
    case "untagged":
      return "Untagged";
    case "similar":
      return "Possible Duplicates";
    case "trash":
      return "Trash";
    case "folder":
      return folders.find((f) => f.id === src.id)?.name ?? "Folder";
    case "tag":
      return `#${src.tag}`;
  }
}

function useVisible(): Item[] {
  const items = useStore((s) => s.items);
  const source = useStore((s) => s.source);
  const filters = useStore((s) => s.filters);
  const sort = useStore((s) => s.prefs.sort);
  const seed = useStore((s) => s.randomSeed);
  const groups = useStore((s) => s.similarGroups);
  return useMemo(() => {
    const now = Date.now();
    if (source.kind === "similar") {
      // Keep each group of look-alikes together.
      const byId = new Map(items.map((i) => [i.id, i]));
      const out: Item[] = [];
      for (const g of groups ?? []) {
        for (const id of g) {
          const it = byId.get(id);
          if (it && it.deletedAt === null && matches(it, filters)) out.push(it);
        }
      }
      return out;
    }
    const list = items.filter((it) => inSource(it, source, null, now) && matches(it, filters));
    return sortItems(list, sort, seed);
  }, [items, source, filters, sort, seed, groups]);
}

function isTyping(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable;
}

export default function App() {
  const app = useStore((s) => s.app);
  const lib = useStore((s) => s.lib);
  useTheme();

  useEffect(() => {
    useStore.getState().init();
    const offs: Promise<() => void>[] = [
      listen("library-changed", () => useStore.getState().reload()),
      listen<{ done: number; total: number }>("import-progress", (e) => useStore.setState({ progress: e.payload })),
    ];
    return () => offs.forEach((p) => p.then((f) => f()));
  }, []);

  if (!app) return <div className="splash" />;
  return (
    <>
      <GradientDefs />
      {lib ? <Main /> : <Welcome />}
      <ContextMenu />
      <Prompt />
      <Toasts />
    </>
  );
}

function Main() {
  const visible = useVisible();
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const view = useStore((s) => s.view);
  const source = useStore((s) => s.source);
  const folders = useStore((s) => s.folders);
  const showFilters = useStore((s) => s.showFilters);
  const prefs = useStore((s) => s.prefs);
  const total = useStore((s) => s.items.length);
  const groups = useStore((s) => s.similarGroups);

  // Keyboard shortcuts (Lightroom-style).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || useUi.getState().prompt || useStore.getState().settingsOpen) return;
      const s = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const vis = visibleRef.current;
      const sel = s.selection;
      const k = e.key.toLowerCase();

      if (mod && k === "v") {
        e.preventDefault();
        s.paste();
        return;
      }
      if (mod && k === "c") {
        if (sel.length) {
          e.preventDefault();
          copySmart(sel);
        }
        return;
      }
      if (mod && k === "a") {
        e.preventDefault();
        s.select(vis.map((i) => i.id), s.focusId ?? vis[0]?.id ?? null);
        return;
      }
      if (mod && k === "i") {
        e.preventDefault();
        importDialog();
        return;
      }
      if (mod && k === "f") {
        e.preventDefault();
        useStore.setState({ showFilters: true });
        setTimeout(() => document.getElementById("search-input")?.focus());
        return;
      }
      if (mod) return;

      if (e.key === "Tab") {
        e.preventDefault();
        const hidden = !s.prefs.showLeft && !s.prefs.showRight;
        s.setPrefs({ showLeft: hidden, showRight: hidden });
        return;
      }
      if (e.key === "Escape") {
        if (s.view === "single") s.setView("mosaic");
        else s.select([], null, null);
        return;
      }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (s.view === "single") s.setView("mosaic");
        else if (s.focusId) s.setView("single");
        return;
      }
      if (k === "g") return s.setView("mosaic");
      if (k === "e") return s.setView("single");

      if (e.key === "ArrowRight" || e.key === "ArrowLeft" || e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!vis.length) return;
        const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
        const i = vis.findIndex((it) => it.id === s.focusId);
        const next = vis[i < 0 ? 0 : Math.min(vis.length - 1, Math.max(0, i + d))];
        if (e.shiftKey && s.anchor) {
          const order = vis.map((x) => x.id);
          const a = order.indexOf(s.anchor),
            b = order.indexOf(next.id);
          s.select(order.slice(Math.min(a, b), Math.max(a, b) + 1), next.id, s.anchor);
        } else s.select([next.id], next.id, next.id);
        return;
      }

      if (!sel.length) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (s.source.kind !== "trash") trash(sel);
        return;
      }
      if (/^[0-5]$/.test(e.key)) return s.change(sel, "rating", Number(e.key));
      if (k === "p") return s.change(sel, "flag", 1);
      if (k === "x") return s.change(sel, "flag", -1);
      if (k === "u") return s.change(sel, "flag", 0);
      const labelKeys: Record<string, string> = { "6": "red", "7": "yellow", "8": "green", "9": "blue" };
      if (labelKeys[e.key]) {
        const items = s.items.filter((i) => sel.includes(i.id));
        const all = items.every((i) => i.label === labelKeys[e.key]);
        return s.change(sel, "label", all ? null : labelKeys[e.key]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Files dropped on the window: import them, or file dragged items into a folder.
  useEffect(() => {
    let paths: string[] = [];
    const folderAt = (x: number, y: number) => {
      const dpr = window.devicePixelRatio || 1;
      const el = document.elementFromPoint(x / dpr, y / dpr) as HTMLElement | null;
      return el?.closest<HTMLElement>("[data-folder-id]")?.dataset.folderId ?? null;
    };
    const un = getCurrentWebview().onDragDropEvent((ev) => {
      const p = ev.payload;
      const drop = useDrop.getState();
      const lib = useStore.getState().lib;
      const ownItem = (path: string) => !!lib && path.startsWith(lib.itemsDir);
      if (p.type === "enter") {
        paths = p.paths;
        const internal = isDraggingOut() || (paths.length > 0 && paths.every(ownItem));
        drop.set({ external: !internal && paths.length > 0, folderId: folderAt(p.position.x, p.position.y) });
      } else if (p.type === "over") {
        drop.set({ folderId: folderAt(p.position.x, p.position.y) });
      } else if (p.type === "leave") {
        drop.set({ external: false, folderId: null });
      } else if (p.type === "drop") {
        const folderId = folderAt(p.position.x, p.position.y);
        drop.set({ external: false, folderId: null });
        const dropped = p.paths.length ? p.paths : paths;
        if (!dropped.length || !lib) return;
        if (dropped.every(ownItem)) {
          if (!folderId) return;
          const ids = dropped
            .map((x) => x.slice(lib.itemsDir.length + 1).split(/[\\/]/)[0])
            .filter(Boolean);
          const folder = useStore.getState().folders.find((f) => f.id === folderId);
          useStore.getState().change(ids, `folder:${folderId}`, true);
          useStore.getState().toast(`Added ${ids.length > 1 ? `${ids.length} items` : "item"} to “${folder?.name}”`, "ok");
        } else {
          useStore.getState().importPaths(dropped.filter((x) => !ownItem(x)), folderId ?? undefined);
        }
      }
    });
    return () => {
      un.then((f) => f());
    };
  }, []);

  const title = sourceTitle(source, folders);
  const cols = `${prefs.showLeft ? "248px" : "0px"} 1fr ${prefs.showRight ? "300px" : "0px"}`;

  return (
    <div className="app" style={{ gridTemplateColumns: cols }}>
      {prefs.showLeft ? <Sidebar /> : <div />}
      <main className="center">
        <Toolbar title={title} count={visible.length} />
        {showFilters && view === "mosaic" && <FilterBar />}
        <div className="stage">
          {view === "single" ? (
            <Viewer items={visible} />
          ) : visible.length ? (
            <Mosaic items={visible} />
          ) : (
            <Empty
              kind={
                total === 0
                  ? "library"
                  : source.kind === "similar" && groups === null
                    ? "loading"
                    : source.kind === "trash"
                      ? "trash"
                      : "filtered"
              }
            />
          )}
        </div>
        <DropOverlay />
      </main>
      {prefs.showRight ? <Inspector /> : <div />}
      <Settings />
    </div>
  );
}

function Empty({ kind }: { kind: "library" | "filtered" | "trash" | "loading" }) {
  const mod = navigator.userAgent.includes("Mac") ? "⌘V" : "Ctrl+V";
  if (kind === "loading") return <div className="empty"><div className="spinner" /></div>;
  if (kind === "library")
    return (
      <div className="empty">
        <div className="empty-art">
          <ImagePlus size={30} />
        </div>
        <h2>Start your collection</h2>
        <p>
          Paste an image with <span className="kbd">{mod}</span>, drop files anywhere in this window, or import from
          your computer.
        </p>
        <div className="row-gap center">
          <button className="primary-btn" onClick={() => importDialog()}>
            <ImagePlus size={15} /> Import files
          </button>
          <button className="ghost-btn" onClick={() => useStore.getState().paste()}>
            <ClipboardPaste size={15} /> Paste
          </button>
        </div>
      </div>
    );
  if (kind === "trash")
    return (
      <div className="empty">
        <h2>Trash is empty</h2>
        <p>Items you delete stay here until you empty the Trash.</p>
      </div>
    );
  return (
    <div className="empty">
      <div className="empty-art">
        <SearchX size={28} />
      </div>
      <h2>Nothing matches</h2>
      <p>Try removing some filters.</p>
      <button className="ghost-btn" onClick={() => useStore.getState().resetFilters()}>
        Clear filters
      </button>
    </div>
  );
}
