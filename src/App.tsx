import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { installTooltips } from "./tooltip";
import { t, useLang } from "./i18n";
import { Guide } from "./components/Guide";
import { listen } from "@tauri-apps/api/event";
import { ClipboardPaste, ImagePlus, SearchX } from "./icons";
import { LEFT_W, RIGHT_W, useStore } from "./store";
import { tagName } from "./tags";
import type { Item } from "./api";
import { activeFilterCount, matches, pinnedFirst, pinPlace, sortItems, type Source, byMeaning } from "./filter";
import { batchTitle } from "./batches";
import { useInSource } from "./source";
import { copySmart, copyTags, pasteTags, importDialog, removeSmart, setVisibleOrder, useUi } from "./actions";
import { installDrop } from "./drop";
import { openCatalog } from "./catalog";
import { redo, undo } from "./history";
import { backgroundMenu } from "./components/menus";
import { DuplicateCompare, DuplicateList } from "./components/Duplicates";
import { startUpdateChecks } from "./updater";
import { FolderDragGhost, TagDragGhost, Sidebar } from "./components/Sidebar";
import { Inspector } from "./components/Inspector";
import { Toolbar } from "./components/Toolbar";
import { FilterBar } from "./components/FilterBar";
import { galleryNav, Mosaic } from "./components/Mosaic";
import { TagPanel } from "./components/TagPanel";
import { Viewer } from "./components/Viewer";
import { ContextMenu, DropOverlay, OfflineNotice, Prompt, Settings, Toasts, UpdatePrompt, Welcome } from "./components/Overlays";
import { useTheme, useWindowTitle } from "./theme";
import { useMotion } from "./motion";
import { installHero, useHero } from "./hero";
import { BinEditor } from "./components/BinEditor";
import { TagManager } from "./components/TagManager";
import { ShortcutsSheet } from "./components/Shortcuts";
import { SelectBar } from "./components/SelectBar";
import { TaggingBar, TaggingEmpty, TaggingHome } from "./components/Tagging";
import { installAi, useAi } from "./ai";
import { autoHide, useLayout } from "./layout";
import { cloudEscape, openCloud } from "./cloud/state";

// The Cloud's code (canvas drawing, worker) loads the first time it is shown, or when the app is
// idle a few seconds after a catalog opens (see cloud/engine.ts).
const Cloud = lazy(() => import("./components/Cloud"));

function sourceTitle(src: Source, folders: { id: string; name: string }[], bins: { id: string; name: string }[]) {
  switch (src.kind) {
    case "all":
      return t("All Items");
    case "recent":
      return t("Recently Added");
    case "favorites":
      return t("Favorites");
    case "uncategorized":
      return t("Uncategorized");
    case "untagged":
      return t("Untagged");
    case "similar":
      return t("Possible Duplicates");
    case "trash":
      return t("Trash");
    case "folder":
      return folders.find((f) => f.id === src.id)?.name ?? t("Folder");
    case "tag":
      return `#${tagName(src.tag)}`;
    case "bin":
      return bins.find((b) => b.id === src.id)?.name ?? t("Smart Bin");
    case "batch":
      return batchTitle(src.key);
    case "tagging":
      return src.tag ? t("Tagging: {tag}", { tag: tagName(src.tag) }) : t("Tagging");
    case "multi":
      return [...src.folders.map((id) => folders.find((f) => f.id === id)?.name ?? t("Folder")), ...src.tags.map((tag) => `#${tagName(tag)}`)].join(
        src.mode === "all" ? " & " : " + ",
      );
  }
}

/**
 * What the Cloud is drawn from: the open place with every filter except the tag filters (those are
 * what the Cloud picks), and a name for that place, so each place keeps its own layout.
 */
/** The search by meaning's results, closest first (null: not searching by meaning). */
function useMeaning(): string[] | null {
  const on = useStore((s) => byMeaning(s.filters));
  const lib = useStore((s) => s.lib?.id);
  const search = useAi((s) => s.search);
  return useMemo(() => (on ? (search && search.lib === lib ? search.order : NO_IDS) : null), [on, search, lib]);
}
const NO_IDS: string[] = [];

function useCloudBase(on: boolean): { base: Item[]; scope: string } {
  const items = useStore((s) => s.items);
  const source = useStore((s) => s.source);
  const filters = useStore((s) => s.filters);
  const inPlace = useInSource();
  const rest = useMemo(() => ({ ...filters, tags: [], tagsNot: [], tagMode: "all" as const }), [filters]);
  const restKey = JSON.stringify(rest);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableRest = useMemo(() => rest, [restKey]);
  const found = useMeaning();
  return useMemo(() => {
    if (!on) return { base: [], scope: "" };
    const ids = found && new Set(found);
    const base = items.filter((it) => it.deletedAt === null && inPlace(it) && (!ids || ids.has(it.id)) && matches(it, stableRest));
    const plain = source.kind === "all" && activeFilterCount(stableRest) === 0;
    return { base, scope: plain ? "all" : JSON.stringify(source) + restKey + (found ? `${found.length}:${found[0]}` : "") };
  }, [on, items, source, inPlace, stableRest, restKey, found]);
}

/** Tagging: the pictures shown hold at least this much chance of fitting the tag… */
const TAGGING_MIN_CHANCE = 0.1;
/** …but never fewer than this many (while there are), so a tag the AI is unsure about still gets a list. */
const TAGGING_MIN_SHOWN = 100;

/**
 * The items the gallery shows, and in Tagging how many there are before the pictures with little
 * chance are left out (the same number elsewhere).
 */
function useVisible(): [Item[], number] {
  const items = useStore((s) => s.items);
  const source = useStore((s) => s.source);
  const filters = useStore((s) => s.filters);
  const sort = useStore((s) => s.prefs.sort);
  const seed = useStore((s) => s.randomSeed);
  const groups = useStore((s) => s.similarGroups);
  const rank = useAi((s) => s.rank);
  const showAll = useAi((s) => s.showAll);
  const inPlace = useInSource();
  const found = useMeaning();
  return useMemo((): [Item[], number] => {
    const ids = found && new Set(found);
    const passes = (it: Item) => (!ids || ids.has(it.id)) && matches(it, filters);
    if (source.kind === "tagging") {
      // Most likely to fit first; what the user tags or turns down leaves the list at once.
      if (!source.tag || rank?.tag !== source.tag) return [[], 0];
      const byId = new Map(items.map((i) => [i.id, i]));
      const out: Item[] = [];
      for (const id of rank.order) {
        const it = byId.get(id);
        if (it && it.deletedAt === null && inPlace(it) && passes(it)) out.push(it);
      }
      if (showAll) return [out, out.length];
      // The order is by chance: the likely ones are a head of the list.
      let likely = 0;
      while (likely < out.length && (rank.scores.get(out[likely].id) ?? 0) >= TAGGING_MIN_CHANCE) likely++;
      return [out.slice(0, Math.max(likely, TAGGING_MIN_SHOWN)), out.length];
    }
    if (source.kind === "similar") {
      // Keep each group of look-alikes together.
      const byId = new Map(items.map((i) => [i.id, i]));
      const out: Item[] = [];
      for (const g of groups ?? []) {
        for (const id of g) {
          const it = byId.get(id);
          if (it && it.deletedAt === null && passes(it)) out.push(it);
        }
      }
      return [out, out.length];
    }
    if (found) {
      // By meaning: the closest first, whatever the order chosen (and the pins).
      const byId = new Map(items.map((i) => [i.id, i]));
      const out = found.map((id) => byId.get(id)).filter((it): it is Item => !!it && inPlace(it) && matches(it, filters));
      return [out, out.length];
    }
    const out = pinnedFirst(
      sortItems(
        items.filter((it) => inPlace(it) && matches(it, filters)),
        sort,
        seed,
      ),
      pinPlace(source),
    );
    return [out, out.length];
  }, [items, source, filters, sort, seed, groups, rank, showAll, inPlace, found]);
}

function isTyping(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable;
}

export default function App() {
  const app = useStore((s) => s.app);
  const lib = useStore((s) => s.lib);
  // A new language redraws everything (see i18n.ts).
  const lang = useLang((s) => s.lang);
  useTheme();
  useMotion();
  useHero();
  useWindowTitle();
  useEffect(installTooltips, []);

  useEffect(() => {
    useStore.getState().init();
    const offs: Promise<() => void>[] = [
      listen("library-changed", () => useStore.getState().reload()),
      listen<{ done: number; total: number }>("import-progress", (e) => useStore.setState({ progress: e.payload })),
      listen<{ done: number; total: number }>("export-progress", (e) =>
        useStore.setState({ progress: { ...e.payload, label: t("Exporting") } }),
      ),
    ];
    const stopUpdates = startUpdateChecks();
    const stopAi = installAi();
    const stopDrop = installDrop();
    const stopHero = installHero();
    return () => {
      stopHero();
      offs.forEach((p) => p.then((f) => f()));
      stopUpdates();
      stopDrop();
      stopAi();
    };
  }, []);

  if (!app) return <div className="splash" />;
  return (
    <Fragment key={lang}>
      {lib ? <Main /> : <Welcome />}
      <ContextMenu />
      <Prompt />
      <BinEditor />
      <TagManager />
      <ShortcutsSheet />
      <TagDragGhost />
      <FolderDragGhost />
      <Toasts />
      <UpdatePrompt />
      <OfflineNotice />
      <Guide />
    </Fragment>
  );
}

function Main() {
  const [visible, unfiltered] = useVisible();
  setVisibleOrder(visible.map((i) => i.id));
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const view = useStore((s) => s.view);
  const source = useStore((s) => s.source);
  const folders = useStore((s) => s.folders);
  const prefs = useStore((s) => s.prefs);
  const total = useStore((s) => s.items.length);
  const groups = useStore((s) => s.similarGroups);
  const searching = useAi((s) => s.searching);

  // Where the current item is (or was: in "Untagged", an item leaves the list once it gets a tag,
  // and the arrows must go on from its place instead of starting over).
  const focusId = useStore((s) => s.focusId);
  const place = useRef(0);
  useEffect(() => {
    const i = visible.findIndex((it) => it.id === focusId);
    if (i >= 0) place.current = i;
  }, [visible, focusId]);

  // Keyboard shortcuts (Lightroom-style).
  useEffect(() => {
    /** Moves to the item that is that way (also used by the tag panel's field). */
    const step = (dirKey: string, shift = false) => {
      const s = useStore.getState();
      const vis = visibleRef.current;
      const sel = s.selection;
      if (!vis.length) return;
      const d = dirKey === "ArrowRight" || dirKey === "ArrowDown" ? 1 : -1;
      const i = vis.findIndex((it) => it.id === s.focusId);
      const at = i >= 0 ? i + d : s.focusId ? place.current + (d > 0 ? 0 : -1) : 0;
      let next = vis[Math.min(vis.length - 1, Math.max(0, at))];
      // In the gallery, the item that is that way on screen; in the single view, list order.
      if (i >= 0 && s.view !== "single" && galleryNav.move) {
        const dir = ({ ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" } as const)[dirKey] ?? "right";
        const id = galleryNav.move(vis[i].id, dir);
        if (!id) return;
        next = vis.find((it) => it.id === id) ?? next;
      }
      if (shift && s.anchor) {
        const order = vis.map((x) => x.id);
        const a = order.indexOf(s.anchor),
          b = order.indexOf(next.id);
        const range = order.slice(Math.min(a, b), Math.max(a, b) + 1);
        s.select(s.selectMode ? [...new Set([...sel, ...range])] : range, next.id, s.anchor);
      } else if (s.selectMode && s.view === "mosaic") {
        // Selection mode: the arrows only move; Space marks.
        useStore.setState({ focusId: next.id, anchor: next.id });
      } else s.select([next.id], next.id, next.id);
    };
    galleryNav.step = step;
    const onKey = (e: KeyboardEvent) => {
      // Esc in a text field leaves the field (after the field's own Esc handling).
      if (e.key === "Escape" && isTyping(e.target)) {
        const el = e.target as HTMLElement;
        setTimeout(() => el.blur());
        return;
      }
      const ui = useUi.getState();
      if (isTyping(e.target) || ui.prompt || ui.binEditor || ui.menu || ui.tagManager || ui.shortcuts || useStore.getState().settingsOpen) return;
      // An open dropdown closes itself on Esc; nothing else should happen then.
      if (e.key === "Escape" && document.querySelector(".popover")) return;
      const s = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const vis = visibleRef.current;
      const sel = s.selection;
      const k = e.key.toLowerCase();

      // Ctrl/⌘+Shift+C and V: copy the tags of the selection, and put them on other items.
      if (mod && e.shiftKey && (k === "c" || k === "v")) {
        e.preventDefault();
        if (!sel.length) return;
        if (k === "c") copyTags(sel);
        else pasteTags(sel);
        return;
      }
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
        // In selection mode marks from other places (gathered across folders) are kept.
        const all = vis.map((i) => i.id);
        s.select(s.selectMode ? [...new Set([...sel, ...all])] : all, s.focusId ?? vis[0]?.id ?? null);
        return;
      }
      if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && k === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && k === "o") {
        e.preventDefault();
        openCatalog();
        return;
      }
      if (mod && e.key === ",") {
        e.preventDefault();
        s.setSettings(true);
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

      // ?: every shortcut, on one sheet.
      if (e.key === "?") {
        e.preventDefault();
        useUi.getState().openShortcuts(true);
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        useLayout.getState().unpinAll();
        ui.openTagDialog(null);
        const hidden = !s.prefs.showLeft && !s.prefs.showRight;
        s.setPrefs({ showLeft: hidden, showRight: hidden });
        return;
      }
      // Esc steps back one layer at a time: single view → focus mode → selection → the place
      // visited before (a tag opened from a folder goes back to that folder), and so on up to
      // All Items. (Menus, dialogs, dropdowns, Settings and the cover editor close themselves first.)
      if (e.key === "Escape") {
        const lay = useLayout.getState();
        if (lay.pinned.left || lay.pinned.right) return lay.unpinAll();
        if (ui.tagDialog) return ui.openTagDialog(null);
        if (s.view === "single") s.setView("mosaic");
        else if (s.focusMode) s.setFocusMode(false);
        else if (s.selectMode) s.setSelectMode(false);
        else if (s.selection.length) s.select([], null, null);
        else if (cloudEscape()) return;
        else s.goBack();
        return;
      }
      // X: selection mode on or off.
      if (k === "x") {
        s.setSelectMode(!s.selectMode);
        return;
      }
      // Space is for panning a zoomed image (held), not for switching views: that is G and E.
      // In selection mode it marks or unmarks the item the arrows are on.
      if (e.key === " ") {
        e.preventDefault();
        if (s.selectMode && s.view === "mosaic" && s.focusId) {
          const id = s.focusId;
          s.select(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id], id, id);
        }
        return;
      }
      if (k === "f") return s.setFocusMode(!s.focusMode);
      // M mosaic, G grid, L list (E is the single view).
      const layouts: Record<string, "mosaic" | "grid" | "list"> = { m: "mosaic", g: "grid", l: "list" };
      if (layouts[k]) {
        if (s.prefs.gallery !== layouts[k]) s.setPrefs({ gallery: layouts[k] });
        return s.setView("mosaic");
      }
      // N: the Cloud of tags.
      if (k === "n") return openCloud();
      // C clears the filters (in the single view C takes a video frame instead: see Viewer).
      if (k === "c") {
        if (s.view === "single") return;
        if (activeFilterCount(s.filters)) {
          s.resetFilters();
          s.toast(t("Filters cleared"), "info");
        }
        return;
      }
      // J: in the grid, pictures only ↔ pictures with their information.
      if (k === "j") {
        if (s.view !== "mosaic") return;
        if (s.prefs.gallery !== "grid") return;
        const next = s.prefs.gridInfo ? 0 : 1;
        s.setPrefs({ gridInfo: next });
        s.toast(next ? t("Grid: with information") : t("Grid: pictures only"), "info");
        return;
      }
      if (k === "e") return s.setView("single");

      // Moving between items: the arrows, or W A S D. Left/right go to the previous and next
      // item; in the grid and the mosaic up/down go to the item above and below (in the single
      // view, to the previous and next item too).
      const wasd: Record<string, string> = { w: "ArrowUp", a: "ArrowLeft", s: "ArrowDown", d: "ArrowRight" };
      const dirKey = e.key.startsWith("Arrow") ? e.key : wasd[k];
      if (dirKey === "ArrowRight" || dirKey === "ArrowLeft" || dirKey === "ArrowDown" || dirKey === "ArrowUp") {
        e.preventDefault();
        step(dirKey, e.shiftKey);
        return;
      }

      if (!sel.length) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        removeSmart(sel);
        return;
      }
      if (/^[0-5]$/.test(e.key)) return s.change(sel, "rating", Number(e.key));
      // T: tags for the selection, in a panel at the right (T again goes back to its field).
      if (k === "t") {
        e.preventDefault();
        if (s.view === "single" || s.items.some((i) => sel.includes(i.id) && i.deletedAt === null)) useUi.getState().openTagDialog(sel);
        return;
      }
      // The "flag" field holds the favorite mark: 1 = favorite, 0 = not.
      if (k === "p") return s.change(sel, "flag", 1);
      if (k === "u") return s.change(sel, "flag", 0);
      const labelKeys: Record<string, string> = { "6": "red", "7": "yellow", "8": "green", "9": "blue" };
      if (labelKeys[e.key]) {
        const items = s.items.filter((i) => sel.includes(i.id));
        const all = items.every((i) => i.label === labelKeys[e.key]);
        return s.change(sel, "label", all ? null : labelKeys[e.key]);
      }
    };
    window.addEventListener("keydown", onKey);
    // The mouse's Back button goes back too: out of the single view, then to the place before.
    const onMouseBack = (e: MouseEvent) => {
      if (e.button !== 3) return;
      e.preventDefault();
      const s = useStore.getState();
      if (s.view === "single") s.setView("mosaic");
      else s.goBack();
    };
    window.addEventListener("mouseup", onMouseBack);
    return () => {
      galleryNav.step = null;
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mouseup", onMouseBack);
    };
  }, []);

  const focusMode = useStore((s) => s.focusMode);
  const bins = useStore((s) => s.bins);
  const title = sourceTitle(source, folders, bins);
  // While a panel is being dragged its width lives here; it is saved when the drag ends.
  const [drag, setDrag] = useState<{ left?: number; right?: number }>({});
  const leftW = drag.left ?? prefs.leftWidth;
  const rightW = drag.right ?? prefs.rightWidth;
  // A narrow window hides the panels that leave too little room for the gallery.
  const winW = useWindowWidth();
  // The tag panel (T) takes the right panel's place, even where that one is hidden (also in focus
  // mode). It never floats over the picture being tagged: in a narrow window the left panel gives way.
  const tagOpen = useUi((s) => !!s.tagDialog);
  useEffect(() => () => useUi.getState().openTagDialog(null), []);
  const auto = autoHide(winW, { left: prefs.showLeft, right: prefs.showRight || tagOpen, leftW, rightW, keepRight: tagOpen });
  useEffect(() => useLayout.getState().setAuto(auto), [auto.left, auto.right]); // eslint-disable-line react-hooks/exhaustive-deps
  const pinned = useLayout((s) => s.pinned);
  const showLeft = prefs.showLeft && !focusMode && !auto.left;
  const showRight = tagOpen || (prefs.showRight && !focusMode && !auto.right);
  // A panel opened with its button while the window is narrow closes on a click elsewhere.
  useEffect(() => {
    if (!pinned.left && !pinned.right) return;
    const down = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (t?.closest?.(".peek, [data-panel-toggle], .context-menu, .popover, .modal-back, .new-pop, .token-pop")) return;
      useLayout.getState().unpinAll();
    };
    window.addEventListener("mousedown", down);
    return () => window.removeEventListener("mousedown", down);
  }, [pinned.left, pinned.right]);
  const cols = `${showLeft ? `${leftW}px` : "0px"} minmax(0, 1fr) ${showRight ? `${rightW}px` : "0px"}`;
  const peek = useEdgePeek({ left: !showLeft, right: !showRight, top: focusMode, leftW, rightW });

  const galleryBg = useStore((s) => s.prefs.galleryBg);
  const tagging = source.kind === "tagging";
  const taggingHome = tagging && !source.tag;
  const cloudOn = prefs.gallery === "cloud" && source.kind !== "similar" && !tagging;
  const { base: cloudBase, scope: cloudScope } = useCloudBase(cloudOn);
  const isMac = useStore((s) => s.app?.platform) === "macos";
  return (
    <div
      className={`app ${focusMode ? "focus-mode" : ""} ${isMac ? "mac" : ""} ${showLeft ? "" : "no-left"} ${drag.left || drag.right ? "resizing" : ""}`}
      style={{ gridTemplateColumns: cols }}
    >
      {/* Panels stay mounted while hidden (Tab, F), so bringing them back is instant. */}
      <div className={`panel-slot ${showLeft ? "" : "collapsed"}`} aria-hidden={!showLeft || undefined}>
        <Sidebar />
      </div>
      {showLeft && (
        <ResizeHandle side="left" width={leftW} limits={LEFT_W} onDrag={(w) => setDrag({ left: w })} onEnd={(w) => (useStore.getState().setPrefs({ leftWidth: w }), setDrag({}))} />
      )}
      {showRight && (
        <ResizeHandle side="right" width={rightW} limits={RIGHT_W} onDrag={(w) => setDrag({ right: w })} onEnd={(w) => (useStore.getState().setPrefs({ rightWidth: w }), setDrag({}))} />
      )}
      {(peek.left || (pinned.left && !showLeft)) && (
        <div className="peek peek-left" style={{ width: leftW }}>
          <Sidebar />
        </div>
      )}
      {(peek.right || (pinned.right && !showRight)) && (
        <div className="peek peek-right" style={{ width: rightW }}>
          <Inspector />
        </div>
      )}
      <main className="center">
        {/* macOS draws its window buttons over the top-left corner: keep that strip free when nothing else does. */}
        {isMac && focusMode && <div className="mac-titlebar" data-tauri-drag-region />}
        {!focusMode && <Toolbar title={title} count={visible.length} />}
        {view === "mosaic" && !focusMode && !taggingHome && <FilterBar />}
        {view === "mosaic" && !focusMode && tagging && <TaggingBar count={visible.length} total={unfiltered} />}
        {focusMode && peek.top && (
          <div className="peek peek-top">
            <Toolbar title={title} count={visible.length} />
            {view === "mosaic" && <FilterBar />}
          </div>
        )}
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
          {/* The mosaic stays mounted (hidden) under the single view, so going back to it is instant. */}
          {cloudOn && total > 0 && (
            <Suspense fallback={<div className="empty"><div className="spinner" /></div>}>
              <Cloud base={cloudBase} visible={visible} scope={cloudScope} hidden={view === "single"} />
            </Suspense>
          )}
          {!cloudOn && source.kind !== "similar" && visible.length > 0 && <Mosaic items={visible} hidden={view === "single"} />}
          {view === "single" ? (
            source.kind === "similar" ? <DuplicateCompare items={visible} /> : <Viewer items={visible} />
          ) : taggingHome ? (
            <TaggingHome />
          ) : tagging && !visible.length && !activeFilterCount(useStore.getState().filters) ? (
            <TaggingEmpty />
          ) : visible.length || (cloudOn && total > 0) ? (
            source.kind === "similar" ? <DuplicateList items={visible} /> : null
          ) : (
            <Empty
              kind={
                total === 0
                  ? "library"
                  : (source.kind === "similar" && groups === null) || searching
                    ? "loading"
                    : source.kind === "trash"
                      ? "trash"
                      : "filtered"
              }
            />
          )}
          <SelectBar />
        </div>
        <DropOverlay />
      </main>
      <div className={`panel-slot ${showRight ? "" : "collapsed"}`} aria-hidden={!showRight || undefined}>
        {tagOpen ? <TagPanel /> : <Inspector />}
      </div>
      <Settings />
    </div>
  );
}

function useWindowWidth() {
  const [w, setW] = useState(window.innerWidth);
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w;
}

/** The strip on a side panel's inner edge that resizes it. Double-click restores the default width. */
function ResizeHandle({
  side,
  width,
  limits,
  onDrag,
  onEnd,
}: {
  side: "left" | "right";
  width: number;
  limits: { min: number; max: number; def: number };
  onDrag: (w: number) => void;
  onEnd: (w: number) => void;
}) {
  return (
    <div
      className={`resize-handle ${side}`}
      style={side === "left" ? { left: width - 3 } : { right: width - 3 }}
      onDoubleClick={() => onEnd(limits.def)}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        const x0 = e.clientX;
        let w = width;
        const move = (ev: PointerEvent) => {
          const d = side === "left" ? ev.clientX - x0 : x0 - ev.clientX;
          w = Math.round(Math.max(limits.min, Math.min(limits.max, width + d)));
          onDrag(w);
        };
        const up = () => {
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerup", up);
          el.removeEventListener("pointercancel", up);
          onEnd(w);
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", up);
        el.addEventListener("pointercancel", up);
      }}
    />
  );
}

/** How close to a window edge (px) the pointer must come to bring out a hidden panel. */
const EDGE = 6;
/** How far past a shown panel (px) the pointer must move, toward the middle, to put it away. */
const LEAVE_MARGIN = 48;

/**
 * Hidden panels (Tab, focus mode) come out when the pointer touches their window edge and go
 * away when it moves back toward the middle. The top edge brings out the toolbar in focus mode.
 */
function useEdgePeek(o: { left: boolean; right: boolean; top: boolean; leftW: number; rightW: number }) {
  const [peek, setPeek] = useState({ left: false, right: false, top: false });
  const opts = useRef(o);
  opts.current = o;
  const isMac = navigator.userAgent.includes("Mac");

  useEffect(() => {
    let timer: number | undefined;
    let pending: keyof typeof peek | null = null;
    const show = (side: keyof typeof peek) => {
      if (pending === side) return;
      clearTimeout(timer);
      pending = side;
      // A short pause, so the pointer passing by an edge does not open anything.
      timer = window.setTimeout(() => {
        pending = null;
        setPeek((p) => (p[side] ? p : { ...p, [side]: true }));
      }, 90);
    };
    const cancel = () => {
      clearTimeout(timer);
      pending = null;
    };
    const onMove = (e: MouseEvent) => {
      const c = opts.current;
      const x = e.clientX,
        y = e.clientY,
        w = window.innerWidth;
      // Something opened from a panel (a menu, a dialog) keeps it out.
      const ui = useUi.getState();
      if (ui.menu || ui.prompt || ui.binEditor) return;
      const inPeek = (e.target as Element | null)?.closest?.(".peek, .context-menu, .popover");

      setPeek((p) => {
        const next = { ...p };
        if (p.left && (!c.left || (x > c.leftW + LEAVE_MARGIN && !inPeek))) next.left = false;
        if (p.right && (!c.right || (x < w - c.rightW - LEAVE_MARGIN && !inPeek))) next.right = false;
        if (p.top) {
          const bar = document.querySelector(".peek-top")?.getBoundingClientRect();
          if (!c.top || (y > (bar?.bottom ?? 100) + LEAVE_MARGIN && !inPeek)) next.top = false;
        }
        return next.left === p.left && next.right === p.right && next.top === p.top ? p : next;
      });

      // The macOS window buttons sit in the top-left corner: that corner does not open the left panel.
      if (c.left && x <= EDGE && !(isMac && y < 40)) show("left");
      else if (c.right && x >= w - 1 - EDGE) show("right");
      else if (c.top && y <= EDGE) show("top");
      else cancel();
    };
    const onLeave = () => cancel();
    window.addEventListener("mousemove", onMove);
    document.documentElement.addEventListener("mouseleave", onLeave);
    return () => {
      cancel();
      window.removeEventListener("mousemove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeave);
    };
  }, [isMac]);

  return { left: peek.left && o.left, right: peek.right && o.right, top: peek.top && o.top };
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
        <h2>{t("Start your collection")}</h2>
        <p>
          {t("Paste an image with")} <span className="kbd">{mod}</span>{t(", drop files anywhere in this window, or import from your computer.")}
        </p>
        <div className="row-gap center">
          <button className="primary-btn" onClick={() => importDialog()}>
            <ImagePlus size={15} /> {t("Import files")}
          </button>
          <button className="ghost-btn" onClick={() => useStore.getState().paste()}>
            <ClipboardPaste size={15} /> {t("Paste")}
          </button>
        </div>
      </div>
    );
  if (kind === "trash")
    return (
      <div className="empty">
        <h2>{t("Trash is empty")}</h2>
        <p>{t("Items moved to Trash stay here until you empty it.")}</p>
      </div>
    );
  if (!activeFilterCount(useStore.getState().filters))
    return (
      <div className="empty">
        <h2>{t("Nothing here")}</h2>
        <p>{useStore.getState().source.kind === "similar" ? t("No possible duplicates right now.") : t("This view has no items yet.")}</p>
        {useStore.getState().source.kind === "similar" && useStore.getState().dupLevel !== "loose" && (
          <p className="muted small">{t("To look further, choose Loose at the top.")}</p>
        )}
      </div>
    );
  return (
    <div className="empty">
      <div className="empty-art">
        <SearchX size={28} />
      </div>
      <h2>{t("Nothing matches")}</h2>
      <p>{t("Try removing some filters.")}</p>
      <button className="ghost-btn danger" onClick={() => useStore.getState().resetFilters()}>
        {t("Clear filters")}
      </button>
    </div>
  );
}
