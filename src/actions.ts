import { create } from "zustand";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import { startDrag } from "@crabnebula/tauri-plugin-drag";
import { api, errorText, originalPath, thumbPath, thumbUrl, type Item } from "./api";
import { copyViaCanvas } from "./clientMedia";
import { useStore } from "./store";
import { undoGroup } from "./history";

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
  menu: { x: number; y: number; entries: MenuEntry[] } | null;
  prompt: { title: string; value: string; confirm: string; onSubmit: (v: string) => void; suggest?: () => string[] } | null;
  openMenu(x: number, y: number, entries: MenuEntry[]): void;
  closeMenu(): void;
  /** `suggest`: names offered while typing (comma-separated entries, each matched on its own). */
  askText(title: string, value: string, confirm: string, onSubmit: (v: string) => void, suggest?: () => string[]): void;
  closePrompt(): void;
  /** Items the Add Tag… dialog is for. */
  tagDialog: string[] | null;
  openTagDialog(ids: string[] | null): void;
  /** The smart bin being edited (id null: a new one). */
  binEditor: { id: string | null } | null;
  openBinEditor(v: { id: string | null } | null): void;
}

export const useUi = create<UiState>((set) => ({
  menu: null,
  prompt: null,
  openMenu: (x, y, entries) => set({ menu: { x, y, entries } }),
  closeMenu: () => set({ menu: null }),
  askText: (title, value, confirm, onSubmit, suggest) => set({ prompt: { title, value, confirm, onSubmit, suggest } }),
  closePrompt: () => set({ prompt: null }),
  tagDialog: null,
  openTagDialog: (tagDialog) => set({ tagDialog }),
  binEditor: null,
  openBinEditor: (binEditor) => set({ binEditor }),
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
    if (item.kind === "video") {
      await api.copyFiles([item.id]);
      toast("Video file copied", "ok");
      return;
    }
    if (DECODABLE.includes(item.ext)) await api.copyImage(item.id);
    else await copyViaCanvas(lib, item);
    toast(item.kind === "gif" ? "Image copied (still frame). Use Copy File or drag to keep the animation." : "Image copied", "ok");
  } catch (e) {
    toast(`Could not copy: ${errorText(e)}`, "error");
  }
}

export async function copyFiles(ids: string[]) {
  const { toast } = useStore.getState();
  try {
    await api.copyFiles(ids);
    toast(ids.length > 1 ? `${ids.length} files copied` : "File copied", "ok");
  } catch (e) {
    toast(`Could not copy: ${errorText(e)}`, "error");
  }
}

/** Ctrl/Cmd+C: one still image goes as an image, anything else as files. */
export async function copySmart(ids: string[]) {
  const items = itemsByIds(ids);
  if (!items.length) return;
  if (items.length === 1 && items[0].kind === "image") return copyImage(items[0]);
  return copyFiles(ids);
}

/** Order of the items on screen, kept by App, so removals can move on to a neighbor. */
let visibleOrder: string[] = [];
export function setVisibleOrder(ids: string[]) {
  visibleOrder = ids;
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
  useStore.getState().toast(`Moved ${ids.length > 1 ? `${ids.length} items` : "item"} to Trash`, "info");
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
  const n = ids.length > 1 ? `${ids.length} items` : "item";
  const moveOn = moveOnAfterRemoval(ids);
  if (!forceTrash && src.kind === "folder") {
    const name = st.folders.find((f) => f.id === src.id)?.name ?? "folder";
    await st.change(ids, `folder:${src.id}`, false);
    st.toast(`Removed ${n} from "${name}". Ctrl+Delete moves to Trash.`, "info");
    moveOn();
    return;
  }
  if (!forceTrash && src.kind === "tag") {
    await st.change(ids, `tag:${src.tag}`, false);
    st.toast(`Removed the tag "${src.tag}" from ${n}`, "info");
    moveOn();
    return;
  }
  if (src.kind === "trash") return deleteForever(ids);
  return trash(ids);
}

export async function restore(ids: string[]) {
  if (!ids.length) return;
  await useStore.getState().change(ids, "deletedAt", null);
  useStore.getState().toast(`Restored ${ids.length > 1 ? `${ids.length} items` : "item"}`, "ok");
}

export async function deleteForever(ids: string[]) {
  const ok = await ask(
    `Permanently delete ${ids.length} item${ids.length > 1 ? "s" : ""}? The original files will be removed from the catalog. This cannot be undone in Collector.`,
    { title: "Delete permanently", kind: "warning", okLabel: "Delete", cancelLabel: "Cancel" },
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
    `Permanently delete the ${n} item${n > 1 ? "s" : ""} in Trash? The original files will be removed from the catalog. This cannot be undone in Collector.`,
    { title: "Empty Trash", kind: "warning", okLabel: "Empty Trash", cancelLabel: "Cancel" },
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
  const { lib } = useStore.getState();
  const url = lib && thumbUrl(lib, item, item.media?.phash ?? 0);
  if (!url) return null;
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
  await img.decode();
  const k = DRAG_ICON / Math.max(img.naturalWidth, img.naturalHeight, 1);
  const w = Math.max(1, Math.round(img.naturalWidth * k));
  const h = Math.max(1, Math.round(img.naturalHeight * k));
  const mac = navigator.userAgent.includes("Mac");
  // On macOS the picture is drawn at screen density and marked so (see save_drag_icon); Windows
  // shows it one pixel per pixel. macOS draws its own count badge for several files.
  const dpr = mac ? Math.max(1, Math.round(window.devicePixelRatio || 1)) : 1;
  const showBadge = count > 1 && !mac;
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
  g.drawImage(img, x0, y0, w, h);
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
  const b64 = canvas.toDataURL("image/png").split(",")[1];
  return api.saveDragIcon(b64, dpr);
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
    title: "Import",
    filters: [
      {
        name: "Images and videos",
        extensions: ["jpg", "jpeg", "jfif", "png", "gif", "webp", "bmp", "tif", "tiff", "avif", "heic", "heif", "ico", "svg", "mp4", "m4v", "mov", "webm", "mkv", "avi"],
      },
    ],
  });
  if (!picked) return;
  const paths = Array.isArray(picked) ? picked : [picked];
  await useStore.getState().importPaths(paths);
}

export async function importFolderDialog() {
  const picked = await open({ directory: true, title: "Import folder" });
  if (!picked || Array.isArray(picked)) return;
  await useStore.getState().importPaths([picked]);
}

export function newFolder(parent: string | null) {
  useUi.getState().askText(parent ? "New subfolder" : "New folder", "", "Create", async (name) => {
    const f = await useStore.getState().createFolder(name, parent);
    if (f) useStore.getState().setSource({ kind: "folder", id: f.id });
  });
}

export function renameFolder(id: string, current: string) {
  useUi.getState().askText("Rename folder", current, "Rename", (name) =>
    useStore.getState().changeFolder(id, "name", name),
  );
}

export async function deleteFolder(id: string, name: string) {
  const ok = await ask(`Delete the folder "${name}" and its subfolders? The items inside stay in the catalog.`, {
    title: "Delete folder",
    kind: "warning",
    okLabel: "Delete",
    cancelLabel: "Cancel",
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

export function newTag() {
  useUi.getState().askText("New tag", "", "Create", async (name) => {
    const t = name.trim();
    if (!t) return;
    await useStore.getState().setTagLive(t, true);
    useStore.getState().setSource({ kind: "tag", tag: t });
  });
}

export function renameTag(tag: string) {
  useUi.getState().askText("Rename tag", tag, "Rename", async (name) => {
    const next = name.trim();
    if (!next || next === tag) return;
    const ids = useStore.getState().items.filter((i) => i.tags.includes(tag)).map((i) => i.id);
    await undoGroup("rename tag", async () => {
      await useStore.getState().change(ids, `tag:${next}`, true);
      await useStore.getState().change(ids, `tag:${tag}`, false);
      if (useStore.getState().tagList.includes(tag)) {
        await useStore.getState().setTagLive(next, true);
        await useStore.getState().setTagLive(tag, false);
      }
    });
    const src = useStore.getState().source;
    if (src.kind === "tag" && src.tag === tag) useStore.getState().setSource({ kind: "tag", tag: next });
  });
}

export async function deleteTag(tag: string) {
  const ids = useStore.getState().items.filter((i) => i.tags.includes(tag)).map((i) => i.id);
  if (ids.length) {
    const ok = await ask(`Remove the tag "${tag}" from ${ids.length} item${ids.length === 1 ? "" : "s"}?`, {
      title: "Delete tag",
      kind: "warning",
      okLabel: "Remove",
      cancelLabel: "Cancel",
    });
    if (!ok) return;
  }
  await undoGroup("delete tag", async () => {
    if (ids.length) await useStore.getState().change(ids, `tag:${tag}`, false);
    if (useStore.getState().tagList.includes(tag)) await useStore.getState().setTagLive(tag, false);
  });
  const src = useStore.getState().source;
  if (src.kind === "tag" && src.tag === tag) useStore.getState().setSource({ kind: "all" });
}

// ----- export ------------------------------------------------------------------

/** Save the originals of the given items into one ZIP file. */
export async function exportZip(ids: string[]) {
  const st = useStore.getState();
  const items = itemsByIds(ids);
  if (!items.length) {
    st.toast("Select the items to export first", "info");
    return;
  }
  const base =
    st.source.kind === "folder"
      ? (st.folders.find((f) => f.id === (st.source as { id: string }).id)?.name ?? "Collector")
      : items.length === 1
        ? items[0].name
        : "Collector export";
  const dest = await save({
    title: `Export ${items.length} item${items.length > 1 ? "s" : ""}`,
    defaultPath: `${base.replace(/[<>:"/\\|?*]/g, "_")}.zip`,
    filters: [{ name: "ZIP archive", extensions: ["zip"] }],
  });
  if (!dest) return;
  useStore.setState({ progress: { done: 0, total: items.length } });
  try {
    const n = await api.exportZip(
      items.map((i) => i.id),
      dest,
    );
    st.toast(`Exported ${n} item${n > 1 ? "s" : ""} to ZIP`, "ok");
  } catch (e) {
    st.toast(`Export failed: ${errorText(e)}`, "error");
  } finally {
    useStore.setState({ progress: null });
  }
}
