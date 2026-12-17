import { refreshLinkItem } from "./LinkView";
import { showInCloud } from "../cloud/state";
import {
  copyFiles,
  copyImage,
  copyTags,
  hasCopiedTags,
  pasteTags,
  togglePin,
  deleteFolder,
  deleteForever,
  emptyTrash,
  exportZip,
  importDialog,
  importFolderDialog,
  itemsByIds,
  newFolder,
  newText,
  openSource,
  renameFolder,
  addLinkDialog,
  copyLink,
  openInApp,
  restore,
  reveal,
  targetIds,
  trash,
  useUi,
  type MenuEntry,
} from "../actions";
import { useStore } from "../store";
import { LABELS, pinPlace } from "../filter";
import { undoGroup } from "../history";
import { changeBin, deleteBin, duplicateBin, parseRules, updateBin } from "../bins";
import type { Bin } from "../api";
import { t, tn } from "../i18n";
import { FOLDER_COLORS } from "../folderColor";
import { sortGroups, tagById, tagName } from "../tags";
import { changeTag, deleteTags, moveTagGroup, newTag, newTagGroup, promptMerge, renameTag, renameTagGroup, setTagGroupColor, setTagsGroup, deleteTagGroup } from "../tagActions";

const mod = navigator.userAgent.includes("Mac") ? "⌘" : "Ctrl+";
const modShift = navigator.userAgent.includes("Mac") ? "⌘⇧" : "Ctrl+Shift+";

/** Every folder as a menu row, subfolders indented under their parent. */
function folderEntries(onPick: (id: string) => void, isOn: (id: string) => boolean): MenuEntry[] {
  const { folders } = useStore.getState();
  const kids = new Map<string | null, typeof folders>();
  const ids = new Set(folders.map((f) => f.id));
  for (const f of folders) {
    const p = f.parent && ids.has(f.parent) ? f.parent : null;
    kids.set(p, [...(kids.get(p) ?? []), f]);
  }
  const out: MenuEntry[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const f of (kids.get(parent) ?? []).sort((a, b) => a.name.localeCompare(b.name))) {
      out.push({ label: f.name, indent: depth, check: isOn(f.id), onClick: () => onPick(f.id) });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export function itemMenu(x: number, y: number, clickedId: string) {
  const ids = targetIds(clickedId);
  const items = itemsByIds(ids);
  const first = items[0];
  if (!first) return;
  const s = useStore.getState();
  const inTrash = first.deletedAt !== null;
  const many = ids.length > 1;
  const entries: MenuEntry[] = [];

  if (!many && s.view !== "single") {
    entries.push({ label: t("Open"), hint: "E", onClick: () => (s.select([first.id], first.id, first.id), s.setView("single")) });
    entries.push({ divider: true });
  }

  if (!inTrash) {
    const all = (f: (it: (typeof items)[number]) => boolean) => items.every(f);
    // Filing and marking.
    entries.push({
      label: t("Add to Folder"),
      submenu: [
        { label: t("New Folder with Selection…"), onClick: () => newFolderWith(ids) },
        ...(s.folders.length ? [{ divider: true } as MenuEntry] : []),
        ...folderEntries(
          (fid) => {
            const inAll = all((it) => it.folders.includes(fid));
            s.change(ids, `folder:${fid}`, !inAll);
          },
          (fid) => all((it) => it.folders.includes(fid)),
        ),
      ],
    });
    const src = s.source;
    if (src.kind === "folder") {
      const folder = s.folders.find((f) => f.id === src.id);
      entries.push({
        label: t("Remove from “{name}”", { name: folder?.name ?? t("folder") }),
        hint: "Del",
        onClick: () => s.change(ids, `folder:${src.id}`, false),
      });
    }
    entries.push({ label: t("Add Tag…"), hint: "T", onClick: () => addTagTo(ids) });
    entries.push({ label: t("Copy Tags"), hint: `${modShift}C`, onClick: () => copyTags(ids) });
    entries.push({ label: t("Paste Tags"), hint: `${modShift}V`, disabled: !hasCopiedTags(), onClick: () => pasteTags(ids) });
    entries.push({ label: t("Paste Tags (Replace)"), disabled: !hasCopiedTags(), onClick: () => pasteTags(ids, true) });
    if (!many && first.tags.length) entries.push({ label: t("Show in the Cloud"), hint: "N", onClick: () => showInCloud(first.id) });
    if (src.kind === "tag") {
      entries.push({ label: t("Remove Tag “{tag}”", { tag: tagName(src.tag) }), hint: "Del", onClick: () => s.change(ids, `tag:${src.tag}`, false) });
    }
    entries.push({ divider: true });
    const place = pinPlace(src);
    if (place) {
      const pinned = all((it) => it.pins?.[place] !== undefined);
      entries.push({ label: pinned ? t("Unpin") : t("Pin to the Top"), onClick: () => togglePin(ids, place) });
    }
    const fav = all((it) => it.flag === 1);
    entries.push({
      label: fav ? t("Remove from Favorites") : t("Add to Favorites"),
      hint: fav ? "U" : "P",
      onClick: () => s.change(ids, "flag", fav ? 0 : 1),
    });
    entries.push({
      label: t("Rating"),
      submenu: [0, 1, 2, 3, 4, 5].map((r) => ({
        label: r ? "★".repeat(r) : t("No stars"),
        hint: String(r),
        check: all((it) => it.rating === r),
        onClick: () => s.change(ids, "rating", r),
      })),
    });
    entries.push({
      label: t("Color Label"),
      swatches: [
        { color: null, label: t("None"), on: all((it) => !it.label), onClick: () => s.change(ids, "label", null) },
        ...LABELS.map((l) => ({
          color: l.color,
          label: l.label,
          on: all((it) => it.label === l.key),
          onClick: () => s.change(ids, "label", l.key),
        })),
      ],
    });
    if (src.kind === "bin" && !many) {
      const bin = s.bins.find((b) => b.id === src.id);
      if (bin)
        entries.push({
          label: t("Set as Smart Bin Cover"),
          onClick: () =>
            undoGroup("smart bin cover", async () => {
              await changeBin(bin, "cover", first.id);
              await changeBin({ ...bin, cover: first.id }, "coverPos", null);
            }),
        });
    }
    if (src.kind === "tag" && !many) {
      entries.push({
        label: t("Set as Tag Cover"),
        onClick: () =>
          undoGroup("tag cover", async () => {
            await changeTag(src.tag, "cover", first.id);
            await changeTag(src.tag, "coverPos", null);
          }),
      });
    }
    if (src.kind === "folder" && !many) {
      entries.push({
        label: t("Set as Folder Cover"),
        onClick: () =>
          undoGroup("folder cover", async () => {
            await s.changeFolder(src.id, "cover", first.id);
            await s.changeFolder(src.id, "coverPos", null);
          }),
      });
    }
    entries.push({ divider: true });
  }

  // Getting it out of the app.
  if (!many && first.kind === "link" && first.sourceUrl) {
    entries.push({ label: t("Copy Link"), hint: `${mod}C`, onClick: () => copyLink(first.sourceUrl!) });
    entries.push({ label: t("Open in Browser"), onClick: () => openSource(first.sourceUrl!) });
    entries.push({ label: first.media?.linkError ? t("Try Reading the Page Again") : t("Refresh Link"), onClick: () => refreshLinkItem(first.id) });
  } else if (!many && first.kind !== "video" && first.kind !== "pdf" && (first.kind !== "text" || first.media?.thumb)) {
    entries.push({ label: t("Copy Image"), hint: `${mod}C`, onClick: () => copyImage(first) });
  }
  if (!many && first.kind === "pdf") entries.push({ label: t("Open in Default App"), onClick: () => openInApp(first.id) });
  entries.push({ label: many ? t("Copy {n} Items as Files", { n: ids.length }) : t("Copy File"), onClick: () => copyFiles(ids) });
  if (!many) {
    entries.push({ label: navigator.userAgent.includes("Mac") ? t("Show in Finder") : t("Show in Explorer"), onClick: () => reveal(first.id) });
    if (first.sourceUrl && first.kind !== "link") entries.push({ label: t("Open Source Link"), onClick: () => openSource(first.sourceUrl!) });
  }
  entries.push({ label: many ? t("Export {n} Items as ZIP…", { n: ids.length }) : t("Export as ZIP…"), onClick: () => exportZip(ids) });
  entries.push({ divider: true });

  if (inTrash) {
    entries.push({ label: t("Restore"), onClick: () => restore(ids) });
    entries.push({ label: t("Delete Permanently…"), danger: true, onClick: () => deleteForever(ids) });
  } else {
    const scoped = s.source.kind === "folder" || s.source.kind === "tag";
    entries.push({ label: t("Move to Trash"), hint: scoped ? `${mod}Del` : "Del", danger: true, onClick: () => trash(ids) });
  }
  useUi.getState().openMenu(x, y, entries);
}

/** "Add to folder" for several items at once (the selection bar's Folder button). */
export function folderPickMenu(x: number, y: number, ids: string[]) {
  const s = useStore.getState();
  const items = itemsByIds(ids);
  const inAll = (fid: string) => items.every((it) => it.folders.includes(fid));
  useUi.getState().openMenu(x, y, [
    { label: t("New Folder with Selection…"), onClick: () => newFolderWith(ids) },
    ...(s.folders.length ? [{ divider: true } as MenuEntry] : []),
    ...folderEntries((fid) => {
      const name = s.folders.find((f) => f.id === fid)?.name ?? "";
      const on = !inAll(fid);
      s.change(ids, `folder:${fid}`, on);
      s.toast(
        on
          ? tn(ids.length, "Added the item to “{name}”", "Added {n} items to “{name}”", { name })
          : tn(ids.length, "Removed the item from “{name}”", "Removed {n} items from “{name}”", { name }),
        "ok",
      );
    }, inAll),
  ]);
}

function newFolderWith(ids: string[]) {
  useUi.getState().askText(t("New folder with selection"), "", t("Create"), async (name) => {
    const s = useStore.getState();
    await undoGroup("new folder with selection", async () => {
      const f = await s.createFolder(name, null);
      if (f) {
        await s.change(ids, `folder:${f.id}`, true);
        s.toast(tn(ids.length, "Added the item to “{name}”", "Added {n} items to “{name}”", { name: f.name }), "ok");
      }
    });
  });
}

/** The tag panel (T). What the menu was opened on becomes the selection, so it is clear what is being tagged. */
function addTagTo(ids: string[]) {
  const s = useStore.getState();
  if (!s.selectMode && (ids.length !== s.selection.length || ids.some((id) => !s.selection.includes(id)))) s.select(ids, ids[0], ids[0]);
  useUi.getState().openTagDialog(ids);
}

export function folderMenu(x: number, y: number, id: string, name: string) {
  useUi.getState().openMenu(x, y, [
    { label: t("New Subfolder…"), onClick: () => newFolder(id) },
    { label: t("Rename…"), onClick: () => renameFolder(id, name) },
    {
      label: t("Export Folder as ZIP…"),
      onClick: () => {
        const ids = useStore
          .getState()
          .items.filter((i) => i.deletedAt === null && i.folders.includes(id))
          .map((i) => i.id);
        exportZip(ids);
      },
    },
    {
      label: t("Move to Top Level"),
      disabled: !useStore.getState().folders.find((f) => f.id === id)?.parent,
      onClick: () => useStore.getState().changeFolder(id, "parent", null),
    },
    { divider: true },
    { label: t("Delete Folder…"), danger: true, onClick: () => deleteFolder(id, name) },
  ]);
}

/** Right click on a tag (left panel, tag manager). */
export function tagMenu(x: number, y: number, id: string) {
  const s = useStore.getState();
  const tag = tagById(id);
  const groups = sortGroups(s.tagGroups);
  const group = tag?.group ?? null;
  useUi.getState().openMenu(x, y, [
    { label: t("Open"), onClick: () => s.setSource({ kind: "tag", tag: id }) },
    { label: t("Rename Tag…"), onClick: () => renameTag(id) },
    {
      label: tag?.fav ? t("Remove from Favorite Tags") : t("Add to Favorite Tags"),
      onClick: () => changeTag(id, "fav", !tag?.fav),
    },
    {
      label: t("Color"),
      swatches: [
        { color: null, label: t("None"), on: !tag?.color, onClick: () => changeTag(id, "color", null) },
        ...FOLDER_COLORS.map((c) => ({ color: c.hex, label: c.name, on: tag?.color === c.key, onClick: () => changeTag(id, "color", c.key) })),
      ],
    },
    {
      label: t("Group"),
      submenu: [
        { label: t("New Group…"), onClick: () => newTagGroup([id]) },
        { divider: true },
        { label: t("No group"), check: !group, onClick: () => setTagsGroup([id], null) },
        ...groups.map((g) => ({ label: g.name, check: group === g.id, onClick: () => setTagsGroup([id], g.id) })),
      ],
    },
    { label: t("Merge with…"), onClick: () => promptMerge([id]) },
    { label: t("Suggest with the AI"), check: !tag?.noSuggest, onClick: () => changeTag(id, "noSuggest", !tag?.noSuggest) },
    { divider: true },
    {
      label: t("Export Tag as ZIP…"),
      onClick: () => exportZip(s.items.filter((i) => i.deletedAt === null && i.tags.includes(id)).map((i) => i.id)),
    },
    { label: t("Manage Tags…"), onClick: () => useUi.getState().openTagManager(true) },
    { divider: true },
    { label: t("Delete Tag…"), danger: true, onClick: () => deleteTags([id]) },
  ]);
}

/** Right click on a tag group in the left panel. */
export function tagGroupMenu(x: number, y: number, id: string) {
  const s = useStore.getState();
  const groups = sortGroups(s.tagGroups);
  const at = groups.findIndex((g) => g.id === id);
  const g = groups[at];
  if (!g) return;
  useUi.getState().openMenu(x, y, [
    { label: t("New Tag in This Group…"), onClick: () => newTag(false, (tid) => setTagsGroup([tid], id)) },
    { label: t("Rename Group…"), onClick: () => renameTagGroup(id) },
    {
      label: t("Color"),
      swatches: [
        { color: null, label: t("None"), on: !g.color, onClick: () => setTagGroupColor(id, null) },
        ...FOLDER_COLORS.map((c) => ({ color: c.hex, label: c.name, on: g.color === c.key, onClick: () => setTagGroupColor(id, c.key) })),
      ],
    },
    { label: t("Move Up"), disabled: at <= 0, onClick: () => moveTagGroup(id, -1) },
    { label: t("Move Down"), disabled: at >= groups.length - 1, onClick: () => moveTagGroup(id, 1) },
    { divider: true },
    { label: t("Delete Group…"), danger: true, onClick: () => deleteTagGroup(id) },
  ]);
}

/** The sort button next to Tags: the order of every tag list, groups and the tag manager. */
export function tagSortMenu(x: number, y: number) {
  const s = useStore.getState();
  const p = s.prefs;
  useUi.getState().openMenu(x, y, [
    { label: t("Sort by Name"), check: p.tagSort === "name", onClick: () => s.setPrefs({ tagSort: "name" }) },
    { label: t("Sort by Number of Items"), check: p.tagSort === "count", onClick: () => s.setPrefs({ tagSort: "count" }) },
    { divider: true },
    { label: t("Favorites on Top"), check: p.tagFavFirst, onClick: () => s.setPrefs({ tagFavFirst: !p.tagFavFirst }) },
  ]);
}

export function binMenu(x: number, y: number, bin: Bin) {
  useUi.getState().openMenu(x, y, [
    { label: t("Edit Rules…"), onClick: () => useUi.getState().openBinEditor({ id: bin.id }) },
    {
      label: t("Rename…"),
      onClick: () =>
        useUi.getState().askText(t("Rename smart bin"), bin.name, t("Rename"), (name) => updateBin(bin, name.trim() || bin.name, parseRules(bin.rules))),
    },
    { label: t("Duplicate"), onClick: () => duplicateBin(bin) },
    { divider: true },
    { label: t("Delete Smart Bin"), danger: true, onClick: () => deleteBin(bin) },
  ]);
}

export function trashMenu(x: number, y: number) {
  const n = useStore.getState().items.filter((i) => i.deletedAt !== null).length;
  useUi.getState().openMenu(x, y, [
    { label: n ? t("Empty Trash ({n})…", { n }) : t("Trash is empty"), danger: !!n, disabled: !n, onClick: () => emptyTrash() },
  ]);
}

/** Gallery backgrounds offered in the right-click menu: theme default, then white to black. */
export const GALLERY_BGS: { color: string | null; label: string }[] = [
  { color: null, get label() { return t("Theme default"); } },
  { color: "#ffffff", get label() { return t("White"); } },
  { color: "#c8c8cc", get label() { return t("Light gray"); } },
  { color: "#808086", get label() { return t("Gray"); } },
  { color: "#3a3a3f", get label() { return t("Dark gray"); } },
  { color: "#000000", get label() { return t("Black"); } },
];

/** Right click on an empty part of the gallery. */
export function backgroundMenu(x: number, y: number) {
  const s = useStore.getState();
  const entries: MenuEntry[] = [
    { label: t("Paste"), hint: `${mod}V`, onClick: () => s.paste() },
    { label: t("Import Files…"), hint: `${mod}I`, onClick: () => importDialog() },
    { label: t("Import a Folder…"), onClick: () => importFolderDialog() },
    { label: t("New Text"), onClick: () => newText() },
    { label: t("Add Link…"), onClick: () => addLinkDialog() },
    { divider: true },
    { label: s.source.kind === "folder" ? t("New Subfolder…") : t("New Folder…"), onClick: () => newFolder(s.currentFolder()) },
    { divider: true },
    {
      label: t("Background"),
      swatches: GALLERY_BGS.map((b) => ({
        ...b,
        on: s.prefs.galleryBg === b.color,
        onClick: () => s.setPrefs({ galleryBg: b.color }),
      })),
    },
  ];
  if (s.source.kind === "trash") {
    entries.push({ divider: true }, { label: t("Empty Trash…"), danger: true, onClick: () => emptyTrash() });
  }
  useUi.getState().openMenu(x, y, entries);
}
