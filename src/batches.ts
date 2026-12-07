// Imports: the items that came into the catalog together. Since 0.4.1 every import (a drop, a
// paste, a folder, a link…) gives its items one batch id. Items added before that have none, so
// they are grouped by time instead: items added within a few minutes of each other are one import.

import type { Item, Kind } from "./api";
import { locale, t } from "./i18n";

/** Items without a batch id closer than this in time count as one import. */
const GAP_MS = 3 * 60 * 1000;

export interface Batch {
  /** The batch id, or "t:<time of its first item>" for imports before 0.4.1. */
  key: string;
  /** When its first and last items came in. */
  start: number;
  end: number;
  ids: string[];
  /** How many of each type it brought. */
  kinds: Partial<Record<Kind, number>>;
  /** The folder it went into, when every item is in the same one. */
  folder: string | null;
}

let memo: { items: Item[]; byItem: Map<string, string>; list: Batch[] } | null = null;

function build(items: Item[]) {
  if (memo?.items === items) return memo;
  const byItem = new Map<string, string>();
  const groups = new Map<string, Item[]>();
  const add = (key: string, it: Item) => {
    byItem.set(it.id, key);
    const g = groups.get(key);
    if (g) g.push(it);
    else groups.set(key, [it]);
  };
  const loose: Item[] = [];
  for (const it of items) {
    if (it.deletedAt !== null) continue;
    if (it.batch) add(it.batch, it);
    else loose.push(it);
  }
  loose.sort((a, b) => a.importedAt - b.importedAt);
  let key = "";
  let last = -Infinity;
  for (const it of loose) {
    if (it.importedAt - last > GAP_MS) key = `t:${it.importedAt}`;
    last = it.importedAt;
    add(key, it);
  }
  const list: Batch[] = [];
  for (const [k, its] of groups) {
    const kinds: Partial<Record<Kind, number>> = {};
    let start = Infinity,
      end = -Infinity;
    for (const it of its) {
      kinds[it.kind] = (kinds[it.kind] ?? 0) + 1;
      start = Math.min(start, it.importedAt);
      end = Math.max(end, it.importedAt);
    }
    const f0 = its[0].folders;
    const folder = f0.length === 1 && its.every((it) => it.folders.length === 1 && it.folders[0] === f0[0]) ? f0[0] : null;
    list.push({ key: k, start, end, ids: its.map((it) => it.id), kinds, folder });
  }
  list.sort((a, b) => b.start - a.start);
  memo = { items, byItem, list };
  return memo;
}

/** Every import, newest first (items in Trash left out). */
export function importBatches(items: Item[]): Batch[] {
  return build(items).list;
}

/** The import an item came in with. */
export function batchOf(items: Item[], id: string): string | undefined {
  return build(items).byItem.get(id);
}

/** "Today 14:32", "Yesterday 09:10", "12 Mar 14:32", or with the year when it isn't this one. */
export function batchWhen(ms: number) {
  const d = new Date(ms);
  const time = d.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  if (ms >= day.getTime()) return t("Today {time}", { time });
  if (ms >= day.getTime() - 86400000) return t("Yesterday {time}", { time });
  const opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };
  if (d.getFullYear() !== day.getFullYear()) opts.year = "numeric";
  return `${d.toLocaleDateString(locale(), opts)} ${time}`;
}

/** The title of an import, for the top of the gallery. */
export function batchTitle(key: string) {
  const b = memo?.list.find((x) => x.key === key);
  return b ? t("Import of {when}", { when: batchWhen(b.start) }) : t("Import");
}
