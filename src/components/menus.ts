import {
  copyFiles,
  copyImage,
  deleteFolder,
  deleteForever,
  deleteTag,
  emptyTrash,
  exportZip,
  importDialog,
  importFolderDialog,
  itemsByIds,
  newFolder,
  openSource,
  renameFolder,
  renameTag,
  restore,
  reveal,
  targetIds,
  trash,
  useUi,
  type MenuEntry,
} from "../actions";
import { useStore } from "../store";

const mod = navigator.userAgent.includes("Mac") ? "⌘" : "Ctrl+";

export function itemMenu(x: number, y: number, clickedId: string) {
  const ids = targetIds(clickedId);
  const items = itemsByIds(ids);
  const first = items[0];
  if (!first) return;
  const s = useStore.getState();
  const inTrash = first.deletedAt !== null;
  const many = ids.length > 1;
  const entries: MenuEntry[] = [];

  if (!many) {
    entries.push({ label: "Open", hint: "Enter", onClick: () => (s.select([first.id], first.id, first.id), s.setView("single")) });
    entries.push({ divider: true });
    if (first.kind !== "video") entries.push({ label: "Copy Image", hint: `${mod}C`, onClick: () => copyImage(first) });
  }
  entries.push({ label: many ? `Copy ${ids.length} Files` : "Copy File", onClick: () => copyFiles(ids) });
  if (!many) {
    entries.push({ label: navigator.userAgent.includes("Mac") ? "Show in Finder" : "Show in Explorer", onClick: () => reveal(first.id) });
    if (first.sourceUrl) entries.push({ label: "Open Source Link", onClick: () => openSource(first.sourceUrl!) });
  }
  entries.push({ label: many ? `Export ${ids.length} Items as ZIP…` : "Export as ZIP…", onClick: () => exportZip(ids) });
  entries.push({ divider: true });
  if (inTrash) {
    entries.push({ label: "Restore", onClick: () => restore(ids) });
    entries.push({ label: "Delete Permanently…", danger: true, onClick: () => deleteForever(ids) });
  } else {
    const src = s.source;
    const scoped = src.kind === "folder" || src.kind === "tag";
    if (src.kind === "folder") {
      const folder = s.folders.find((f) => f.id === src.id);
      entries.push({
        label: `Remove from “${folder?.name ?? "folder"}”`,
        hint: "Del",
        onClick: () => s.change(ids, `folder:${src.id}`, false),
      });
    }
    if (src.kind === "folder" && !many) {
      entries.push({ label: "Set as Folder Cover", onClick: () => s.changeFolder(src.id, "cover", first.id).then(() => s.changeFolder(src.id, "coverPos", null)) });
    }
    if (src.kind === "tag") {
      entries.push({ label: `Remove Tag “${src.tag}”`, hint: "Del", onClick: () => s.change(ids, `tag:${src.tag}`, false) });
    }
    entries.push({ label: "Move to Trash", hint: scoped ? `${mod}Del` : "Del", danger: true, onClick: () => trash(ids) });
  }
  useUi.getState().openMenu(x, y, entries);
}

export function folderMenu(x: number, y: number, id: string, name: string) {
  useUi.getState().openMenu(x, y, [
    { label: "New Subfolder…", onClick: () => newFolder(id) },
    { label: "Rename…", onClick: () => renameFolder(id, name) },
    {
      label: "Export Folder as ZIP…",
      onClick: () => {
        const ids = useStore
          .getState()
          .items.filter((i) => i.deletedAt === null && i.folders.includes(id))
          .map((i) => i.id);
        exportZip(ids);
      },
    },
    {
      label: "Move to Top Level",
      disabled: !useStore.getState().folders.find((f) => f.id === id)?.parent,
      onClick: () => useStore.getState().changeFolder(id, "parent", null),
    },
    { divider: true },
    { label: "Delete Folder…", danger: true, onClick: () => deleteFolder(id, name) },
  ]);
}

export function tagMenu(x: number, y: number, tag: string) {
  useUi.getState().openMenu(x, y, [
    { label: "Rename Tag…", onClick: () => renameTag(tag) },
    { divider: true },
    { label: "Delete Tag…", danger: true, onClick: () => deleteTag(tag) },
  ]);
}

export function trashMenu(x: number, y: number) {
  const n = useStore.getState().items.filter((i) => i.deletedAt !== null).length;
  useUi.getState().openMenu(x, y, [
    { label: n ? `Empty Trash (${n})…` : "Trash is empty", danger: !!n, disabled: !n, onClick: () => emptyTrash() },
  ]);
}

/** Gallery backgrounds offered in the right-click menu: theme default, then white to black. */
export const GALLERY_BGS: { color: string | null; label: string }[] = [
  { color: null, label: "Theme default" },
  { color: "#ffffff", label: "White" },
  { color: "#c8c8cc", label: "Light gray" },
  { color: "#808086", label: "Gray" },
  { color: "#3a3a3f", label: "Dark gray" },
  { color: "#000000", label: "Black" },
];

/** Right click on an empty part of the gallery. */
export function backgroundMenu(x: number, y: number) {
  const s = useStore.getState();
  const entries: MenuEntry[] = [
    { label: "Paste", hint: `${mod}V`, onClick: () => s.paste() },
    { label: "Import Files…", hint: `${mod}I`, onClick: () => importDialog() },
    { label: "Import a Folder…", onClick: () => importFolderDialog() },
    { divider: true },
    { label: s.source.kind === "folder" ? "New Subfolder…" : "New Folder…", onClick: () => newFolder(s.currentFolder()) },
    { divider: true },
    {
      label: "Background",
      swatches: GALLERY_BGS.map((b) => ({
        ...b,
        on: s.prefs.galleryBg === b.color,
        onClick: () => s.setPrefs({ galleryBg: b.color }),
      })),
    },
  ];
  if (s.source.kind === "trash") {
    entries.push({ divider: true }, { label: "Empty Trash…", danger: true, onClick: () => emptyTrash() });
  }
  useUi.getState().openMenu(x, y, entries);
}
