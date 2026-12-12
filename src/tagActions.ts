// What the user does with tags themselves: create, rename, color, favorite, group, merge, delete.
// Every change can be undone and is synced like any other (see history.ts).

import { ask } from "@tauri-apps/plugin-dialog";
import { api, errorText, type Change, type Tag } from "./api";
import { useStore } from "./store";
import { t, tn } from "./i18n";
import { record, undoGroup, withoutHistory } from "./history";
import { useUi } from "./actions";
import { newTagId, sortGroups, tagById, tagByName, tagName } from "./tags";

type TagField = "name" | "color" | "fav" | "note" | "group" | "cover" | "coverPos" | "live" | "deleted" | "noSuggest";
type GroupField = "name" | "color" | "order" | "deleted";

async function send(label: string, redo: Change[], undo: Change[]) {
  if (!redo.length) return;
  record(label, undo, redo);
  try {
    await api.applyChanges(redo);
  } catch (e) {
    useStore.getState().toast(errorText(e), "error");
  }
  await useStore.getState().refreshTags();
}

const prevOf = (tag: Tag | undefined, f: TagField): unknown => {
  if (!tag) return f === "fav" || f === "live" || f === "deleted" || f === "noSuggest" ? false : null;
  if (f === "deleted") return false;
  if (f === "live") return tag.keep;
  return (tag as unknown as Record<string, unknown>)[f] ?? (f === "fav" || f === "noSuggest" ? false : null);
};

/** Change one field of some tags. */
export async function changeTags(ids: string[], field: TagField, value: unknown, label?: string) {
  const labels: Record<string, string> = {
    name: "rename tag",
    color: "tag color",
    fav: value ? "favorite tag" : "unfavorite tag",
    noSuggest: "tag suggestions",
    note: "tag description",
    group: "tag group",
    cover: "tag cover",
    coverPos: "tag cover",
    deleted: value ? "delete tag" : "restore tag",
    live: "tag",
  };
  const redo: Change[] = [];
  const undo: Change[] = [];
  for (const id of ids) {
    const prev = prevOf(tagById(id), field);
    if (prev === value) continue;
    redo.push({ x: "tag", e: id, f: field, v: value });
    undo.push({ x: "tag", e: id, f: field, v: prev });
  }
  await send(label ?? labels[field] ?? "tag", redo, undo);
}

export const changeTag = (id: string, field: TagField, value: unknown) => changeTags([id], field, value);

/**
 * The tag with this name: the existing one (any case), or a new one. Returns its id, or null for
 * an empty name.
 */
export async function ensureTag(name: string): Promise<string | null> {
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean) return null;
  const have = tagByName(clean);
  if (have) {
    if (!have.keep) await withoutHistory(() => changeTag(have.id, "live", true));
    return have.id;
  }
  const id = newTagId();
  const redo: Change[] = [
    { x: "tag", e: id, f: "name", v: clean },
    { x: "tag", e: id, f: "live", v: true },
    { x: "tag", e: id, f: "deleted", v: false },
  ];
  await send("new tag", redo, [{ x: "tag", e: id, f: "deleted", v: true }]);
  return id;
}

/** Ask for a name and make a tag (or use the one that has it). Opens it unless `open` is false. */
export function newTag(open = true, then?: (id: string) => void) {
  useUi.getState().askText(t("New tag"), "", t("Create"), async (name) => {
    const id = await ensureTag(name);
    if (!id) return;
    if (open) useStore.getState().setSource({ kind: "tag", tag: id });
    then?.(id);
  });
}

export function renameTag(id: string) {
  const current = tagName(id);
  useUi.getState().askText(t("Rename tag"), current, t("Rename"), async (name) => {
    const next = name.trim().replace(/\s+/g, " ");
    if (!next || next === current) return;
    const other = tagByName(next);
    if (other && other.id !== id) {
      const ok = await ask(t("There is already a tag “{name}”. Merge “{from}” into it?", { name: other.name, from: current }), {
        title: t("Merge tags"),
        kind: "info",
        okLabel: t("Merge"),
        cancelLabel: t("Cancel"),
      });
      if (ok) await mergeTags([id], other.id);
      return;
    }
    await changeTag(id, "name", next);
  });
}

/** Delete tags: they leave every item (undo brings them back, on the same items). */
export async function deleteTags(ids: string[]) {
  const st = useStore.getState();
  if (!ids.length) return;
  const n = st.items.filter((i) => i.deletedAt === null && i.tags.some((x) => ids.includes(x))).length;
  const what = ids.length === 1 ? tagName(ids[0]) : "";
  const text =
    ids.length === 1
      ? n
        ? tn(n, "Delete the tag “{tag}”? It will be removed from 1 item.", "Delete the tag “{tag}”? It will be removed from {n} items.", { tag: what })
        : t("Delete the tag “{tag}”?", { tag: what })
      : tn(n, "Delete {k} tags? They will be removed from 1 item.", "Delete {k} tags? They will be removed from {n} items.", { k: ids.length });
  const ok = await ask(text, { title: t("Delete tag"), kind: "warning", okLabel: t("Delete"), cancelLabel: t("Cancel") });
  if (!ok) return;
  await changeTags(ids, "deleted", true, ids.length > 1 ? "delete tags" : "delete tag");
  await st.reload();
  leaveDeleted(ids);
}

/** If the open place or the filters used tags that are gone, stop using them. */
function leaveDeleted(ids: string[]) {
  const st = useStore.getState();
  const src = st.source;
  if (src.kind === "tag" && ids.includes(src.tag)) st.setSource({ kind: "all" });
  if (src.kind === "multi" && src.tags.some((x) => ids.includes(x))) {
    const tags = src.tags.filter((x) => !ids.includes(x));
    if (!tags.length && !src.folders.length) st.setSource({ kind: "all" });
    else st.setSource({ ...src, tags });
  }
  const f = st.filters;
  if (f.tags.some((x) => ids.includes(x)) || f.tagsNot.some((x) => ids.includes(x)))
    st.setFilters({ tags: f.tags.filter((x) => !ids.includes(x)), tagsNot: f.tagsNot.filter((x) => !ids.includes(x)) });
}

/**
 * Merge tags into one: items with any of `from` get `into` instead; `from` are deleted. The
 * kept tag takes the others' color, note, group and cover when it has none.
 */
export async function mergeTags(from: string[], into: string, label = "merge tags") {
  const st = useStore.getState();
  from = from.filter((x) => x !== into);
  if (!from.length) return;
  await undoGroup(label, async () => {
    const affected = st.items.filter((i) => i.tags.some((x) => from.includes(x)));
    const add = affected.filter((i) => !i.tags.includes(into)).map((i) => i.id);
    if (add.length) await useStore.getState().change(add, `tag:${into}`, true);
    for (const f of from) {
      const ids = affected.filter((i) => i.tags.includes(f)).map((i) => i.id);
      if (ids.length) await useStore.getState().change(ids, `tag:${f}`, false);
    }
    const keep = tagById(into);
    const redo: Change[] = [];
    const undo: Change[] = [];
    for (const field of ["color", "note", "group", "cover", "coverPos"] as const) {
      if (prevOf(keep, field)) continue;
      const donor = from.map((x) => tagById(x)).find((x) => x && prevOf(x, field));
      if (donor) {
        redo.push({ x: "tag", e: into, f: field, v: prevOf(donor, field) });
        undo.push({ x: "tag", e: into, f: field, v: null });
      }
    }
    if (!keep?.fav && from.some((x) => tagById(x)?.fav)) {
      redo.push({ x: "tag", e: into, f: "fav", v: true });
      undo.push({ x: "tag", e: into, f: "fav", v: false });
    }
    if (!keep?.keep) {
      redo.push({ x: "tag", e: into, f: "live", v: true });
      undo.push({ x: "tag", e: into, f: "live", v: false });
    }
    for (const f of from) {
      redo.push({ x: "tag", e: f, f: "deleted", v: true });
      undo.push({ x: "tag", e: f, f: "deleted", v: false });
    }
    await send(label, redo, undo);
  });
  await useStore.getState().reload();
  const src = useStore.getState().source;
  if (src.kind === "tag" && from.includes(src.tag)) useStore.getState().setSource({ kind: "tag", tag: into });
  else leaveDeleted(from);
  if (label === "merge tags") st.toast(tn(from.length + 1, "Merged 1 tag", "Merged {n} tags into “{tag}”", { tag: tagName(into) }), "ok");
}

/** Ask which tag to merge these into (by name; a new name makes a new tag). */
export function promptMerge(ids: string[]) {
  const names = ids.map(tagName);
  useUi.getState().askText(
    ids.length === 1 ? t("Merge “{tag}” with…", { tag: names[0] }) : t("Merge {n} tags into…", { n: ids.length }),
    "",
    t("Merge"),
    async (name) => {
      const target = await ensureTag(name);
      if (target) await mergeTags(ids, target);
    },
    () => useStore.getState().tags.filter((x) => !ids.includes(x.id)).map((x) => x.name),
  );
}

let merging = false;
/** Tags of the same name (made on two computers at once) become one. True when some were merged. */
export async function autoMergeTags(): Promise<boolean> {
  if (merging) return false;
  const byName = new Map<string, string[]>();
  for (const tag of useStore.getState().tags) {
    const k = tag.name.trim();
    byName.set(k, [...(byName.get(k) ?? []), tag.id]);
  }
  const groups = [...byName.values()].filter((g) => g.length > 1);
  if (!groups.length) return false;
  merging = true;
  try {
    await withoutHistory(async () => {
      for (const g of groups) {
        const [keep, ...rest] = [...g].sort();
        await mergeTags(rest, keep, "auto merge");
      }
    });
  } catch (e) {
    console.warn("tag merge failed", e);
  } finally {
    merging = false;
  }
  return true;
}

// ----- groups ----------------------------------------------------------------------

async function changeGroup(id: string, field: GroupField, value: unknown, label: string) {
  const g = useStore.getState().tagGroups.find((x) => x.id === id);
  const prev = field === "deleted" ? false : ((g as unknown as Record<string, unknown> | undefined)?.[field] ?? null);
  await send(label, [{ x: "tgroup", e: id, f: field, v: value }], [{ x: "tgroup", e: id, f: field, v: prev }]);
}

/** Ask for a name and make a group; `tags` go into it. */
export function newTagGroup(tags: string[] = []) {
  useUi.getState().askText(t("New tag group"), "", t("Create"), async (name) => {
    const clean = name.trim();
    if (!clean) return;
    const id = newTagId();
    const order = Math.max(0, ...useStore.getState().tagGroups.map((g) => g.order ?? 0)) + 1;
    await undoGroup("new tag group", async () => {
      await send(
        "new tag group",
        [
          { x: "tgroup", e: id, f: "name", v: clean },
          { x: "tgroup", e: id, f: "order", v: order },
          { x: "tgroup", e: id, f: "deleted", v: false },
        ],
        [{ x: "tgroup", e: id, f: "deleted", v: true }],
      );
      if (tags.length) await changeTags(tags, "group", id);
    });
    useStore.getState().toggleExpanded(`tg:${id}`, true);
  });
}

export function renameTagGroup(id: string) {
  const g = useStore.getState().tagGroups.find((x) => x.id === id);
  if (!g) return;
  useUi.getState().askText(t("Rename group"), g.name, t("Rename"), async (name) => {
    const clean = name.trim();
    if (clean && clean !== g.name) await changeGroup(id, "name", clean, "rename tag group");
  });
}

export const setTagGroupColor = (id: string, color: string | null) => changeGroup(id, "color", color, "tag group color");

/** Delete a group: its tags stay, outside any group. */
export async function deleteTagGroup(id: string) {
  const st = useStore.getState();
  const g = st.tagGroups.find((x) => x.id === id);
  if (!g) return;
  const ok = await ask(t("Delete the group “{name}”? Its tags stay, outside any group.", { name: g.name }), {
    title: t("Delete group"),
    kind: "warning",
    okLabel: t("Delete"),
    cancelLabel: t("Cancel"),
  });
  if (!ok) return;
  await undoGroup("delete tag group", async () => {
    const members = st.tags.filter((x) => x.group === id).map((x) => x.id);
    if (members.length) await changeTags(members, "group", null);
    await changeGroup(id, "deleted", true, "delete tag group");
  });
}

/** Move a group up or down one place. */
export async function moveTagGroup(id: string, dir: -1 | 1) {
  const list = sortGroups(useStore.getState().tagGroups);
  const i = list.findIndex((g) => g.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  // Give everyone a clean order first (older groups may share a number).
  const order = list.map((g) => g.id);
  [order[i], order[j]] = [order[j], order[i]];
  const redo: Change[] = [];
  const undo: Change[] = [];
  order.forEach((gid, k) => {
    const g = list.find((x) => x.id === gid)!;
    if (g.order !== k + 1) {
      redo.push({ x: "tgroup", e: gid, f: "order", v: k + 1 });
      undo.push({ x: "tgroup", e: gid, f: "order", v: g.order });
    }
  });
  await send("move tag group", redo, undo);
}

/** Put tags in a group (null: out of any group). */
export const setTagsGroup = (ids: string[], group: string | null) => changeTags(ids, "group", group);
