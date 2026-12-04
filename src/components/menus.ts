import {
  copyFiles,
  copyImage,
  deleteFolder,
  deleteForever,
  deleteTag,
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
  entries.push({ divider: true });
  if (inTrash) {
    entries.push({ label: "Restore", onClick: () => restore(ids) });
    entries.push({ label: "Delete Permanently…", danger: true, onClick: () => deleteForever(ids) });
  } else {
    const src = s.source;
    if (src.kind === "folder") {
      const folder = s.folders.find((f) => f.id === src.id);
      entries.push({
        label: `Remove from “${folder?.name ?? "folder"}”`,
        onClick: () => s.change(ids, `folder:${src.id}`, false),
      });
    }
    entries.push({ label: "Move to Trash", hint: "Del", danger: true, onClick: () => trash(ids) });
  }
  useUi.getState().openMenu(x, y, entries);
}

export function folderMenu(x: number, y: number, id: string, name: string) {
  useUi.getState().openMenu(x, y, [
    { label: "New Subfolder…", onClick: () => newFolder(id) },
    { label: "Rename…", onClick: () => renameFolder(id, name) },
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
