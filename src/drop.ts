// Drag and drop into the window.
//
// The webview handles drops itself (HTML5 drag and drop), which is what makes
// images dragged from a browser work: the browser hands over the image's link,
// and the original is downloaded from it, like when pasting. Files dragged from
// Explorer/Finder arrive as file contents (no path), so they are streamed to
// the app in chunks and imported from a temporary copy.

import { api, errorText, type ImportReport, type UploadMeta } from "./api";
import { draggedIds, isDraggingOut } from "./actions";
import { useDrop } from "./components/dropState";
import { useStore } from "./store";
import { t, tn } from "./i18n";

const CHUNK = 8 * 1024 * 1024;

/** The sidebar drop target under the pointer: "folder:<id>", "tag:<name>" or "favorites". */
function targetAt(target: EventTarget | null): string | null {
  const el = target as HTMLElement | null;
  return el?.closest?.<HTMLElement>("[data-drop]")?.dataset.drop ?? null;
}

/** File items in a sidebar target: a folder, a tag or Favorites. */
async function fileInto(ids: string[], target: string) {
  const st = useStore.getState();
  const n = ids.length;
  if (target === "favorites") {
    await st.change(ids, "flag", 1);
    st.toast(tn(n, "Added the item to Favorites", "Added {n} items to Favorites"), "ok");
  } else if (target.startsWith("tag:")) {
    const tag = target.slice(4);
    await st.change(ids, `tag:${tag}`, true);
    st.toast(tn(n, "Tagged the item “{tag}”", "Tagged {n} items “{tag}”", { tag }), "ok");
  } else if (target.startsWith("folder:")) {
    const id = target.slice(7);
    const folder = st.folders.find((f) => f.id === id);
    await st.change(ids, `folder:${id}`, true);
    st.toast(tn(n, "Added the item to “{name}”", "Added {n} items to “{name}”", { name: folder?.name ?? "" }), "ok");
  }
}

function hasPayload(dt: DataTransfer | null) {
  if (!dt) return false;
  const t = Array.from(dt.types);
  return t.includes("Files") || t.includes("text/uri-list") || t.includes("text/html");
}

/** Image links offered by a browser drag, best first. */
function linksFrom(dt: DataTransfer): { urls: string[]; page: string | null } {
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
  const list = dt
    .getData("text/uri-list")
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#"));
  const plain = dt.getData("text/plain").trim();
  // A link wrapping the image points to the page, not the image: try it last.
  const page = list[0] && !urls.includes(list[0]) ? list[0] : null;
  urls.push(...list);
  if (/^https?:\/\//.test(plain)) urls.push(plain);
  return { urls: Array.from(new Set(urls)).filter((u) => /^(https?:|data:)/.test(u)), page };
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
  const { urls, page } = linksFrom(dt);
  const files = await filesFrom(dt);
  st.setFocusMode(false);
  useStore.setState({ progress: { done: 0, total: 0 } });
  try {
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
  const onDrop = (e: DragEvent) => {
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
