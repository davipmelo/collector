import { create } from "zustand";
import { api, errorText, type AppInfo, type Change, type Folder, type ImportReport, type Item, type LibInfo } from "./api";
import { emptyFilters, type Filters, type Sort, type Source } from "./filter";
import { processPending } from "./clientMedia";

export type Playback = "hover" | "always";
export type Theme = "dark" | "light" | "system";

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
}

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
};

function loadPrefs(): Prefs {
  try {
    const prefs: Prefs = { ...defaultPrefs, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") };
    if (prefs.tileGap === 3) prefs.tileGap = 6; // "Thin" was 3 px until 0.1.2
    return prefs;
  } catch {
    return defaultPrefs;
  }
}

export interface Toast {
  id: number;
  text: string;
  tone: "info" | "ok" | "warn" | "error";
}

let toastSeq = 0;

interface State {
  app: AppInfo | null;
  lib: LibInfo | null;
  items: Item[];
  folders: Folder[];
  /** Tags created on their own (may have no items yet). */
  tagList: string[];
  source: Source;
  filters: Filters;
  similarGroups: string[][] | null;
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

  init(): Promise<void>;
  setLib(lib: LibInfo | null): Promise<void>;
  reload(): Promise<void>;
  setSource(s: Source): void;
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
  handleReport(r: ImportReport): void;
  toast(text: string, tone?: Toast["tone"]): void;
  setSettings(open: boolean): void;
  toggleExpanded(id: string, open?: boolean): void;
  setFocusMode(on: boolean): void;
  setTagLive(tag: string, live: boolean): Promise<void>;
  /** Folder new items go into: the folder being viewed, if any. */
  currentFolder(): string | null;
}

function applyLocal(item: Item, field: string, value: unknown): Item {
  const it = { ...item };
  if (field.startsWith("tag:")) {
    const t = field.slice(4);
    it.tags = value ? Array.from(new Set([...it.tags, t])).sort() : it.tags.filter((x) => x !== t);
    return it;
  }
  if (field.startsWith("folder:")) {
    const f = field.slice(7);
    it.folders = value ? Array.from(new Set([...it.folders, f])) : it.folders.filter((x) => x !== f);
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
  tagList: [],
  source: { kind: "all" },
  filters: emptyFilters,
  similarGroups: null,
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

  async init() {
    const app = await api.getState();
    set({ app });
    await get().setLib(app.library);
  },

  async setLib(lib) {
    set({ lib, items: [], folders: [], selection: [], focusId: null, source: { kind: "all" }, similarGroups: null });
    if (lib) {
      await get().reload();
      processPending();
    }
  },

  async reload() {
    if (!get().lib) return;
    try {
      const [items, folders, tagList] = await Promise.all([api.getItems(), api.getFolders(), api.getTags()]);
      const ids = new Set(items.map((i) => i.id));
      set((s) => ({
        items,
        folders,
        tagList,
        thumbVersion: s.thumbVersion + 1,
        selection: s.selection.filter((id) => ids.has(id)),
        focusId: s.focusId && ids.has(s.focusId) ? s.focusId : null,
      }));
    } catch (e) {
      get().toast(errorText(e), "error");
    }
  },

  setSource(source) {
    set({ source, selection: [], focusId: null, anchor: null, view: "mosaic" });
    if (source.kind === "similar") {
      api
        .findSimilar()
        .then((g) => set({ similarGroups: g }))
        .catch((e) => get().toast(errorText(e), "error"));
    }
  },

  setFilters(p) {
    set((s) => ({ filters: { ...s.filters, ...p } }));
  },
  resetFilters() {
    set({ filters: emptyFilters });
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
    set({ view });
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

  handleReport(r) {
    const { toast } = get();
    if (r.imported.length) toast(`Added ${r.imported.length} item${r.imported.length > 1 ? "s" : ""}`, "ok");
    if (r.duplicates.length) {
      const n = r.duplicates.length;
      toast(`${n === 1 ? "1 is identical to an item" : `${n} are identical to items`} already in the library. See Possible Duplicates.`, "info");
    }
    if (r.failed.length) toast(`${r.failed.length} could not be added: ${r.failed[0].error}`, "error");
    if (r.unsupported) toast(`${r.unsupported} file${r.unsupported > 1 ? "s" : ""} of unsupported type ignored`, "info");
    get()
      .reload()
      .then(() => {
        if (r.imported.length) get().select(r.imported.slice(-1));
        if (r.needsClient.length) processPending();
      });
  },

  toast(text, tone = "info") {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), tone === "error" ? 7000 : 3800);
  },

  setSettings(settingsOpen) {
    set({ settingsOpen });
  },

  toggleExpanded(id, open) {
    set((s) => ({ expanded: { ...s.expanded, [id]: open ?? !s.expanded[id] } }));
  },

  setFocusMode(focusMode) {
    set({ focusMode });
    if (focusMode) get().toast("Press F or Esc to show the panels again", "info");
  },

  async setTagLive(tag, live) {
    const t = tag.trim();
    if (!t) return;
    set((s) => ({
      tagList: live ? Array.from(new Set([...s.tagList, t])).sort((a, b) => a.localeCompare(b)) : s.tagList.filter((x) => x !== t),
    }));
    try {
      await api.applyChanges([{ x: "tag", e: t, f: "live", v: live }]);
    } catch (e) {
      get().toast(errorText(e), "error");
    }
  },

  currentFolder() {
    const src = get().source;
    return src.kind === "folder" ? src.id : null;
  },
}));
