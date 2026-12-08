// Tags as things of their own (0.4.0). An item keeps a tag's id ("tag:<id>"); the tag keeps its
// name, color, favorite mark, note, group and cover. Tags made before 0.4.0 have their old name as
// id, so items didn't need to change. Renaming a tag only changes its name.
//
// This module has no actions that ask the user anything (see tagActions.ts): the store and the
// filters use it, so it must not import them back.

import { useMemo } from "react";
import type { Item, Tag, TagGroup } from "./api";
import { FOLDER_COLORS } from "./folderColor";
import { batchOf } from "./batches";

let byId = new Map<string, Tag>();
let byName = new Map<string, Tag>();

/** Called by the store whenever the tag list changes. */
export function setTagIndex(tags: Tag[]) {
  byId = new Map(tags.map((t) => [t.id, t]));
  byName = new Map();
  // The first (oldest id when names collide) wins; collisions are merged on load anyway.
  for (const t of [...tags].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const k = t.name.trim().toLowerCase();
    if (!byName.has(k)) byName.set(k, t);
  }
}

export const tagById = (id: string): Tag | undefined => byId.get(id);

/** A tag's name (its id when it is unknown, as for tags of an older version). */
export const tagName = (id: string): string => byId.get(id)?.name ?? id;

/** The tag with this name (any case), if there is one. */
export const tagByName = (name: string): Tag | undefined => byName.get(name.trim().toLowerCase());

/** A tag's color as a hex value, or null. */
export function tagHex(id: string): string | null {
  const c = byId.get(id)?.color;
  if (!c) return null;
  return FOLDER_COLORS.find((x) => x.key === c)?.hex ?? (/^#[0-9a-f]{6}$/i.test(c) ? c : null);
}

/** A new tag id: 32 hex digits, like the other ids. */
export function newTagId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

/** How many items (not in the Trash) have each tag. */
export function tagCounts(items: Item[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const it of items) if (it.deletedAt === null) for (const t of it.tags) m.set(t, (m.get(t) ?? 0) + 1);
  return m;
}

export function useTagCounts(items: Item[]): Map<string, number> {
  return useMemo(() => tagCounts(items), [items]);
}

export type TagSort = "name" | "count";

/**
 * Tags in the order every tag list uses: by name or by how many items have them (most first),
 * and the favorites first when that is on. `count` gives each tag's number.
 */
export function sortTagIds(ids: string[], count: (id: string) => number, by: TagSort, favFirst: boolean): string[] {
  const name = (id: string) => tagName(id);
  return [...ids].sort((a, b) => {
    if (favFirst) {
      const fa = byId.get(a)?.fav ? 1 : 0,
        fb = byId.get(b)?.fav ? 1 : 0;
      if (fa !== fb) return fb - fa;
    }
    if (by === "count") {
      const d = count(b) - count(a);
      if (d) return d;
    }
    return name(a).localeCompare(name(b), undefined, { sensitivity: "base", numeric: true });
  });
}

/** Groups in their order. */
export function sortGroups(groups: TagGroup[]): TagGroup[] {
  return [...groups].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name));
}

/** Tags that should be listed: those kept on their own and those some item has. */
export function listedTagIds(tags: Tag[], counts: Map<string, number>): string[] {
  const out = new Set<string>();
  for (const t of tags) if (t.keep || (counts.get(t.id) ?? 0) > 0) out.add(t.id);
  for (const id of counts.keys()) out.add(id);
  return [...out];
}

// ----- recent tags (this computer) ---------------------------------------------

const RECENT_KEY = "collector.recentTags";
const RECENT_MAX = 12;

export function recentTags(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string" && byId.has(x)) : [];
  } catch {
    return [];
  }
}

export function noteRecentTag(id: string) {
  const list = [id, ...recentTags().filter((x) => x !== id)].slice(0, RECENT_MAX);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list));
}

// ----- suggestions ---------------------------------------------------------------

/** Hamming distance between two 64-bit hex hashes. */
function phashDistance(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < 16; i += 8) {
    let x = (parseInt(a.slice(i, i + 8), 16) ^ parseInt(b.slice(i, i + 8), 16)) >>> 0;
    while (x) {
      x &= x - 1;
      d++;
    }
  }
  return d;
}

/** Lowercase, no accents, words split on anything that is not a letter or digit. */
function words(s: string): string {
  return ` ${s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
}

function hostOf(url: string | null): string | null {
  if (!url || !/^https?:/i.test(url)) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/**
 * Tags to suggest for some items, best first. Each clue gives every tag a share between 0 and 1,
 * and the shares add up with a weight per clue:
 * - items with tags like theirs (weighted by how rare each shared tag is, so a combination like
 *   Moda + Camiseta counts more than a tag half the catalog has): their other tags;
 * - the import they came in with, their folders and the site they came from: how many of the
 *   other items there have each tag (a batch of Doré drawings says "Doré" loudly; a mixed batch
 *   says little);
 * - a tag's name in the file name or the link ("simon-stalenhag-04.jpg");
 * - pictures that look alike (close perceptual hashes).
 * Tags most of the catalog has are held back a little, so they do not crowd out the useful ones.
 */
export function suggestTags(targets: Item[], all: Item[], limit = 8): string[] {
  if (!targets.length) return [];
  const have = new Set(targets.flatMap((i) => i.tags));
  const ids = new Set(targets.map((i) => i.id));
  const live = all.filter((it) => it.deletedAt === null);
  const N = Math.max(1, live.length);
  const count = new Map<string, number>();
  for (const it of live) for (const t of it.tags) count.set(t, (count.get(t) ?? 0) + 1);
  const idf = (t: string) => Math.log(1 + N / (count.get(t) ?? 1));

  const score = new Map<string, number>();
  const add = (t: string, s: number) => {
    if (s > 0 && !have.has(t) && byId.has(t)) score.set(t, (score.get(t) ?? 0) + s);
  };

  // 1. Items tagged like these: their other tags, by how alike they are.
  if (have.size) {
    let haveW = 0;
    for (const t of have) haveW += idf(t);
    const near: { it: Item; sim: number }[] = [];
    for (const it of live) {
      if (ids.has(it.id) || !it.tags.length) continue;
      let shared = 0,
        other = 0;
      for (const t of it.tags) have.has(t) ? (shared += idf(t)) : (other += idf(t));
      if (!shared || !other) continue;
      near.push({ it, sim: shared / (haveW + other) });
    }
    near.sort((a, b) => b.sim - a.sim);
    const top = near.slice(0, 40);
    const total = top.reduce((n, x) => n + x.sim, 0);
    const vote = new Map<string, number>();
    for (const { it, sim } of top) for (const t of it.tags) if (!have.has(t)) vote.set(t, (vote.get(t) ?? 0) + sim);
    if (total) for (const [t, v] of vote) add(t, (v / total) * 2);
  }

  // 2. Where they came from: their import, folders and site. Each place gives the share of its
  // other items with each tag; with many targets, it is their average.
  const batchOfIt = (it: Item) => batchOf(all, it.id);
  const places = (it: Item): string[] => {
    const out: string[] = [];
    const b = batchOfIt(it);
    if (b) out.push(`b:${b}`);
    for (const f of it.folders) out.push(`f:${f}`);
    const h = hostOf(it.sourceUrl);
    if (h) out.push(`s:${h}`);
    return out;
  };
  const wanted = new Set(targets.flatMap(places));
  if (wanted.size) {
    const size = new Map<string, number>();
    const tagsIn = new Map<string, Map<string, number>>();
    for (const it of live) {
      if (ids.has(it.id)) continue;
      for (const p of places(it)) {
        if (!wanted.has(p)) continue;
        size.set(p, (size.get(p) ?? 0) + 1);
        let m = tagsIn.get(p);
        if (!m) tagsIn.set(p, (m = new Map()));
        for (const t of it.tags) m.set(t, (m.get(t) ?? 0) + 1);
      }
    }
    const weight = (p: string) => (p[0] === "b" ? 1.5 : 1);
    const sum = new Map<string, number>();
    for (const it of targets)
      for (const p of places(it)) {
        const n = size.get(p) ?? 0;
        if (n < 2) continue;
        for (const [t, k] of tagsIn.get(p)!) sum.set(t, (sum.get(t) ?? 0) + (k / n) * weight(p));
      }
    for (const [t, v] of sum) add(t, v / targets.length);
  }

  // 3. A tag's name in the file name or the link.
  const text = targets.map((it) => words(`${it.name} ${it.sourceUrl ?? ""}`));
  for (const [id, tag] of byId) {
    if (have.has(id) || tag.name.length < 3) continue;
    const w = words(tag.name);
    const hits = text.filter((x) => x.includes(w)).length;
    if (hits) add(id, (hits / targets.length) * 2.5);
  }

  // 4. Pictures that look alike (their perceptual hashes are close).
  const hashes = targets.map((i) => i.media?.phash).filter((h): h is string => !!h && h.length === 16);
  if (hashes.length) {
    const near: { it: Item; d: number }[] = [];
    for (const it of live) {
      if (ids.has(it.id) || !it.tags.length) continue;
      const h = it.media?.phash;
      if (!h || h.length !== 16) continue;
      const d = Math.min(...hashes.map((x) => phashDistance(x, h)));
      if (d <= 12) near.push({ it, d });
    }
    near.sort((a, b) => a.d - b.d);
    const top = near.slice(0, 20);
    const total = top.reduce((n, x) => n + (13 - x.d), 0);
    if (total) for (const { it, d } of top) for (const t of it.tags) add(t, ((13 - d) / total) * 1.5);
  }

  return [...score.entries()]
    .map(([t, s]) => [t, s * (1 - 0.5 * ((count.get(t) ?? 0) / N))] as const)
    .filter(([, s]) => s >= 0.12)
    .sort((a, b) => b[1] - a[1] || tagName(a[0]).localeCompare(tagName(b[0])))
    .slice(0, limit)
    .map(([t]) => t);
}

/** Tags that go with a tag most often, with how many items have both. */
export function relatedTags(id: string, all: Item[], limit = 10): [string, number][] {
  const m = new Map<string, number>();
  for (const it of all) {
    if (it.deletedAt !== null || !it.tags.includes(id)) continue;
    for (const t of it.tags) if (t !== id && byId.has(t)) m.set(t, (m.get(t) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || tagName(a[0]).localeCompare(tagName(b[0]))).slice(0, limit);
}
