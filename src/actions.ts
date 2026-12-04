import { create } from "zustand";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import { startDrag } from "@crabnebula/tauri-plugin-drag";
import { api, errorText, originalPath, thumbPath, type Item } from "./api";
import { copyViaCanvas } from "./clientMedia";
import { useStore } from "./store";

// ----- context menu & prompt ------------------------------------------------

export interface MenuEntry {
  label?: string;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  divider?: boolean;
  onClick?: () => void;
  /** Color swatches shown in a flyout when hovering the row. */
  swatches?: { color: string | null; label: string; on: boolean; onClick: () => void }[];
}

interface UiState {
  menu: { x: number; y: number; entries: MenuEntry[] } | null;
  prompt: { title: string; value: string; confirm: string; onSubmit: (v: string) => void } | null;
  openMenu(x: number, y: number, entries: MenuEntry[]): void;
  closeMenu(): void;
  askText(title: string, value: string, confirm: string, onSubmit: (v: string) => void): void;
  closePrompt(): void;
}

export const useUi = create<UiState>((set) => ({
  menu: null,
  prompt: null,
  openMenu: (x, y, entries) => set({ menu: { x, y, entries } }),
  closeMenu: () => set({ menu: null }),
  askText: (title, value, confirm, onSubmit) => set({ prompt: { title, value, confirm, onSubmit } }),
  closePrompt: () => set({ prompt: null }),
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
    `Permanently delete ${ids.length} item${ids.length > 1 ? "s" : ""}? The original files will be removed from the library. This cannot be undone in Collector.`,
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
    `Permanently delete the ${n} item${n > 1 ? "s" : ""} in Trash? The original files will be removed from the library. This cannot be undone in Collector.`,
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

/** Drag originals out of the app (to Canva, a folder, another app...). */
export async function dragOut(ids: string[]) {
  const { lib } = useStore.getState();
  if (!lib || dragging) return;
  const items = itemsByIds(ids);
  if (!items.length) return;
  const first = items[0];
  const icon = first.media?.thumb ? thumbPath(lib, first) : originalPath(lib, first);
  dragging = true;
  dragIds = items.map((i) => i.id);
  try {
    await startDrag({ item: items.map((i) => originalPath(lib, i)), icon });
  } catch (e) {
    console.warn("drag failed", e);
  } finally {
    setTimeout(() => (dragging = false), 300);
  }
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
  const ok = await ask(`Delete the folder "${name}" and its subfolders? The items inside stay in the library.`, {
    title: "Delete folder",
    kind: "warning",
    okLabel: "Delete",
    cancelLabel: "Cancel",
  });
  if (!ok) return;
  const { folders, source } = useStore.getState();
  const all = [id];
  for (let i = 0; i < all.length; i++) for (const f of folders) if (f.parent === all[i]) all.push(f.id);
  for (const fid of all) await useStore.getState().changeFolder(fid, "deleted", true);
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
    await useStore.getState().change(ids, `tag:${next}`, true);
    await useStore.getState().change(ids, `tag:${tag}`, false);
    if (useStore.getState().tagList.includes(tag)) {
      await useStore.getState().setTagLive(next, true);
      await useStore.getState().setTagLive(tag, false);
    }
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
    await useStore.getState().change(ids, `tag:${tag}`, false);
  }
  if (useStore.getState().tagList.includes(tag)) await useStore.getState().setTagLive(tag, false);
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
