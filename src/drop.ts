// Drag and drop into the window.
//
// The webview handles drops itself (HTML5 drag and drop), which is what makes
// images dragged from a browser work: the browser hands over the image's link,
// and the original is downloaded from it, like when pasting. Files dragged from
// Explorer/Finder arrive as file contents (no path), so they are streamed to
// the app in chunks and imported from a temporary copy.

import { api, errorText, isYoutubeLink, type ImportReport, type UploadMeta } from "./api";
import { draggedIds, dragOut, inAppDragIcon, isDraggingOut } from "./actions";
import { useDrop } from "./components/dropState";
import { useStore } from "./store";
import { t, tn } from "./i18n";
import { undoGroup } from "./history";
import { subtree } from "./source";
import { noteRecentTag, tagName } from "./tags";

const CHUNK = 8 * 1024 * 1024;

/** The sidebar drop target under the pointer: "folder:<id>", "tag:<id>" or "favorites". */
function targetAt(target: EventTarget | null): string | null {
  const el = target as HTMLElement | null;
  return el?.closest?.<HTMLElement>("[data-drop]")?.dataset.drop ?? null;
}

/**
 * The folder items are being dragged out of, when Shift can move them: the folder that is open,
 * dropped on another folder. With subfolders shown, the items leave whichever of those holds them.
 */
function moveSource(target: string | null): string | null {
  const src = useStore.getState().source;
  if (src.kind !== "folder" || !target?.startsWith("folder:") || target.slice(7) === src.id) return null;
  return src.id;
}

/** What letting go here would do, shown next to the pointer. */
function dropHint(target: string | null, shift: boolean): string | null {
  if (!target) return null;
  const st = useStore.getState();
  if (target === "favorites") return t("Add to Favorites");
  if (target === "search") return t("Filter by the tags they share");
  if (target.startsWith("tag:")) return t("Tag “{tag}”", { tag: tagName(target.slice(4)) });
  const name = st.folders.find((f) => f.id === target.slice(7))?.name ?? "";
  if (st.source.kind === "folder" && st.source.id === target.slice(7)) return t("Already in “{name}”", { name });
  if (!moveSource(target)) return t("Add to “{name}”", { name });
  return shift ? t("Move to “{name}”", { name }) : t("Add to “{name}” · Shift moves", { name });
}

/** Take items out of the open folder after moving them elsewhere (see moveSource). */
async function leaveFolder(ids: string[], from: string) {
  const st = useStore.getState();
  const tree = st.prefs.includeSubfolders ? subtree(from, st.folders) : new Set([from]);
  const byFolder = new Map<string, string[]>();
  for (const it of st.items) {
    if (!ids.includes(it.id)) continue;
    for (const f of it.folders) if (tree.has(f)) byFolder.set(f, [...(byFolder.get(f) ?? []), it.id]);
  }
  for (const [f, list] of byFolder) await st.change(list, `folder:${f}`, false);
}

/** The tags all these items have. */
function sharedTags(ids: string[]): string[] {
  const want = new Set(ids);
  let common: Set<string> | null = null;
  for (const it of useStore.getState().items) {
    if (!want.has(it.id)) continue;
    common = common ? new Set(it.tags.filter((x) => common!.has(x))) : new Set(it.tags);
    if (!common.size) break;
  }
  return [...(common ?? [])];
}

/** Dropped on the search box: filter by the tags all the dragged items have in common. */
function filterByShared(ids: string[]) {
  const st = useStore.getState();
  const tags = sharedTags(ids);
  if (!tags.length) return st.toast(ids.length === 1 ? t("This item has no tags") : t("These items have no tags in common"), "info");
  st.setFilters({ text: "", tags, tagsNot: [], tagMode: "all" });
  st.toast(tn(tags.length, "Showing the items with the tag “{tag}”", "Showing the items with these {n} tags", { tag: tagName(tags[0]) }), "ok");
}

/** File items in a sidebar target: a folder, a tag or Favorites. With move, they also leave the open folder. */
async function fileInto(ids: string[], target: string, move = false) {
  const st = useStore.getState();
  const n = ids.length;
  if (target === "search") return filterByShared(ids);
  if (target === "favorites") {
    await st.change(ids, "flag", 1);
    st.toast(tn(n, "Added the item to Favorites", "Added {n} items to Favorites"), "ok");
  } else if (target.startsWith("tag:")) {
    const tag = target.slice(4);
    await st.change(ids, `tag:${tag}`, true);
    noteRecentTag(tag);
    st.toast(tn(n, "Tagged the item “{tag}”", "Tagged {n} items “{tag}”", { tag: tagName(tag) }), "ok");
  } else if (target.startsWith("folder:")) {
    const id = target.slice(7);
    const folder = st.folders.find((f) => f.id === id);
    const from = move ? moveSource(target) : null;
    if (st.source.kind === "folder" && st.source.id === id) return;
    if (from) {
      await undoGroup("move to folder", async () => {
        await st.change(ids, `folder:${id}`, true);
        await leaveFolder(ids, from);
      });
      st.toast(tn(n, "Moved the item to “{name}”", "Moved {n} items to “{name}”", { name: folder?.name ?? "" }), "ok");
    } else {
      await st.change(ids, `folder:${id}`, true);
      st.toast(tn(n, "Added the item to “{name}”", "Added {n} items to “{name}”", { name: folder?.name ?? "" }), "ok");
    }
  }
}

function hasPayload(dt: DataTransfer | null) {
  if (!dt) return false;
  const t = Array.from(dt.types);
  return t.includes("Files") || t.includes("text/uri-list") || t.includes("text/html") || t.includes("text/plain");
}

/** Image links offered by a browser drag, best first. */
function linksFrom(dt: DataTransfer): { urls: string[]; page: string | null; media: boolean } {
  const urls: string[] = [];
  const html = dt.getData("text/html");
  if (html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    for (const img of Array.from(doc.querySelectorAll("img"))) {
      const srcset = img.getAttribute("srcset");
      if (srcset) {
        // Largest candidate of the srcset.
        const best = srcset
          .split(",")
          .map((p) => p.trim().split(/\s+/))
          .map(([u, w]) => ({ u, w: parseFloat(w ?? "0") || 0 }))
          .sort((a, b) => b.w - a.w)[0];
        if (best?.u) urls.push(best.u);
      }
      const src = img.getAttribute("src");
      if (src) urls.push(src);
    }
    for (const v of Array.from(doc.querySelectorAll("video[src], video source[src]"))) {
      const src = v.getAttribute("src");
      if (src) urls.push(src);
    }
  }
  // Pictures or videos in what was dragged (or just a link to something).
  const media = urls.length > 0;
  const list = dt
    .getData("text/uri-list")
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#"));
  const plain = dt.getData("text/plain").trim();
  // A link wrapping the image points to the page, not the image: try it last.
  const page = list[0] && !urls.includes(list[0]) ? list[0] : null;
  urls.push(...list);
  if (/^https?:\/\//.test(plain)) urls.push(plain);
  return { urls: Array.from(new Set(urls)).filter((u) => /^(https?:|data:)/.test(u)), page, media };
}

// ----- reading dropped files and folders ------------------------------------------

type Entry = FileSystemEntry;

function readEntries(dir: FileSystemDirectoryEntry): Promise<Entry[]> {
  const reader = dir.createReader();
  const all: Entry[] = [];
  return new Promise((resolve, reject) => {
    const next = () =>
      reader.readEntries((batch) => {
        if (!batch.length) return resolve(all);
        all.push(...batch);
        next();
      }, reject);
    next();
  });
}

async function filesFrom(dt: DataTransfer): Promise<File[]> {
  const entries = Array.from(dt.items)
    .filter((i) => i.kind === "file")
    .map((i) => i.webkitGetAsEntry?.())
    .filter((e): e is Entry => !!e);
  if (!entries.length) return Array.from(dt.files);
  const out: File[] = [];
  const walk = async (e: Entry): Promise<void> => {
    if (e.name.startsWith(".")) return;
    if (e.isFile) {
      out.push(await new Promise<File>((res, rej) => (e as FileSystemFileEntry).file(res, rej)));
    } else if (e.isDirectory) {
      for (const c of await readEntries(e as FileSystemDirectoryEntry)) await walk(c);
    }
  };
  for (const e of entries) await walk(e);
  return out;
}

/** Send files' bytes to the app and import them. */
export async function uploadFiles(
  files: { blob: Blob; name: string; modified?: number | null; createdFrom?: string; sourceUrl?: string | null; folders?: string[] }[],
  folderId: string | null,
): Promise<ImportReport> {
  const metas: UploadMeta[] = [];
  const total = files.length;
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const token = await api.uploadBegin();
    for (let off = 0; off < f.blob.size; off += CHUNK) {
      const buf = await f.blob.slice(off, off + CHUNK).arrayBuffer();
      await api.uploadChunk(token, new Uint8Array(buf));
    }
    metas.push({
      token,
      name: f.name,
      modified: f.modified ?? null,
      createdFrom: f.createdFrom ?? "file",
      sourceUrl: f.sourceUrl ?? null,
      folders: f.folders ?? [],
    });
    useStore.setState({ progress: { done: i + 1, total, label: "Reading" } });
  }
  return api.uploadFinish(metas, folderId);
}

async function importDrop(dt: DataTransfer, target: string | null) {
  const st = useStore.getState();
  const folderId = target?.startsWith("folder:") ? target.slice(7) : null;
  const folder = folderId ?? st.currentFolder();
  // Dropped on a tag or Favorites: the new items get that tag or become favorites.
  const handle = (r: ImportReport) => {
    st.handleReport(r);
    if (target && !folderId && r.imported.length) fileInto(r.imported, target);
  };
  const { urls, page, media } = linksFrom(dt);
  const plain = dt.getData("text/plain").trim();
  // A YouTube video (its link, or its thumbnail dragged from YouTube): saved as a video link.
  const yt = [page, ...dt.getData("text/uri-list").split(/\r?\n/), plain].find((u) => u && isYoutubeLink(u));
  const files = await filesFrom(dt);
  st.setFocusMode(false);
  useStore.setState({ progress: { done: 0, total: 0 } });
  try {
    if (yt) return handle(await api.addYoutube(yt, folder));
    // Text dragged from anywhere (no picture, no link): saved as a text item.
    if (!urls.length && !files.length && plain) return handle(await api.addText(plain, folder));
    // A link (from the address bar, a page, a message): the page saved as a link, or the file
    // it leads to (a picture, video or PDF).
    const link = page ?? urls.find((u) => /^https?:/.test(u));
    if (!media && !files.length && link) {
      useStore.setState({ progress: { done: 0, total: 0, label: t("Reading the link…") } });
      return handle(await api.addLink(link, folder));
    }
    // From a browser: download the original from its link (better than the
    // on-screen copy the browser hands over), falling back to that copy.
    if (urls.length) {
      try {
        const r = await api.importUrls(urls, page, folder);
        if (r.imported.length) return handle(r);
      } catch (e) {
        if (!files.length) throw e;
      }
    }
    if (files.length) {
      const r = await uploadFiles(
        files.map((f) => ({ blob: f, name: f.name, modified: f.lastModified || null, sourceUrl: urls[0] && /^https?:/.test(urls[0]) ? urls[0] : null })),
        folder,
      );
      return handle(r);
    }
    st.toast(t("Nothing to add from that drop"), "info");
  } catch (e) {
    st.toast(errorText(e), "error");
  } finally {
    useStore.setState({ progress: null });
  }
}

// ----- dragging items from the gallery ---------------------------------------------

/**
 * Dragging items from the gallery. Inside the window it is the app's own light drag: nothing is
 * copied, and letting go on a folder, a tag or Favorites files the items there. Only when the
 * pointer reaches the edge of the window does it become a real drag of files (dragOut), which
 * needs a copy of every original: with many big files that takes a while, so it happens only
 * when the items are really leaving the app.
 */
let inApp = false;
export function dragItems(ids: string[], x: number, y: number) {
  if (inApp || isDraggingOut() || !ids.length) return;
  inApp = true;
  const drop = useDrop.getState();
  const ghost = document.createElement("div");
  ghost.className = "drag-ghost";
  // What letting go would do: add, move (Shift), tag…
  const hint = document.createElement("div");
  hint.className = "drag-hint";
  ghost.appendChild(hint);
  let shift = false;
  let over: string | null = null;
  const showHint = () => {
    const text = dropHint(over, shift);
    hint.textContent = text ?? "";
    hint.style.display = text ? "" : "none";
    hint.classList.toggle("move", !!text && shift && !!moveSource(over));
  };
  showHint();
  const place = (px: number, py: number) => (ghost.style.transform = `translate(${px + 14}px, ${py + 10}px)`);
  place(x, y);
  document.body.appendChild(ghost);
  document.body.classList.add("dragging-items");
  inAppDragIcon(ids).then((c) => c && inApp && ghost.insertBefore(c, hint));

  const end = () => {
    inApp = false;
    ghost.remove();
    document.body.classList.remove("dragging-items");
    drop.set({ external: false, target: null });
    window.removeEventListener("pointermove", onMove, true);
    window.removeEventListener("pointerup", onUp, true);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("keyup", onKeyUp, true);
    window.removeEventListener("blur", onCancel);
  };
  // Letting go elsewhere than where the drag began would count as a click there (on the gallery,
  // that clears the selection): swallow that one click.
  const swallowClick = () => {
    const stop = (e: Event) => e.stopPropagation();
    window.addEventListener("click", stop, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", stop, true), 0);
  };
  const onMove = (e: PointerEvent) => {
    if (!(e.buttons & 1)) return onUp(e);
    place(e.clientX, e.clientY);
    const edge = 3;
    if (e.clientX <= edge || e.clientY <= edge || e.clientX >= window.innerWidth - edge || e.clientY >= window.innerHeight - edge) {
      // Leaving the window: from here on it is a drag of files, to Explorer, Finder or other apps.
      end();
      dragOut(ids);
      return;
    }
    const tg = targetAt(document.elementFromPoint(e.clientX, e.clientY));
    if (useDrop.getState().target !== tg) drop.set({ external: false, target: tg });
    if (tg !== over || e.shiftKey !== shift) {
      over = tg;
      shift = e.shiftKey;
      showHint();
    }
  };
  const onUp = (e: PointerEvent) => {
    const tg = targetAt(document.elementFromPoint(e.clientX, e.clientY));
    end();
    swallowClick();
    if (tg) fileInto(ids, tg, e.shiftKey);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Shift") {
      shift = true;
      showHint();
      return;
    }
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    end();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key !== "Shift") return;
    shift = false;
    showHint();
  };
  const onCancel = () => end();
  window.addEventListener("pointermove", onMove, true);
  window.addEventListener("pointerup", onUp, true);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("keyup", onKeyUp, true);
  window.addEventListener("blur", onCancel);
}

/** Install the window-wide drop handling. Returns a cleanup function. */
export function installDrop(): () => void {
  let depth = 0;
  const drop = useDrop.getState();

  const onEnter = (e: DragEvent) => {
    if (!hasPayload(e.dataTransfer) && !isDraggingOut()) return;
    e.preventDefault();
    depth++;
    drop.set({ external: !isDraggingOut(), target: targetAt(e.target) });
  };
  const onOver = (e: DragEvent) => {
    if (!hasPayload(e.dataTransfer) && !isDraggingOut()) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    const t = targetAt(e.target);
    if (useDrop.getState().target !== t) drop.set({ target: t });
  };
  const onLeave = () => {
    depth = Math.max(0, depth - 1);
    if (depth === 0) drop.set({ external: false, target: null });
  };
  /** Text dragged into a text field goes into the field, as usual. */
  const intoField = (e: DragEvent) => {
    const el = e.target as HTMLElement | null;
    return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
  };
  const onDrop = (e: DragEvent) => {
    if (intoField(e) && !e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    depth = 0;
    drop.set({ external: false, target: null });
    const target = targetAt(e.target);
    if (isDraggingOut()) {
      // Our own items dropped back on a folder, a tag or Favorites: file them there.
      const ids = draggedIds();
      if (target && ids.length) fileInto(ids, target);
      return;
    }
    if (e.dataTransfer) importDrop(e.dataTransfer, target);
  };

  window.addEventListener("dragenter", onEnter);
  window.addEventListener("dragover", onOver);
  window.addEventListener("dragleave", onLeave);
  window.addEventListener("drop", onDrop);
  return () => {
    window.removeEventListener("dragenter", onEnter);
    window.removeEventListener("dragover", onOver);
    window.removeEventListener("dragleave", onLeave);
    window.removeEventListener("drop", onDrop);
  };
}
