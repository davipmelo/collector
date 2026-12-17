import { convertFileSrc, invoke } from "@tauri-apps/api/core";

/** "youtube": a video link (its picture is the video's thumbnail); "text": a saved text;
 * "pdf": a PDF document (its picture is a page); "link": a web page (its picture is the page's). */
export type Kind = "image" | "video" | "gif" | "youtube" | "text" | "pdf" | "link";

export type SearchEngine = "google" | "bing" | "yandex" | "tineye";

export interface Media {
  w?: number;
  h?: number;
  dur?: number | null;
  thumb?: "jpg" | "png" | null;
  palette?: [string, number][];
  fam?: Record<string, number>;
  lum?: number;
  /** Lightness of the darkest and lightest parts (3rd and 97th percentile), 0–1. */
  lo?: number;
  hi?: number;
  /** Average chroma of all pixels (Lab units). */
  chroma?: number;
  /** Version of the color analysis (2 = the fields above). */
  cv?: number;
  phash?: string;
  exif?: Record<string, string> | null;
  error?: boolean;
  // PDF (read by pdf.js)
  /** Number of pages. */
  pages?: number;
  /** Size of the first page, in points (1/72 inch). */
  pageW?: number;
  pageH?: number;
  /** The page used as the picture (1-based; 1 when not chosen). */
  coverPage?: number;
  /** The document's own title and author. */
  docTitle?: string | null;
  author?: string | null;
  /** The PDF asks for a password: no preview, no text. */
  locked?: boolean;
  /** The PDF could not be read. */
  broken?: boolean;
  // Link (read from the page)
  site?: string | null;
  desc?: string | null;
  /** The site's icon, a small PNG data URL. */
  icon?: string | null;
  /** The page's title when it was last read. */
  title?: string | null;
  /** Why the page could not be read the last time (null when it was). */
  linkError?: string | null;
  fetchedAt?: number;
  /** The picture was chosen by the user (refreshing keeps it). */
  customPic?: boolean;
}

export interface Item {
  id: string;
  name: string;
  ext: string;
  kind: Kind;
  size: number;
  width: number;
  height: number;
  duration: number | null;
  sourceUrl: string | null;
  importedAt: number;
  createdAt: number | null;
  /** Where createdAt came from: "camera" (EXIF), "web", "file", "frame"… */
  createdFrom: string | null;
  rating: number;
  flag: number;
  label: string | null;
  note: string | null;
  /** What a text item says. */
  text: string | null;
  /** The text inside a PDF (for searching), once this computer has read it. */
  docText: string | null;
  deletedAt: number | null;
  hasMedia: boolean;
  media: Media | null;
  tags: string[];
  folders: string[];
  /** The import it came in with (null for items imported before 0.4.1). */
  batch: string | null;
  /** Where it is pinned to the top ("all", a folder id, "bin:<id>"…) → when it was pinned. */
  pins: Record<string, number>;
  /** Tags the user said this item doesn't fit (Tagging): the AI never suggests them for it again. */
  notTags: string[];
}

/** The local AI (see ai.rs): whether the model is here, and how many pictures it has analyzed. */
export interface AiStatus {
  /** The model can run on this computer (not on Intel Macs). */
  available: boolean;
  installed: boolean;
  /** Downloading the model now: bytes so far of the total. */
  download: { done: number; total: number } | null;
  indexed: number;
  total: number;
  /** Size of the download, bytes. */
  size: number;
  /** Pictures run on the graphics card (null until the model is loaded). */
  gpu: boolean | null;
}

export interface Folder {
  id: string;
  name: string;
  parent: string | null;
  color: string | null;
  note: string | null;
  /** Item id used as the folder's cover. */
  cover: string | null;
  /** Crop anchor of the cover, as a CSS object-position ("50% 30%"). Null = centered. */
  coverPos: string | null;
  createdAt: number | null;
}

/** A tag. Its id is what items keep ("tag:<id>"); tags made before 0.4.0 use their name as id. */
export interface Tag {
  id: string;
  name: string;
  /** Shown even when no item has it (made in the app, or given a color, note…). */
  keep: boolean;
  color: string | null;
  fav: boolean;
  note: string | null;
  /** Its group's id. */
  group: string | null;
  cover: string | null;
  coverPos: string | null;
  createdAt: number | null;
  /** When it was last added to or removed from an item. */
  lastUsed: number | null;
  /** The AI never suggests it in the right panel. */
  noSuggest: boolean;
}

export interface TagGroup {
  id: string;
  name: string;
  color: string | null;
  order: number | null;
  createdAt: number | null;
}

/** A smart bin: items matching its rules (see bins.ts). */
export interface Bin {
  id: string;
  name: string;
  rules: unknown;
  color: string | null;
  note: string | null;
  cover: string | null;
  coverPos: string | null;
  createdAt: number | null;
}

export interface LibInfo {
  path: string;
  id: string;
  name: string;
  device: string;
  itemsDir: string;
  sep: string;
}

export interface AppInfo {
  version: string;
  device: string;
  library: LibInfo | null;
  platform: string;
}

export interface ImportReport {
  imported: string[];
  duplicates: { name: string; existingId: string; inTrash: boolean }[];
  failed: { name: string; error: string }[];
  needsClient: string[];
  unsupported: number;
}

export interface Change {
  x: "item" | "folder" | "tag" | "tgroup" | "pair" | "bin" | "device";
  e: string;
  f: string;
  v: unknown;
}

export interface UploadMeta {
  token: string;
  name: string;
  modified?: number | null;
  createdFrom?: string | null;
  sourceUrl?: string | null;
  folders?: string[];
}

export interface RecentLib {
  path: string;
  name: string;
  exists: boolean;
}

export type Provider = "drive" | "icloud" | "dropbox" | "onedrive" | "local";

export interface CatalogStats {
  createdAt: number | null;
  provider: Provider;
  devices: { id: string; name: string | null; lastChange: number | null; this: boolean }[];
}

export interface OfflineCheck {
  provider: Provider;
  checked: number;
  cloudOnly: number;
}

export const api = {
  getState: () => invoke<AppInfo>("get_state"),
  createLibrary: (parent: string, name: string) => invoke<LibInfo>("create_library", { parent, name }),
  openLibrary: (path: string) => invoke<LibInfo>("open_library", { path }),
  recentLibraries: () => invoke<RecentLib[]>("recent_libraries"),
  forgetRecent: (path: string | null) => invoke<void>("forget_recent", { path }),
  closeLibrary: () => invoke<void>("close_library"),
  revealLibrary: () => invoke<void>("reveal_library"),
  renameLibrary: (name: string) => invoke<LibInfo>("rename_library", { name }),
  catalogStats: () => invoke<CatalogStats>("catalog_stats"),
  checkOffline: () => invoke<OfflineCheck>("check_offline"),
  getItems: () => invoke<Item[]>("get_items"),
  getFolders: () => invoke<Folder[]>("get_folders"),
  getTags: () => invoke<Tag[]>("get_tags"),
  getTagGroups: () => invoke<TagGroup[]>("get_tag_groups"),
  applyChanges: (changes: Change[]) => invoke<void>("apply_changes", { changes }),
  createFolder: (name: string, parent: string | null) => invoke<Folder>("create_folder", { name, parent }),
  importPaths: (paths: string[], folderId: string | null) => invoke<ImportReport>("import_paths", { paths, folderId }),
  pasteClipboard: (folderId: string | null) => invoke<ImportReport>("paste_clipboard", { folderId }),
  addText: (text: string, folderId: string | null) => invoke<ImportReport>("add_text", { text, folderId }),
  addYoutube: (url: string, folderId: string | null) => invoke<ImportReport>("add_youtube", { url, folderId }),
  /** A web link: the file it leads to, a YouTube video, or the page saved as a link item. */
  addLink: (url: string, folderId: string | null) => invoke<ImportReport>("add_link", { url, folderId }),
  refreshLink: (id: string) => invoke<void>("refresh_link", { id }),
  /** A file path, a base64 picture, or neither (no picture: a card). */
  setLinkPicture: (id: string, path: string | null, data: string | null = null) => invoke<void>("set_link_picture", { id, path, data }),
  pendingDocText: () => invoke<[string, string][]>("pending_doc_text"),
  setDocText: (id: string, text: string) => invoke<void>("set_doc_text", { id, text }),
  /** Opens the item's file in the system's app for it. */
  openItem: (id: string) => invoke<void>("open_item", { id }),
  /** Opens the results in the browser. pasted: the site couldn't take the picture directly; it was copied to paste there. */
  searchImage: (id: string, engine: SearchEngine) => invoke<{ pasted: boolean }>("search_image", { id, engine }),
  importUrls: (urls: string[], pageUrl: string | null, folderId: string | null) =>
    invoke<ImportReport>("import_urls", { urls, pageUrl, folderId }),
  uploadBegin: () => invoke<string>("upload_begin"),
  uploadChunk: (token: string, bytes: Uint8Array) =>
    invoke<void>("upload_chunk", bytes, { headers: { "x-token": token } }),
  uploadFinish: (files: UploadMeta[], folderId: string | null) =>
    invoke<ImportReport>("upload_finish", { files, folderId }),
  exportZip: (ids: string[], dest: string) => invoke<number>("export_zip", { ids, dest }),
  pendingMedia: () => invoke<[string, string][]>("pending_media"),
  refreshColors: () => invoke<number>("refresh_colors"),
  setClientMedia: (
    id: string,
    thumb: string | null,
    width: number,
    height: number,
    duration: number | null,
    colors: string | null = null,
    extra: Record<string, unknown> | null = null,
  ) => invoke<void>("set_client_media", { id, thumb, colors, width, height, duration, extra }),
  copyImage: (id: string) => invoke<void>("copy_image", { id }),
  copyPng: (pngB64: string) => invoke<void>("copy_png", { pngB64 }),
  saveDragIcon: (pngB64: string, scale = 1) => invoke<string>("save_drag_icon", { pngB64, scale }),
  /** Copies of the items' files under their own names, to drag out of the app. */
  dragPaths: (ids: string[]) => invoke<string[]>("drag_paths", { ids }),
  getBins: () => invoke<Bin[]>("get_bins"),
  copyFiles: (ids: string[]) => invoke<void>("copy_files", { ids }),
  revealItem: (id: string) => invoke<void>("reveal_item", { id }),
  openUrl: (url: string) => invoke<void>("open_url", { url }),
  emptyTrash: () => invoke<number>("empty_trash"),
  purgeItems: (ids: string[]) => invoke<void>("purge_items", { ids }),
  findSimilar: (level: string) => invoke<string[][]>("find_similar", { level }),
  aiStatus: () => invoke<AiStatus>("ai_status"),
  aiInstall: () => invoke<void>("ai_install"),
  aiCancelInstall: () => invoke<void>("ai_cancel_install"),
  aiIndex: () => invoke<number>("ai_index"),
  /** Tagging: items without `tag`, most likely to fit first: [id, score]. */
  aiRankTag: (tag: string, name: string, description: string | null) =>
    invoke<[string, number][]>("ai_rank_tag", { tag, name, description }),
  /** Search by meaning: the pictures closest to what `text` says, closest first: [id, how much it stands out]. */
  aiSearch: (text: string) => invoke<[string, number][]>("ai_search", { text }),
  /** Keep these tags' classifiers up to date, in the background (for the right panel's suggestions). */
  aiTrainTags: (tags: { id: string; name: string; description: string | null }[]) => invoke<void>("ai_train_tags", { tags }),
  /** How likely each tag fits the items: [tag, average chance, how many it fits]. */
  aiSuggestTags: (items: string[], tags: string[]) =>
    invoke<{ analyzed: number; tags: [string, number, number][] }>("ai_suggest_tags", { items, tags }),
};

export function originalPath(lib: LibInfo, item: Pick<Item, "id" | "ext">) {
  return `${lib.itemsDir}${lib.sep}${item.id}${lib.sep}original.${item.ext}`;
}

export function thumbPath(lib: LibInfo, item: Item) {
  return `${lib.itemsDir}${lib.sep}${item.id}${lib.sep}thumb.${item.media?.thumb ?? "jpg"}`;
}

export const fileUrl = (p: string) => convertFileSrc(p);

export const originalUrl = (lib: LibInfo, item: Pick<Item, "id" | "ext">) => fileUrl(originalPath(lib, item));

/** The video id of a YouTube item. */
export function youtubeId(item: Pick<Item, "kind" | "sourceUrl">): string | null {
  if (item.kind !== "youtube" || !item.sourceUrl) return null;
  try {
    return new URL(item.sourceUrl).searchParams.get("v");
  } catch {
    return null;
  }
}

/** A YouTube link in some text (watch, youtu.be, shorts, embed, live), or null. */
export function isYoutubeLink(s: string): boolean {
  return /^https?:\/\/(www\.|m\.|music\.)?(youtube\.com\/(watch\?|shorts\/|embed\/|live\/)|youtu\.be\/)/i.test(s.trim());
}

export const thumbUrl = (lib: LibInfo, item: Item, version: string | number = 0) =>
  item.media?.thumb ? `${fileUrl(thumbPath(lib, item))}?v=${version}` : null;

/** "www.example.com" from a link. */
export function hostOf(url: string | null | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function errorText(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return String(e);
}
