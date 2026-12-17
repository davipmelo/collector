import { create } from "zustand";
import { api, errorText, type Bin, type OfflineCheck, type AppInfo, type Change, type Folder, type ImportReport, type Item, type LibInfo, type Tag, type TagGroup } from "./api";
import { setTagIndex, tagName, type TagSort } from "./tags";
import { autoMergeTags } from "./tagActions";
import { emptyFilters, type Filters, type Sort, type Source } from "./filter";
import { processPending } from "./clientMedia";
import { clearThumbCache } from "./thumbCache";
import { changeLabel, clearHistory, record, withoutHistory } from "./history";
import { t, tn } from "./i18n";
import { prewarmCloud, resetCloud } from "./cloud/engine";

export type Playback = "hover" | "always";
import type { Theme } from "./themes";
export type { Theme } from "./themes";

export interface Prefs {
  theme: Theme;
  playback: Playback;
  zoom: number;
  sort: Sort;
  showLeft: boolean;
  showRight: boolean;
  /** Gallery background (mosaic and single view); null follows the theme. */
  galleryBg: string | null;
  /** Corner rounding of mosaic thumbnails, px. */
  tileRadius: number;
  /** Space between mosaic thumbnails, px. */
  tileGap: number;
  /** A folder also shows the items of all its subfolders. */
  includeSubfolders: boolean;
  /** Widths of the side panels, px (each computer keeps its own). */
  leftWidth: number;
  rightWidth: number;
  /** Videos in the single view start with sound (false: muted). */
  videoSound: boolean;
  /** How the gallery lays out items: by their own proportions, all square, as a list, or the Cloud of tags. */
  gallery: "mosaic" | "grid" | "list" | "cloud";
  /** Width of the list's Name column (px); null: it takes whatever room the other columns leave. */
  listNameW: number | null;
  /** The list's columns, in order, with their widths (px). */
  listCols: ListCol[];
  /** Which defaults the columns were last brought up to (2: the Type column). */
  listColsV?: number;
  /** The right panel shows the selected item's picture (it can be folded away). */
  inspPreview: boolean;
  /** Every tag list's order: by name, or by how many items have each tag. */
  tagSort: TagSort;
  /** Favorite tags come first in every tag list. */
  tagFavFirst: boolean;
  /** Information under each square of the grid (J cycles): 0 none, 1 some, 2 more. */
  gridInfo: 0 | 1 | 2;
  /** The grid shows each picture whole in its square, with plain bars beside it (false: cropped to fill it). */
  gridWhole: boolean;
  /** How much the app moves (see motion.ts); unset: from the system's "reduce motion". */
  motion?: "off" | "fast" | "fancy";
}

export type ListColKey = "kind" | "size" | "dims" | "rating" | "label" | "tags" | "folders" | "imported" | "created" | "ext" | "detail" | "site";
export interface ListCol {
  key: ListColKey;
  w: number;
}
/** The list's columns as they start (the name column is always there, first, and fills the rest). */
export const DEFAULT_LIST_COLS: ListCol[] = [
  { key: "kind", w: 96 },
  { key: "tags", w: 190 },
  { key: "rating", w: 86 },
  { key: "dims", w: 100 },
  { key: "size", w: 74 },
  { key: "imported", w: 110 },
];

export const LEFT_W = { min: 200, max: 440, def: 248 };
export const RIGHT_W = { min: 260, max: 560, def: 300 };

/** Called just before the view changes between the gallery and the single view (see hero.ts). */
export const viewChangeHooks: ((from: "mosaic" | "single", to: "mosaic" | "single", focusId: string | null) => void)[] = [];

const PREFS_KEY = "collector.prefs";
const defaultPrefs: Prefs = {
  theme: "dark",
  playback: "always",
  zoom: 250,
  sort: { key: "imported", desc: true },
  showLeft: true,
  showRight: true,
  galleryBg: null,
  tileRadius: 10,
  tileGap: 10,
  includeSubfolders: false,
  leftWidth: LEFT_W.def,
  rightWidth: RIGHT_W.def,
  videoSound: true,
  gallery: "mosaic",
  gridInfo: 0,
  gridWhole: false,
  listNameW: null,
  inspPreview: true,
  listCols: DEFAULT_LIST_COLS,
  listColsV: 2,
  tagSort: "name",
  tagFavFirst: true,
};

function loadPrefs(): Prefs {
  try {
    const prefs: Prefs = { ...defaultPrefs, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") };
    if (prefs.tileGap === 3) prefs.tileGap = 6; // "Thin" was 3 px until 0.1.2
    if ((prefs.theme as string) === "amber") prefs.theme = "dark"; // Amber was removed in 0.2.2
    if (!Array.isArray(prefs.listCols) || !prefs.listCols.length) prefs.listCols = DEFAULT_LIST_COLS;
    // The columns as first tried before 0.4.0 came out: back to the defaults (with Type) once.
    if (!prefs.listColsV) {
      prefs.listCols = DEFAULT_LIST_COLS;
      prefs.listColsV = 2;
    }
    return prefs;
  } catch {
    return defaultPrefs;
  }
}

export interface Toast {
  id: number;
  text: string;
  tone: "info" | "ok" | "warn" | "error";
  leaving?: boolean;
}

let toastSeq = 0;

interface State {
  app: AppInfo | null;
  lib: LibInfo | null;
  items: Item[];
  folders: Folder[];
  /** Every tag (see tags.ts): those kept on their own and those items have. */
  tags: Tag[];
  tagGroups: TagGroup[];
  /** Smart bins (see bins.ts). */
  bins: Bin[];
  source: Source;
  /** Places visited before the open one, latest last: Esc goes back through them. */
  backStack: { source: Source; focusId: string | null }[];
  filters: Filters;
  similarGroups: string[][] | null;
  /** Sensitivity of Possible Duplicates (kept on this computer). */
  dupLevel: DupLevel;
  /** A duplicate search is running. */
  dupScanning: boolean;
  view: "mosaic" | "single";
  selection: string[];
  anchor: string | null;
  focusId: string | null;
  prefs: Prefs;
  randomSeed: number;
  thumbVersion: number;
  progress: { done: number; total: number; label?: string } | null;
  toasts: Toast[];
  settingsOpen: boolean;
  expanded: Record<string, boolean>;
  /** F: only the gallery or image is shown. */
  focusMode: boolean;
  /** Selection mode (X): a click marks or unmarks an item, and a bar acts on the marked ones. */
  selectMode: boolean;
  /** Whether the open catalog's files are on this computer or only in the cloud. */
  offline: OfflineCheck | null;
  /** Show the "make the folder available offline" notice. */
  offlineWarning: boolean;

  init(): Promise<void>;
  setLib(lib: LibInfo | null): Promise<void>;
  reload(): Promise<void>;
  setSource(s: Source): void;
  /** Back to the place visited before (and the item that was focused there); false if none. */
  goBack(): boolean;
  setFilters(p: Partial<Filters>): void;
  resetFilters(): void;
  setPrefs(p: Partial<Prefs>): void;
  setView(v: "mosaic" | "single"): void;
  select(ids: string[], focus?: string | null, anchor?: string | null): void;
  change(ids: string[], field: string, value: unknown): Promise<void>;
  changeFolder(id: string, field: string, value: unknown): Promise<void>;
  createFolder(name: string, parent: string | null): Promise<Folder | null>;
  importPaths(paths: string[], folderId?: string | null): Promise<void>;
  paste(): Promise<void>;
  handleReport(r: ImportReport): Promise<void>;
  toast(text: string, tone?: Toast["tone"]): void;
  setSettings(open: boolean): void;
  toggleExpanded(id: string, open?: boolean): void;
  setFocusMode(on: boolean): void;
  setSelectMode(on: boolean): void;
  setDupLevel(level: DupLevel): void;
  /** Look for possible duplicates again now. */
  rescanDuplicates(): void;
  /** Read the tags and their groups again. */
  refreshTags(): Promise<void>;
  /** Folder new items go into: the folder being viewed, if any. */
  currentFolder(): string | null;
  /** Tags new items get: the tags being viewed or filtered by, when it is clear which. */
  currentTags(): string[];
}

let dupTimer: number | undefined;
let dupSig = "";
let dupRun = 0;

/** How alike two items must be to count as possible duplicates (see dups.rs). */
export type DupLevel = "strict" | "normal" | "loose";
const DUP_LEVEL_KEY = "collector.dupLevel";
function loadDupLevel(): DupLevel {
  const v = localStorage.getItem(DUP_LEVEL_KEY);
  return v === "strict" || v === "loose" ? v : "normal";
}

/** Looks for possible duplicates in the background (the sidebar shows how many groups). */
function refreshDuplicates(delay: number) {
  clearTimeout(dupTimer);
  dupTimer = window.setTimeout(async () => {
    const run = ++dupRun;
    useStore.setState({ dupScanning: true });
    try {
      const g = await api.findSimilar(useStore.getState().dupLevel);
      if (run === dupRun && useStore.getState().lib) useStore.setState({ similarGroups: g });
    } catch (e) {
      console.warn("duplicate search failed", e);
    } finally {
      if (run === dupRun) useStore.setState({ dupScanning: false });
    }
  }, delay);
}

const OFFLINE_DISMISS_KEY = "collector.offlineWarningOff";

/** Checks whether a catalog in a cloud folder is really on this computer; warns once per catalog open. */
async function checkOffline(path: string) {
  try {
    const r = await api.checkOffline();
    if (useStore.getState().lib?.path !== path) return;
    useStore.setState({ offline: r });
    const off: string[] = JSON.parse(localStorage.getItem(OFFLINE_DISMISS_KEY) ?? "[]");
    if (r.provider === "drive" && r.cloudOnly > 0 && !off.includes(path)) useStore.setState({ offlineWarning: true });
  } catch (e) {
    console.warn("offline check failed", e);
  }
}

export function dismissOfflineWarning(forever: boolean) {
  const path = useStore.getState().lib?.path;
  if (forever && path) {
    const off: string[] = JSON.parse(localStorage.getItem(OFFLINE_DISMISS_KEY) ?? "[]");
    localStorage.setItem(OFFLINE_DISMISS_KEY, JSON.stringify([...new Set([...off, path])]));
  }
  useStore.setState({ offlineWarning: false });
}

/** Which folders are open in the left panel, kept per catalog on this computer, so the app reopens as it was left. */
const EXPANDED_KEY = (libId: string) => `collector.expanded.${libId}`;
function loadExpanded(libId: string): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(EXPANDED_KEY(libId)) ?? "{}");
  } catch {
    return {};
  }
}

function applyLocal(item: Item, field: string, value: unknown): Item {
  const it = { ...item };
  if (field.startsWith("tag:")) {
    const t = field.slice(4);
    it.tags = value ? Array.from(new Set([...it.tags, t])) : it.tags.filter((x) => x !== t);
    return it;
  }
  if (field.startsWith("folder:")) {
    const f = field.slice(7);
    it.folders = value ? Array.from(new Set([...it.folders, f])) : it.folders.filter((x) => x !== f);
    return it;
  }
  if (field.startsWith("notTag:")) {
    const t = field.slice(7);
    const have = it.notTags ?? [];
    it.notTags = value ? Array.from(new Set([...have, t])) : have.filter((x) => x !== t);
    return it;
  }
  if (field.startsWith("pin:")) {
    const place = field.slice(4);
    const pins = { ...it.pins };
    if (typeof value === "number") pins[place] = value;
    else delete pins[place];
    it.pins = pins;
    return it;
  }
  (it as unknown as Record<string, unknown>)[field] = value;
  return it;
}

export const useStore = create<State>((set, get) => ({
  app: null,
  lib: null,
  items: [],
  folders: [],
  tags: [],
  tagGroups: [],
  bins: [],
  source: { kind: "all" },
  backStack: [],
  filters: emptyFilters,
  similarGroups: null,
  dupLevel: loadDupLevel(),
  dupScanning: false,
  view: "mosaic",
  selection: [],
  anchor: null,
  focusId: null,
  prefs: loadPrefs(),
  randomSeed: Math.floor(Math.random() * 1e9),
  thumbVersion: 0,
  progress: null,
  toasts: [],
  settingsOpen: false,
  expanded: {},
  focusMode: false,
  selectMode: false,
  offline: null,
  offlineWarning: false,

  async init() {
    const app = await api.getState();
    set({ app });
    await get().setLib(app.library);
  },

  async setLib(lib) {
    if (lib?.path !== get().lib?.path) {
      clearThumbCache();
      clearHistory();
      resetCloud();
    }
    set({ lib, items: [], folders: [], bins: [], selection: [], focusId: null, source: { kind: "all" }, backStack: [], similarGroups: null, offline: null, expanded: lib ? loadExpanded(lib.id) : {} });
    if (lib) {
      await get().reload();
      processPending();
      // Up to 0.1.2 an item could be "rejected" (flag -1). That mark is gone: make it neutral.
      const rejected = get().items.filter((i) => i.flag === -1).map((i) => i.id);
      if (rejected.length) await withoutHistory(() => get().change(rejected, "flag", 0));
      checkOffline(lib.path);
      refreshDuplicates(1500);
      prewarmCloud(lib.id, () => get().items);
    }
  },

  async reload() {
    if (!get().lib) return;
    try {
      const [items, folders, tags, tagGroups, bins] = await Promise.all([
        api.getItems(),
        api.getFolders(),
        api.getTags(),
        api.getTagGroups(),
        api.getBins(),
      ]);
      const ids = new Set(items.map((i) => i.id));
      setTagIndex(tags);
      set((s) => ({
        items,
        folders,
        tags,
        tagGroups,
        bins,
        thumbVersion: s.thumbVersion + 1,
        selection: s.selection.filter((id) => ids.has(id)),
        focusId: s.focusId && ids.has(s.focusId) ? s.focusId : null,
      }));
      // Look for duplicates again only when items came, went or got their picture analyzed.
      let alive = 0,
        hashed = 0;
      for (const it of items) if (it.deletedAt === null) (alive++, it.media?.phash && hashed++);
      const sig = `${alive}/${hashed}/${items.length}`;
      if (sig !== dupSig) {
        dupSig = sig;
        refreshDuplicates(2000);
      }
      // Tags of the same name made on two computers become one.
      if (await autoMergeTags()) await get().reload();
    } catch (e) {
      get().toast(errorText(e), "error");
    }
  },

  setSource(source) {
    const s = get();
    const same = JSON.stringify(s.source) === JSON.stringify(source);
    // Remember where we were, so Esc can come back here. A place already in the trail is
    // cut back to (going round in circles doesn't make the way back longer).
    let backStack = s.backStack;
    if (!same) {
      const key = JSON.stringify(source);
      const at = backStack.findIndex((b) => JSON.stringify(b.source) === key);
      backStack = at >= 0 ? backStack.slice(0, at) : [...backStack, { source: s.source, focusId: s.focusId }].slice(-50);
    }
    // In selection mode the marks are kept from place to place (so items from several folders
    // can be gathered); otherwise a new place starts with nothing selected.
    const keep = s.selectMode ? {} : { selection: [], anchor: null };
    set({ source, backStack, ...keep, focusId: null, view: "mosaic" });
    if (source.kind === "similar") refreshDuplicates(0);
  },

  goBack() {
    const s = get();
    const prev = s.backStack[s.backStack.length - 1];
    if (!prev) {
      if (s.source.kind === "all") return false;
      set({ source: { kind: "all" }, ...(s.selectMode ? {} : { selection: [] }), focusId: null, anchor: null, view: "mosaic" });
      return true;
    }
    // The item that was focused there comes back focused, but not selected: the next Esc goes on back.
    const alive = prev.focusId && s.items.some((i) => i.id === prev.focusId) ? prev.focusId : null;
    set({ source: prev.source, backStack: s.backStack.slice(0, -1), ...(s.selectMode ? {} : { selection: [] }), focusId: alive, anchor: alive, view: "mosaic" });
    if (prev.source.kind === "similar") refreshDuplicates(0);
    return true;
  },

  setFilters(p) {
    set((s) => ({ filters: { ...s.filters, ...p } }));
  },
  resetFilters() {
    // The search box keeps looking the way it was (by words or by meaning).
    set((s) => ({ filters: { ...emptyFilters, meaning: s.filters.meaning } }));
  },

  setPrefs(p) {
    const prefs = { ...get().prefs, ...p };
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    set({ prefs });
    if (p.sort?.key === "random") set({ randomSeed: Math.floor(Math.random() * 1e9) });
  },

  setView(view) {
    const s = get();
    if (view === "single" && !s.focusId) return;
    for (const f of viewChangeHooks) f(s.view, view, s.focusId);
    // Opening an item large ends selection mode (its marks stay).
    set(view === "single" ? { view, selectMode: false } : { view });
  },

  select(ids, focus, anchor) {
    set((s) => ({
      selection: ids,
      focusId: focus === undefined ? (ids[ids.length - 1] ?? null) : focus,
      anchor: anchor === undefined ? s.anchor : anchor,
    }));
  },

  async change(ids, field, value) {
    if (!ids.length) return;
    const set_ = new Set(ids);
    if (field !== "media") {
      const before = get().items.filter((it) => set_.has(it.id));
      const prev = (it: Item): unknown =>
        field.startsWith("tag:")
          ? it.tags.includes(field.slice(4))
          : field.startsWith("folder:")
            ? it.folders.includes(field.slice(7))
            : field.startsWith("pin:")
              ? (it.pins?.[field.slice(4)] ?? null)
              : field.startsWith("notTag:")
                ? (it.notTags ?? []).includes(field.slice(7))
                : ((it as unknown as Record<string, unknown>)[field] ?? null);
      const changed = before.filter((it) => prev(it) !== value);
      record(
        changeLabel(field, value, changed.length),
        changed.map((it) => ({ x: "item", e: it.id, f: field, v: prev(it) })),
        changed.map((it) => ({ x: "item", e: it.id, f: field, v: value })),
      );
    }
    set((s) => ({ items: s.items.map((it) => (set_.has(it.id) ? applyLocal(it, field, value) : it)) }));
    const changes: Change[] = ids.map((e) => ({ x: "item", e, f: field, v: value }));
    try {
      await api.applyChanges(changes);
    } catch (e) {
      get().toast(errorText(e), "error");
      get().reload();
    }
  },

  async changeFolder(id, field, value) {
    const f = get().folders.find((x) => x.id === id);
    const prev = field === "deleted" ? false : ((f as unknown as Record<string, unknown> | undefined)?.[field] ?? null);
    const labels: Record<string, string> = {
      name: "rename folder",
      parent: "move folder",
      color: "folder color",
      note: "folder note",
      cover: "folder cover",
      coverPos: "folder cover",
      deleted: value ? "delete folder" : "restore folder",
    };
    record(labels[field] ?? "folder", [{ x: "folder", e: id, f: field, v: prev }], [{ x: "folder", e: id, f: field, v: value }]);
    try {
      await api.applyChanges([{ x: "folder", e: id, f: field, v: value }]);
      set({ folders: await api.getFolders() });
      if (field === "deleted") await get().reload();
    } catch (e) {
      get().toast(errorText(e), "error");
    }
  },

  async createFolder(name, parent) {
    try {
      const f = await api.createFolder(name, parent);
      record("new folder", [{ x: "folder", e: f.id, f: "deleted", v: true }], [{ x: "folder", e: f.id, f: "deleted", v: false }]);
      set({ folders: await api.getFolders() });
      if (parent) get().toggleExpanded(parent, true);
      return f;
    } catch (e) {
      get().toast(errorText(e), "error");
      return null;
    }
  },

  async importPaths(paths, folderId) {
    if (!paths.length) return;
    const folder = folderId !== undefined ? folderId : get().currentFolder();
    set({ progress: { done: 0, total: 0 } });
    try {
      const r = await api.importPaths(paths, folder);
      get().handleReport(r);
    } catch (e) {
      get().toast(errorText(e), "error");
    } finally {
      set({ progress: null });
    }
  },

  async paste() {
    const folder = get().currentFolder();
    set({ progress: { done: 0, total: 0 } });
    try {
      const r = await api.pasteClipboard(folder);
      get().handleReport(r);
    } catch (e) {
      get().toast(errorText(e), "warn");
    } finally {
      set({ progress: null });
    }
  },

  async handleReport(r) {
    const { toast } = get();
    // Added while viewing or filtering by tags: the new items get those tags, so they show up
    // where they were added instead of vanishing behind the filter (like the open folder).
    const tags = r.imported.length ? get().currentTags() : [];
    if (r.imported.length) {
      const now = Date.now();
      const tagChanges: Change[] = tags.flatMap((tag) => r.imported.map((e): Change => ({ x: "item", e, f: `tag:${tag}`, v: true })));
      // One undo step: undoing the import also takes the tags off.
      record(
        tn(r.imported.length, "import 1 item", "import {n} items"),
        [
          ...r.imported.map((e): Change => ({ x: "item", e, f: "deletedAt", v: now })),
          ...tagChanges.map((c) => ({ ...c, v: false })),
        ],
        [...r.imported.map((e): Change => ({ x: "item", e, f: "deletedAt", v: null })), ...tagChanges],
      );
      if (tagChanges.length) {
        try {
          await api.applyChanges(tagChanges);
        } catch (e) {
          toast(errorText(e), "error");
        }
      }
    }
    if (r.imported.length && tags.length) {
      const names = tags.map(tagName).join(", ");
      toast(
        tags.length === 1
          ? tn(r.imported.length, "Added 1 item with the tag “{tags}”", "Added {n} items with the tag “{tags}”", { tags: names })
          : tn(r.imported.length, "Added 1 item with the tags {tags}", "Added {n} items with the tags {tags}", { tags: names }),
        "ok",
      );
    } else if (r.imported.length) toast(tn(r.imported.length, "Added 1 item", "Added {n} items"), "ok");
    const linkDup = r.duplicates.length === 1 && get().items.find((i) => i.id === r.duplicates[0].existingId)?.kind === "link";
    if (linkDup) toast(t("This link was already in the catalog. Both are kept: delete one if you don’t need it."), "warn");
    else if (r.duplicates.length) {
      const n = r.duplicates.length;
      toast(tn(n, "1 is identical to an item already in the catalog. See Possible Duplicates.", "{n} are identical to items already in the catalog. See Possible Duplicates."), "info");
    }
    if (r.failed.length) toast(t("{n} could not be added: {e}", { n: r.failed.length, e: r.failed[0].error }), "error");
    if (r.unsupported) toast(tn(r.unsupported, "1 file of unsupported type ignored", "{n} files of unsupported type ignored"), "info");
    return get()
      .reload()
      .then(() => {
        // New items get selected, except in selection mode, where the marks are left alone.
        if (r.imported.length && !get().selectMode) get().select(r.imported.slice(-1));
        if (r.needsClient.length) processPending();
      });
  },

  toast(text, tone = "info") {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
    // It slides away first (see .toast.leaving), then goes.
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.map((t) => (t.id === id ? { ...t, leaving: true } : t)) }));
      setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 240);
    }, tone === "error" ? 7000 : 3800);
  },

  setSettings(settingsOpen) {
    set({ settingsOpen });
  },

  toggleExpanded(id, open) {
    set((s) => ({ expanded: { ...s.expanded, [id]: open ?? !s.expanded[id] } }));
    const lib = get().lib;
    if (lib) localStorage.setItem(EXPANDED_KEY(lib.id), JSON.stringify(get().expanded));
  },

  setDupLevel(dupLevel) {
    localStorage.setItem(DUP_LEVEL_KEY, dupLevel);
    set({ dupLevel });
    refreshDuplicates(0);
  },

  rescanDuplicates() {
    refreshDuplicates(0);
  },

  setSelectMode(selectMode) {
    // Marking happens in the gallery: leave the single view for it.
    set(selectMode ? { selectMode, view: "mosaic" } : { selectMode });
  },

  setFocusMode(focusMode) {
    set({ focusMode });
    if (focusMode) get().toast(t("Press F or Esc to show the panels again"), "info");
  },

  async refreshTags() {
    try {
      const [tags, tagGroups] = await Promise.all([api.getTags(), api.getTagGroups()]);
      setTagIndex(tags);
      set({ tags, tagGroups });
    } catch (e) {
      get().toast(errorText(e), "error");
    }
  },

  currentFolder() {
    const src = get().source;
    return src.kind === "folder" ? src.id : null;
  },
  currentTags() {
    const { source: src, filters: f } = get();
    const out: string[] = [];
    // A tag open in the left panel, or several picked with "all".
    if (src.kind === "tag") out.push(src.tag);
    if (src.kind === "multi" && (src.mode === "all" || (src.tags.length === 1 && !src.folders.length))) out.push(...src.tags);
    // The Tags filter: all of them with "all", or the only one with "any". With "any" and several,
    // there is no telling which one the new item should get, so it gets none.
    if (f.tagMode === "all" || f.tags.length === 1) out.push(...f.tags);
    return [...new Set(out)].filter((id) => !f.tagsNot.includes(id));
  },
}));
