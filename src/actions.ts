import { create } from "zustand";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import { startDrag } from "@crabnebula/tauri-plugin-drag";
import { api, errorText, originalPath, thumbPath, thumbUrl, type Change, type ImportReport, type Item, type SearchEngine } from "./api";
import { copyViaCanvas } from "./clientMedia";
import { useStore } from "./store";
import { t, tn } from "./i18n";
import { record, undoGroup } from "./history";
import { dims } from "./filter";
import { tagName } from "./tags";

// ----- context menu & prompt ------------------------------------------------

export interface MenuEntry {
  label?: string;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  divider?: boolean;
  onClick?: () => void;
  /** Tooltip. */
  title?: string;
  /** Indentation level (subfolders in a folder list). */
  indent?: number;
  /** Shows a check mark in front. */
  check?: boolean;
  /** Entries shown in a flyout when hovering the row. */
  submenu?: MenuEntry[];
  /** Color swatches shown in a flyout when hovering the row. */
  swatches?: { color: string | null; label: string; on: boolean; onClick: () => void }[];
}

interface UiState {
  /** above: the menu ends at y instead of starting there (menus opened from a bar at the bottom). */
  menu: { x: number; y: number; entries: MenuEntry[]; above?: boolean } | null;
  prompt: { title: string; value: string; confirm: string; onSubmit: (v: string) => void; suggest?: () => string[] } | null;
  openMenu(x: number, y: number, entries: MenuEntry[]): void;
  closeMenu(): void;
  /** `suggest`: names offered while typing (comma-separated entries, each matched on its own). */
  askText(title: string, value: string, confirm: string, onSubmit: (v: string) => void, suggest?: () => string[]): void;
  closePrompt(): void;
  /** Items the tag panel (T) is for; it follows the selection while open. Null: closed. */
  tagDialog: string[] | null;
  openTagDialog(ids: string[] | null): void;
  /** The smart bin being edited (id null: a new one). */
  binEditor: { id: string | null } | null;
  openBinEditor(v: { id: string | null } | null): void;
  /** The tag manager window. */
  tagManager: boolean;
  openTagManager(open: boolean): void;
  /** The keyboard shortcuts sheet (?). */
  shortcuts: boolean;
  openShortcuts(open: boolean): void;
}

let menuAbove = false;
/** Menus opened while `fn` runs end at the given point instead of starting there. */
export function openingAbove(fn: () => void) {
  menuAbove = true;
  try {
    fn();
  } finally {
    menuAbove = false;
  }
}

export const useUi = create<UiState>((set) => ({
  menu: null,
  prompt: null,
  openMenu: (x, y, entries) => set({ menu: { x, y, entries, above: menuAbove } }),
  closeMenu: () => set({ menu: null }),
  askText: (title, value, confirm, onSubmit, suggest) => set({ prompt: { title, value, confirm, onSubmit, suggest } }),
  closePrompt: () => set({ prompt: null }),
  tagDialog: null,
  openTagDialog: (tagDialog) => {
    set({ tagDialog });
    if (tagDialog) setTimeout(() => document.getElementById("tag-panel-input")?.focus());
  },
  binEditor: null,
  openBinEditor: (binEditor) => set({ binEditor }),
  tagManager: false,
  openTagManager: (tagManager) => set({ tagManager }),
  shortcuts: false,
  openShortcuts: (shortcuts) => set({ shortcuts }),
}));

// ----- item actions ----------------------------------------------------------

const DECODABLE = ["jpg", "jpeg", "png", "webp", "bmp", "tif", "tiff", "ico", "gif"];

export function itemsByIds(ids: string[]): Item[] {
  const map = new Map(useStore.getState().items.map((i) => [i.id, i]));
  return ids.map((id) => map.get(id)).filter((x): x is Item => !!x);
}

/** Target of an action: the selection, or the item under the cursor if it is not selected. */
export function targetIds(clicked?: string): string[] {
  const { selection } = useStore.getState();
  if (clicked && !selection.includes(clicked)) return [clicked];
  return selection;
}

export async function copyImage(item: Item) {
  const { lib, toast } = useStore.getState();
  if (!lib) return;
  try {
    // A text item copies its text; a YouTube video or a link, its address.
    if (item.kind === "text" || item.kind === "youtube" || item.kind === "link") {
      await navigator.clipboard.writeText((item.kind === "text" ? item.text : item.sourceUrl) ?? "");
      toast(item.kind === "text" ? t("Text copied") : t("Link copied"), "ok");
      return;
    }
    if (item.kind === "video" || item.kind === "pdf") {
      await api.copyFiles([item.id]);
      toast(item.kind === "pdf" ? t("PDF file copied") : t("Video file copied"), "ok");
      return;
    }
    if (DECODABLE.includes(item.ext)) await api.copyImage(item.id);
    else await copyViaCanvas(lib, item);
    toast(item.kind === "gif" ? t("Image copied (still frame). Use Copy File or drag to keep the animation.") : t("Image copied"), "ok");
  } catch (e) {
    toast(t("Could not copy: {e}", { e: errorText(e) }), "error");
  }
}

export async function copyFiles(ids: string[]) {
  const { toast } = useStore.getState();
  try {
    await api.copyFiles(ids);
    toast(tn(ids.length, "File copied", "{n} files copied"), "ok");
  } catch (e) {
    toast(t("Could not copy: {e}", { e: errorText(e) }), "error");
  }
}

/** Ctrl/Cmd+C: one still image goes as an image, anything else as files. */
export async function copySmart(ids: string[]) {
  const items = itemsByIds(ids);
  if (!items.length) return;
  if (items.length === 1 && ["image", "text", "youtube", "link"].includes(items[0].kind)) return copyImage(items[0]);
  return copyFiles(ids);
}

/** Order of the items on screen, kept by App, so removals can move on to a neighbor. */
let visibleOrder: string[] = [];
export function setVisibleOrder(ids: string[]) {
  visibleOrder = ids;
}
export function getVisibleOrder() {
  return visibleOrder;
}

/**
 * Call before removing `ids` from the current view. Returns a function to call after:
 * in the single view it shows the next item (or the previous one at the end, or goes back
 * to the mosaic when nothing is left); in the mosaic it clears the selection.
 */
function moveOnAfterRemoval(ids: string[]) {
  const st = useStore.getState();
  if (st.view !== "single") return () => useStore.getState().select([]);
  const gone = new Set(ids);
  const at = visibleOrder.indexOf(st.focusId ?? "");
  let next: string | null = null;
  if (at >= 0) {
    for (let i = at + 1; i < visibleOrder.length && !next; i++) if (!gone.has(visibleOrder[i])) next = visibleOrder[i];
    for (let i = at - 1; i >= 0 && !next; i--) if (!gone.has(visibleOrder[i])) next = visibleOrder[i];
  }
  return () => {
    const s = useStore.getState();
    if (next) s.select([next], next, next);
    else {
      s.select([]);
      s.setView("mosaic");
    }
  };
}

export async function trash(ids: string[]) {
  if (!ids.length) return;
  const moveOn = moveOnAfterRemoval(ids);
  await useStore.getState().change(ids, "deletedAt", Date.now());
  useStore.getState().toast(tn(ids.length, "Moved the item to Trash", "Moved {n} items to Trash"), "info");
  moveOn();
}

/**
 * Delete key. What it removes depends on where you are:
 * in a folder → take the items out of that folder; in a tag → remove that tag;
 * anywhere else (or with Ctrl/Cmd) → move to Trash.
 */
export async function removeSmart(ids: string[], forceTrash = false) {
  if (!ids.length) return;
  const st = useStore.getState();
  const src = st.source;
  const n = ids.length;
  const moveOn = moveOnAfterRemoval(ids);
  if (!forceTrash && src.kind === "folder") {
    const name = st.folders.find((f) => f.id === src.id)?.name ?? t("folder");
    await st.change(ids, `folder:${src.id}`, false);
    st.toast(tn(n, "Removed the item from “{name}”. Ctrl+Delete moves to Trash.", "Removed {n} items from “{name}”. Ctrl+Delete moves to Trash.", { name }), "info");
    moveOn();
    return;
  }
  if (!forceTrash && src.kind === "tag") {
    await st.change(ids, `tag:${src.tag}`, false);
    st.toast(tn(n, "Removed the tag “{tag}” from the item", "Removed the tag “{tag}” from {n} items", { tag: tagName(src.tag) }), "info");
    moveOn();
    return;
  }
  if (src.kind === "trash") return deleteForever(ids);
  return trash(ids);
}

export async function restore(ids: string[]) {
  if (!ids.length) return;
  await useStore.getState().change(ids, "deletedAt", null);
  useStore.getState().toast(tn(ids.length, "Restored the item", "Restored {n} items"), "ok");
}

export async function deleteForever(ids: string[]) {
  const ok = await ask(
    tn(ids.length, "Permanently delete 1 item? The original file will be removed from the catalog. This cannot be undone in Collector.", "Permanently delete {n} items? The original files will be removed from the catalog. This cannot be undone in Collector."),
    { title: t("Delete permanently"), kind: "warning", okLabel: t("Delete"), cancelLabel: t("Cancel") },
  );
  if (!ok) return;
  const moveOn = moveOnAfterRemoval(ids);
  try {
    await api.purgeItems(ids);
    await useStore.getState().reload();
    moveOn();
  } catch (e) {
    useStore.getState().toast(errorText(e), "error");
  }
}

export async function emptyTrash() {
  const n = useStore.getState().items.filter((i) => i.deletedAt !== null).length;
  if (!n) return;
  const ok = await ask(
    tn(n, "Permanently delete the item in Trash? The original file will be removed from the catalog. This cannot be undone in Collector.", "Permanently delete the {n} items in Trash? The original files will be removed from the catalog. This cannot be undone in Collector."),
    { title: t("Empty Trash"), kind: "warning", okLabel: t("Empty Trash"), cancelLabel: t("Cancel") },
  );
  if (!ok) return;
  try {
    await api.emptyTrash();
    await useStore.getState().reload();
  } catch (e) {
    useStore.getState().toast(errorText(e), "error");
  }
}

export async function reveal(id: string) {
  try {
    await api.revealItem(id);
  } catch (e) {
    useStore.getState().toast(errorText(e), "error");
  }
}

export async function copyLink(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    useStore.getState().toast(t("Link copied"), "ok");
  } catch (e) {
    useStore.getState().toast(t("Could not copy: {e}", { e: errorText(e) }), "error");
  }
}

/** Open an item's file in the system's app for it (a PDF in the PDF reader). */
export async function openInApp(id: string) {
  try {
    await api.openItem(id);
  } catch (e) {
    useStore.getState().toast(errorText(e), "error");
  }
}

/** New → Add Link…: any web address (a page, a picture, a video, a PDF, YouTube). */
export function addLinkDialog() {
  useUi.getState().askText(t("Add link"), "", t("Add"), (url) => addLink(url));
}

export async function addLink(raw: string, folderId?: string | null) {
  const st = useStore.getState();
  let url = raw.trim();
  if (!url) return;
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  try {
    new URL(url);
  } catch {
    st.toast(t("That is not a web address"), "warn");
    return;
  }
  st.toast(t("Reading the link…"), "info");
  useStore.setState({ progress: { done: 0, total: 0, label: t("Reading the link…") } });
  try {
    const r = await api.addLink(url, folderId !== undefined ? folderId : st.currentFolder());
    await st.handleReport(r);
    // Saved, but the page could not be read: say so (the right panel can try again).
    const it = useStore.getState().items.find((i) => i.id === r.imported[0]);
    if (it?.kind === "link" && it.media?.linkError) st.toast(t("The link was saved, but its page could not be read. You can try again from the right panel."), "warn");
  } catch (e) {
    st.toast(errorText(e), "error");
  } finally {
    useStore.setState({ progress: null });
  }
}

export async function openSource(url: string) {
  try {
    await api.openUrl(url);
  } catch (e) {
    useStore.getState().toast(errorText(e), "error");
  }
}

let dragging = false;
let dragIds: string[] = [];
export function isDraggingOut() {
  return dragging;
}
/** Items being dragged out of the app (so a drop back on a folder files them). */
export function draggedIds() {
  return dragIds;
}

const DRAG_ICON = 96;

/** A thumbnail at most 96 pt on its longest side; with several items, a stack (and on Windows a count badge). */
async function smallDragIcon(item: Item, count: number): Promise<string | null> {
  const mac = navigator.userAgent.includes("Mac");
  // On macOS the picture is drawn at screen density and marked so (see save_drag_icon); Windows
  // shows it one pixel per pixel. macOS draws its own count badge for several files.
  const dpr = mac ? Math.max(1, Math.round(window.devicePixelRatio || 1)) : 1;
  const canvas = await dragIconCanvas(item, count, dpr, count > 1 && !mac);
  if (!canvas) return null;
  const b64 = canvas.toDataURL("image/png").split(",")[1];
  return api.saveDragIcon(b64, dpr);
}

async function dragIconCanvas(item: Item, count: number, dpr: number, showBadge: boolean): Promise<HTMLCanvasElement | null> {
  const { lib } = useStore.getState();
  // A text has no picture: a little card with its first words stands in for one.
  let img: HTMLImageElement | null = null;
  if (item.kind !== "text") {
    const url = lib && thumbUrl(lib, item, item.media?.phash ?? 0);
    if (!url) return null;
    img = new Image();
    img.crossOrigin = "anonymous";
    img.src = url;
    await img.decode();
  }
  const k = img ? DRAG_ICON / Math.max(img.naturalWidth, img.naturalHeight, 1) : 1;
  const w = img ? Math.max(1, Math.round(img.naturalWidth * k)) : 72;
  const h = img ? Math.max(1, Math.round(img.naturalHeight * k)) : DRAG_ICON;
  const stack = count > 1 ? 6 : 0;
  const badge = showBadge ? 13 : 0;
  const cw = w + stack + badge,
    ch = h + stack + badge;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(cw * dpr);
  canvas.height = Math.round(ch * dpr);
  const g = canvas.getContext("2d")!;
  g.scale(dpr, dpr);
  const card = (x: number, y: number) => {
    g.beginPath();
    g.roundRect(x, y, w, h, 6);
  };
  if (stack) {
    // Cards behind the picture hint that several items are coming along.
    for (const d of [stack, stack / 2]) {
      card(d, badge + stack - d);
      g.fillStyle = "rgba(60,60,66,0.9)";
      g.fill();
      g.strokeStyle = "rgba(255,255,255,0.35)";
      g.stroke();
    }
  }
  const x0 = 0,
    y0 = badge + stack;
  g.save();
  card(x0, y0);
  g.clip();
  if (img) g.drawImage(img, x0, y0, w, h);
  else {
    g.fillStyle = "#2a2a2e";
    g.fillRect(x0, y0, w, h);
    g.fillStyle = "#d4d4d8";
    g.font = "8px system-ui, sans-serif";
    const words = (item.text ?? "").replace(/\s+/g, " ").trim().split(" ");
    let line = "",
      y = y0 + 13;
    for (const word of words) {
      if (y > y0 + h - 6) break;
      const next = line ? `${line} ${word}` : word;
      if (g.measureText(next).width > w - 12 && line) {
        g.fillText(line, x0 + 6, y);
        line = word;
        y += 10;
      } else line = next;
    }
    if (line && y <= y0 + h - 6) g.fillText(line, x0 + 6, y);
  }
  g.restore();
  card(x0, y0);
  g.strokeStyle = "rgba(255,255,255,0.5)";
  g.stroke();
  if (showBadge) {
    const label = count > 999 ? "999+" : String(count);
    g.font = "600 12px -apple-system, system-ui, sans-serif";
    const bw = Math.max(24, g.measureText(label).width + 14);
    const bx = cw - bw,
      by = 0;
    g.beginPath();
    g.roundRect(bx, by, bw, 24, 12);
    g.fillStyle = "#e5484d";
    g.fill();
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(label, bx + bw / 2, by + 12.5);
  }
  return canvas;
}

/** The picture that follows the pointer while items are dragged inside the window. */
export async function inAppDragIcon(ids: string[]): Promise<HTMLCanvasElement | null> {
  const items = itemsByIds(ids);
  if (!items.length) return null;
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const canvas = await dragIconCanvas(items[0], items.length, dpr, items.length > 1).catch(() => null);
  if (canvas) {
    canvas.style.width = `${canvas.width / dpr}px`;
    canvas.style.height = `${canvas.height / dpr}px`;
  }
  return canvas;
}

/** Drag originals out of the app (to Canva, a folder, another app...). */
export async function dragOut(ids: string[]) {
  const { lib } = useStore.getState();
  if (!lib || dragging) return;
  const items = itemsByIds(ids);
  if (!items.length) return;
  const first = items[0];
  dragging = true;
  clearTimeout(endTimer);
  dragIds = items.map((i) => i.id);
  try {
    // macOS shows the drag picture at its real size: a full thumbnail would cover the window.
    const icon = (await smallDragIcon(first, items.length).catch(() => null)) ?? (first.media?.thumb ? thumbPath(lib, first) : originalPath(lib, first));
    // startDrag returns as soon as the drag begins, not when it ends: the items stay marked as
    // ours until the drag is really over, or a drop back in the window would import them again.
    // The files go out under their own names ("Sunset.jpg"), not as stored ("original.jpg").
    const paths = await api.dragPaths(items.map((i) => i.id)).catch(() => items.map((i) => originalPath(lib, i)));
    await startDrag({ item: paths, icon }, () => endDragSoon());
    // Fallback in case the end is never reported: the pointer moving with no button held
    // only happens once the drag session is over.
    const onMove = (e: PointerEvent) => {
      if (e.buttons) return;
      window.removeEventListener("pointermove", onMove, true);
      endDragSoon();
    };
    window.addEventListener("pointermove", onMove, true);
  } catch (e) {
    console.warn("drag failed", e);
    dragging = false;
  }
}

let endTimer: ReturnType<typeof setTimeout> | undefined;
/** The drop event in the window can arrive just after the end is reported: wait a moment. */
function endDragSoon() {
  clearTimeout(endTimer);
  endTimer = setTimeout(() => (dragging = false), 400);
}

export async function importDialog() {
  const picked = await open({
    multiple: true,
    title: t("Import"),
    filters: [
      {
        name: t("Images, videos and PDFs"),
        extensions: ["jpg", "jpeg", "jfif", "png", "gif", "webp", "bmp", "tif", "tiff", "avif", "heic", "heif", "ico", "svg", "mp4", "m4v", "mov", "webm", "mkv", "avi", "pdf"],
      },
    ],
  });
  if (!picked) return;
  const paths = Array.isArray(picked) ? picked : [picked];
  await useStore.getState().importPaths(paths);
}

export async function importFolderDialog() {
  const picked = await open({ directory: true, title: t("Import folder") });
  if (!picked || Array.isArray(picked)) return;
  await useStore.getState().importPaths([picked]);
}

export function newFolder(parent: string | null) {
  useUi.getState().askText(parent ? t("New subfolder") : t("New folder"), "", t("Create"), async (name) => {
    const f = await useStore.getState().createFolder(name, parent);
    if (f) useStore.getState().setSource({ kind: "folder", id: f.id });
  });
}

export function renameFolder(id: string, current: string) {
  useUi.getState().askText(t("Rename folder"), current, t("Rename"), (name) =>
    useStore.getState().changeFolder(id, "name", name),
  );
}

export async function deleteFolder(id: string, name: string) {
  const ok = await ask(t("Delete the folder “{name}” and its subfolders? The items inside stay in the catalog.", { name }), {
    title: t("Delete folder"),
    kind: "warning",
    okLabel: t("Delete"),
    cancelLabel: t("Cancel"),
  });
  if (!ok) return;
  const { folders, source } = useStore.getState();
  const all = [id];
  for (let i = 0; i < all.length; i++) for (const f of folders) if (f.parent === all[i]) all.push(f.id);
  await undoGroup("delete folder", async () => {
    for (const fid of all) await useStore.getState().changeFolder(fid, "deleted", true);
  });
  if (source.kind === "folder" && all.includes(source.id)) useStore.getState().setSource({ kind: "all" });
}

// ----- export ------------------------------------------------------------------

/** Save the originals of the given items into one ZIP file. */
export async function exportZip(ids: string[]) {
  const st = useStore.getState();
  const items = itemsByIds(ids);
  if (!items.length) {
    st.toast(t("Select the items to export first"), "info");
    return;
  }
  const base =
    st.source.kind === "folder"
      ? (st.folders.find((f) => f.id === (st.source as { id: string }).id)?.name ?? "Collector")
      : items.length === 1
        ? items[0].name
        : t("Collector export");
  const dest = await save({
    title: tn(items.length, "Export 1 item", "Export {n} items"),
    defaultPath: `${base.replace(/[<>:"/\\|?*]/g, "_")}.zip`,
    filters: [{ name: t("ZIP archive"), extensions: ["zip"] }],
  });
  if (!dest) return;
  useStore.setState({ progress: { done: 0, total: items.length } });
  try {
    const n = await api.exportZip(
      items.map((i) => i.id),
      dest,
    );
    st.toast(tn(n, "Exported 1 item to ZIP", "Exported {n} items to ZIP"), "ok");
  } catch (e) {
    st.toast(t("Export failed: {e}", { e: errorText(e) }), "error");
  } finally {
    useStore.setState({ progress: null });
  }
}

// ----- search by image, replace with a larger version -----------------------

export const SEARCH_ENGINES: { key: SearchEngine; label: string }[] = [
  { key: "google", label: "Google Lens" },
  { key: "bing", label: "Bing" },
  { key: "yandex", label: "Yandex" },
  { key: "tineye", label: "TinEye" },
];

/** Opens the reverse image search results for the item in the browser. */
export async function searchByImage(item: Item, engine: SearchEngine) {
  const { toast } = useStore.getState();
  const name = SEARCH_ENGINES.find((e) => e.key === engine)?.label ?? engine;
  toast(t("Sending the picture to {site}…", { site: name }), "info");
  try {
    const r = await api.searchImage(item.id, engine);
    if (r.pasted) toast(t("{site} didn't take the picture directly. It's copied: paste it there with {mod}V.", { site: name, mod: isMac ? "⌘" : "Ctrl+" }), "info");
  } catch (e) {
    toast(t("Could not search: {e}", { e: t(errorText(e)) }), "error");
  }
}

const isMac = navigator.userAgent.includes("Mac");

/**
 * Puts a larger version of an item in its place, from a file or from the clipboard. The new file
 * comes in as an item of its own and takes over everything about the old one (name, tags, folders,
 * stars, favorite, label, notes, source, dates, folder covers); the old one goes to the Trash,
 * so nothing is lost. One undo step puts everything back.
 */
export async function replaceWithLarger(old: Item, from: "file" | "clipboard") {
  try {
    await replaceWithLargerSteps(old, from);
  } finally {
    // The import shows its progress; take it away once done (or given up).
    useStore.setState({ progress: null });
  }
}

async function replaceWithLargerSteps(old: Item, from: "file" | "clipboard") {
  const st = useStore.getState();
  let report: ImportReport;
  try {
    if (from === "file") {
      const picked = await open({
        multiple: false,
        title: t("Choose the larger version"),
        filters: [{ name: t("Images and videos"), extensions: ["jpg", "jpeg", "jfif", "png", "gif", "webp", "bmp", "tif", "tiff", "avif", "heic", "heif", "ico", "svg", "mp4", "m4v", "mov", "webm", "mkv", "avi"] }],
      });
      if (!picked || Array.isArray(picked)) return;
      report = await api.importPaths([picked], null);
    } else {
      report = await api.pasteClipboard(null);
    }
  } catch (e) {
    st.toast(errorText(e), "error");
    return;
  }
  if (report.failed.length) {
    st.toast(report.failed[0].error, "error");
    return;
  }
  const newId = report.imported[0];
  if (!newId) {
    st.toast(t("Nothing to use. Copy an image or choose a file first."), "warn");
    return;
  }
  await st.reload();
  const fresh = useStore.getState().items.find((i) => i.id === newId);
  if (!fresh || fresh.kind === "text" || fresh.kind === "youtube") {
    // The clipboard had text or a link, not a picture: that item is not wanted.
    await api.purgeItems([newId]).catch(() => {});
    await useStore.getState().reload();
    st.toast(t("The clipboard has no image. Copy the larger image first."), "warn");
    return;
  }
  // Let the new preview (and its size) be made before comparing.
  await new Promise((r) => setTimeout(r, 300));
  const neu = useStore.getState().items.find((i) => i.id === newId) ?? fresh;

  const [ow, oh] = dims(old);
  const [nw, nh] = dims(neu);
  if (ow && nw && nw * nh <= ow * oh) {
    const ok = await ask(
      t("The new picture ({new}) is not larger than the current one ({old}). Use it anyway?", { new: `${nw} × ${nh}`, old: `${ow} × ${oh}` }),
      { title: t("Replace with larger version"), kind: "warning", okLabel: t("Replace"), cancelLabel: t("Cancel") },
    );
    if (!ok) {
      await api.purgeItems([newId]).catch(() => {});
      await useStore.getState().reload();
      return;
    }
  }

  const keep: Change[] = [];
  const undo: Change[] = [];
  const item = (f: string, v: unknown, prev: unknown) => {
    keep.push({ x: "item", e: newId, f, v });
    undo.push({ x: "item", e: newId, f, v: prev });
  };
  item("name", old.name, neu.name);
  item("rating", old.rating, neu.rating);
  item("flag", old.flag, neu.flag);
  item("label", old.label, neu.label);
  item("note", old.note, neu.note);
  item("sourceUrl", old.sourceUrl ?? neu.sourceUrl, neu.sourceUrl);
  item("importedAt", old.importedAt, neu.importedAt);
  if (old.createdAt) {
    item("createdAt", old.createdAt, neu.createdAt);
    item("createdFrom", old.createdFrom, neu.createdFrom);
  }
  for (const tag of old.tags) item(`tag:${tag}`, true, false);
  for (const f of old.folders) item(`folder:${f}`, true, neu.folders.includes(f));
  for (const f of useStore.getState().folders.filter((f) => f.cover === old.id)) {
    keep.push({ x: "folder", e: f.id, f: "cover", v: newId });
    undo.push({ x: "folder", e: f.id, f: "cover", v: old.id });
  }
  for (const b of useStore.getState().bins.filter((b) => b.cover === old.id)) {
    keep.push({ x: "bin", e: b.id, f: "cover", v: newId });
    undo.push({ x: "bin", e: b.id, f: "cover", v: old.id });
  }
  for (const tg of useStore.getState().tags.filter((x) => x.cover === old.id)) {
    keep.push({ x: "tag", e: tg.id, f: "cover", v: newId });
    undo.push({ x: "tag", e: tg.id, f: "cover", v: old.id });
  }
  // The new item in the Trash on undo, the old one back.
  keep.push({ x: "item", e: old.id, f: "deletedAt", v: Date.now() });
  undo.push({ x: "item", e: old.id, f: "deletedAt", v: null });
  undo.push({ x: "item", e: newId, f: "deletedAt", v: Date.now() });
  try {
    await api.applyChanges(keep);
    record("replace with larger version", undo, [...keep, { x: "item", e: newId, f: "deletedAt", v: null }]);
    await useStore.getState().reload();
    useStore.getState().select([newId], newId, newId);
    st.toast(
      nw && ow ? t("Replaced: {old} → {new}. The old file is in the Trash.", { old: `${ow} × ${oh}`, new: `${nw} × ${nh}` }) : t("Replaced. The old file is in the Trash."),
      "ok",
    );
  } catch (e) {
    st.toast(errorText(e), "error");
  }
}

/** A new, empty text item, opened in the single view to write in. */
export async function newText() {
  const st = useStore.getState();
  try {
    const r = await api.addText("", st.currentFolder());
    st.handleReport(r);
    const id = r.imported[0];
    if (!id) return;
    await st.reload();
    st.select([id], id, id);
    st.setView("single");
  } catch (e) {
    st.toast(errorText(e), "error");
  } finally {
    useStore.setState({ progress: null });
  }
}

/** A text item's automatic name: its first line, shortened (as the app names it when saved). */
export function textName(text: string): string {
  const first = text.split(/\r?\n/).map((l) => l.trim()).find((l) => l) ?? "Text";
  const chars = Array.from(first);
  return chars.length > 60 ? chars.slice(0, 60).join("").trimEnd() + "…" : first;
}

// ----- copying tags from item to item ------------------------------------------

/** The tags last copied with Copy Tags (kept until the app closes). */
let copiedTags: string[] | null = null;
export const hasCopiedTags = () => copiedTags !== null;

/** Copy Tags: the tags of these items (all of them, when several are selected). */
export function copyTags(ids: string[]) {
  const items = itemsByIds(ids);
  if (!items.length) return;
  copiedTags = [...new Set(items.flatMap((it) => it.tags))];
  const n = copiedTags.length;
  useStore.getState().toast(n ? tn(n, "1 tag copied", "{n} tags copied") : t("Copied: no tags (Paste Tags (Replace) clears them)"), "info");
}

/** Paste Tags: the copied tags go on these items too; with `replace`, the items keep only those. */
export async function pasteTags(ids: string[], replace = false) {
  const s = useStore.getState();
  const tags = copiedTags;
  if (!tags) return s.toast(t("Copy the tags of an item first (Copy Tags)"), "info");
  const items = itemsByIds(ids).filter((it) => it.deletedAt === null);
  if (!items.length) return;
  await undoGroup(replace ? "replace tags" : "paste tags", async () => {
    if (replace) {
      const extra = new Set(items.flatMap((it) => it.tags.filter((tg) => !tags.includes(tg))));
      for (const tg of extra) await s.change(items.filter((it) => it.tags.includes(tg)).map((it) => it.id), `tag:${tg}`, false);
    }
    for (const tg of tags) {
      const need = items.filter((it) => !it.tags.includes(tg)).map((it) => it.id);
      if (need.length) await s.change(need, `tag:${tg}`, true);
    }
  });
  s.toast(tn(items.length, "Tags pasted on 1 item", "Tags pasted on {n} items"), "ok");
}

// ----- pinning items to the top of a place -------------------------------------

/** Pin these items to the top of the open place, or unpin them if they all are pinned already. */
export function togglePin(ids: string[], place: string) {
  const s = useStore.getState();
  const items = itemsByIds(ids);
  if (!items.length) return;
  const pinned = items.every((it) => it.pins?.[place] !== undefined);
  if (pinned) return s.change(ids, `pin:${place}`, null);
  // Pinned in the order they are selected; each new pin goes after those already there.
  const base = Date.now();
  return undoGroup(tn(ids.length, "pin 1 item", "pin {n} items"), async () => {
    for (const [i, it] of items.filter((x) => x.pins?.[place] === undefined).entries()) await s.change([it.id], `pin:${place}`, base + i);
  });
}
