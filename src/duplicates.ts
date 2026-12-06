// Possible Duplicates: keep one item of a group, or say the group is not duplicates.

import { api, errorText, type Change, type Item } from "./api";
import { record, undoGroup } from "./history";
import { dims } from "./filter";
import { useStore } from "./store";
import { t, tn } from "./i18n";

/** A black-and-white picture (no color at all), when its colors are known. */
export function isMono(it: Item): boolean {
  const ch = it.media?.chroma;
  return typeof ch === "number" && ch < 2;
}

/** Copies in black and white of a group that also has color ones: worth pointing out. */
export function monoCopies(items: Item[]): Set<string> {
  const mono = items.filter(isMono);
  return mono.length && mono.length < items.length ? new Set(mono.map((i) => i.id)) : new Set();
}

/**
 * The item with the most pixels, then the biggest file: the one suggested to keep. When some
 * copies are black and white and others in color, only the color ones count: a black-and-white
 * copy has lost something, however large it is.
 */
export function bestOf(items: Item[]): Item | null {
  const mono = monoCopies(items);
  let best: Item | null = null;
  for (const it of items.filter((i) => !mono.has(i.id))) {
    if (!best) {
      best = it;
      continue;
    }
    const [w, h] = dims(it);
    const [bw, bh] = dims(best);
    if (w * h > bw * bh || (w * h === bw * bh && it.size > best.size)) best = it;
  }
  return best;
}

function dropGroup(group: string[]) {
  const key = new Set(group);
  useStore.setState((s) => ({
    similarGroups: s.similarGroups?.filter((g) => !g.some((id) => key.has(id))) ?? null,
  }));
}

/**
 * Keep `keepId` and move the rest of the group to Trash. The kept item takes over what the
 * others had: their tags and folders, the highest rating, their notes, and the source link,
 * favorite mark and color label if it has none.
 */
export async function keepOne(group: Item[], keepId: string) {
  return undoGroup("keep one of the duplicates", () => keepOneNow(group, keepId));
}

async function keepOneNow(group: Item[], keepId: string) {
  const st = useStore.getState();
  const keep = group.find((i) => i.id === keepId);
  if (!keep) return;
  const others = group.filter((i) => i.id !== keepId);
  const ids = [keepId];
  const tags = new Set(keep.tags);
  const folders = new Set(keep.folders);
  for (const o of others) {
    for (const t of o.tags) if (!tags.has(t)) (tags.add(t), await st.change(ids, `tag:${t}`, true));
    for (const f of o.folders) if (!folders.has(f)) (folders.add(f), await st.change(ids, `folder:${f}`, true));
  }
  const rating = Math.max(keep.rating, ...others.map((o) => o.rating));
  if (rating !== keep.rating) await st.change(ids, "rating", rating);
  const notes = [keep.note, ...others.map((o) => o.note)].map((n) => n?.trim()).filter((n): n is string => !!n);
  const note = [...new Set(notes)].join("\n\n");
  if (note && note !== (keep.note ?? "").trim()) await st.change(ids, "note", note);
  const pick = <T,>(own: T | null, f: (o: Item) => T | null) => (own ? null : (others.map(f).find((v) => !!v) ?? null));
  const url = pick(keep.sourceUrl, (o) => o.sourceUrl);
  if (url) await st.change(ids, "sourceUrl", url);
  const label = pick(keep.label, (o) => o.label);
  if (label) await st.change(ids, "label", label);
  // Keep the favorite mark if any copy had it.
  const flag = keep.flag !== 1 && others.some((o) => o.flag === 1) ? 1 : 0;
  if (flag) await st.change(ids, "flag", flag);

  await st.change(
    others.map((o) => o.id),
    "deletedAt",
    Date.now(),
  );
  dropGroup(group.map((i) => i.id));
  st.toast(tn(others.length, "Kept 1, moved 1 to Trash. Tags, folders and notes were kept.", "Kept 1, moved {n} to Trash. Tags, folders and notes were kept."), "ok");
}

/** Remember that these items are not duplicates, so the group is not suggested again. */
export async function notDuplicates(group: Item[]) {
  const ids = group.map((i) => i.id).sort();
  const changes: Change[] = [];
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) changes.push({ x: "pair", e: `${ids[i]}|${ids[j]}`, f: "notDup", v: true });
  try {
    await api.applyChanges(changes);
    record(
      "not duplicates",
      changes.map((c) => ({ ...c, v: false })),
      changes,
    );
    dropGroup(ids);
    useStore.getState().toast(t("Marked as not duplicates. They won't be suggested again."), "ok");
  } catch (e) {
    useStore.getState().toast(errorText(e), "error");
  }
}
