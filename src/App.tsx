import { useEffect, useMemo, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import { ClipboardPaste, ImagePlus, SearchX } from "./icons";
import { useStore } from "./store";
import type { Folder, Item } from "./api";
import { activeFilterCount, inSource, matches, sortItems, type Source } from "./filter";
import { copySmart, importDialog, removeSmart, setVisibleOrder, useUi } from "./actions";
import { installDrop } from "./drop";
import { backgroundMenu } from "./components/menus";
import { DuplicateCompare, DuplicateList } from "./components/Duplicates";
import { startUpdateChecks } from "./updater";
import { Sidebar } from "./components/Sidebar";
import { Inspector } from "./components/Inspector";
import { Toolbar } from "./components/Toolbar";
import { FilterBar } from "./components/FilterBar";
import { Mosaic } from "./components/Mosaic";
import { Viewer } from "./components/Viewer";
import { ContextMenu, DropOverlay, Prompt, Settings, Toasts, UpdatePrompt, Welcome } from "./components/Overlays";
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

/** A folder and all the folders under it, at any depth. */
function subtree(root: string, folders: Folder[]): Set<string> {
  const kids = new Map<string, string[]>();
  for (const f of folders) if (f.parent) kids.set(f.parent, [...(kids.get(f.parent) ?? []), f.id]);
  const out = new Set<string>();
  const stack = [root];
  while (stack.length) {
    const id = stack.pop()!;
    if (out.has(id)) continue;
    out.add(id);
    stack.push(...(kids.get(id) ?? []));
  }
  return out;
}

function useVisible(): Item[] {
  const items = useStore((s) => s.items);
  const source = useStore((s) => s.source);
  const filters = useStore((s) => s.filters);
  const sort = useStore((s) => s.prefs.sort);
  const seed = useStore((s) => s.randomSeed);
  const groups = useStore((s) => s.similarGroups);
  const withSubfolders = useStore((s) => s.prefs.includeSubfolders);
  const folders = useStore((s) => s.folders);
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
    // A folder can also show everything in its subfolders (any depth); each item still appears once.
    const tree = source.kind === "folder" && withSubfolders ? subtree(source.id, folders) : null;
    const list = items.filter(
      (it) => (tree ? it.deletedAt === null && it.folders.some((f) => tree.has(f)) : inSource(it, source, null, now)) && matches(it, filters),
    );
    return sortItems(list, sort, seed);
  }, [items, source, filters, sort, seed, groups, withSubfolders, folders]);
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
      listen<{ done: number; total: number }>("export-progress", (e) =>
        useStore.setState({ progress: { ...e.payload, label: "Exporting" } }),
      ),
    ];
    const stopUpdates = startUpdateChecks();
    const stopDrop = installDrop();
    return () => {
      offs.forEach((p) => p.then((f) => f()));
      stopUpdates();
      stopDrop();
    };
  }, []);

  if (!app) return <div className="splash" />;
  return (
    <>
      {lib ? <Main /> : <Welcome />}
      <ContextMenu />
      <Prompt />
      <Toasts />
      <UpdatePrompt />
    </>
  );
}

function Main() {
  const visible = useVisible();
  setVisibleOrder(visible.map((i) => i.id));
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const view = useStore((s) => s.view);
  const source = useStore((s) => s.source);
  const folders = useStore((s) => s.folders);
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
      if (mod && (e.key === "Delete" || e.key === "Backspace")) {
        e.preventDefault();
        removeSmart(sel, true);
        return;
      }
      if (mod && k === "f") {
        e.preventDefault();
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
        if (s.focusMode) s.setFocusMode(false);
        else if (s.view === "single") s.setView("mosaic");
        else s.select([], null, null);
        return;
      }
      // Space is for panning a zoomed image (held), not for switching views: that is G and E.
      if (e.key === " ") {
        e.preventDefault();
        return;
      }
      if (k === "f") return s.setFocusMode(!s.focusMode);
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
        removeSmart(sel);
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

  const focusMode = useStore((s) => s.focusMode);
  const title = sourceTitle(source, folders);
  const showLeft = prefs.showLeft && !focusMode;
  const showRight = prefs.showRight && !focusMode;
  const cols = `${showLeft ? "248px" : "0px"} 1fr ${showRight ? "300px" : "0px"}`;

  const galleryBg = useStore((s) => s.prefs.galleryBg);
  const isMac = useStore((s) => s.app?.platform) === "macos";
  return (
    <div className={`app ${focusMode ? "focus-mode" : ""} ${isMac ? "mac" : ""} ${showLeft ? "" : "no-left"}`} style={{ gridTemplateColumns: cols }}>
      {showLeft ? <Sidebar /> : <div />}
      <main className="center">
        {/* macOS draws its window buttons over the top-left corner: keep that strip free when nothing else does. */}
        {isMac && focusMode && <div className="mac-titlebar" data-tauri-drag-region />}
        {!focusMode && <Toolbar title={title} count={visible.length} />}
        {view === "mosaic" && !focusMode && <FilterBar />}
        <div
          className="stage"
          data-bg-tone={galleryBg ? (parseInt(galleryBg.slice(1, 3), 16) > 140 ? "light" : "dark") : undefined}
          style={galleryBg ? ({ "--gallery-bg": galleryBg } as React.CSSProperties) : undefined}
          onContextMenu={(e) => {
            // Tiles and the viewer open their own menu; anywhere else gets Paste/Import.
            if (e.defaultPrevented) return;
            e.preventDefault();
            backgroundMenu(e.clientX, e.clientY);
          }}
        >
          {view === "single" ? (
            source.kind === "similar" ? <DuplicateCompare items={visible} /> : <Viewer items={visible} />
          ) : visible.length ? (
            source.kind === "similar" ? <DuplicateList items={visible} /> : <Mosaic items={visible} />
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
      {showRight ? <Inspector /> : <div />}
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
        <p>Items moved to Trash stay here until you empty it.</p>
      </div>
    );
  if (!activeFilterCount(useStore.getState().filters))
    return (
      <div className="empty">
        <h2>Nothing here</h2>
        <p>{useStore.getState().source.kind === "similar" ? "No possible duplicates right now." : "This view has no items yet."}</p>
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
