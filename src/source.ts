// Which items belong to the place open in the left panel (All Items, a folder, a smart bin…),
// before the filter bar. The gallery and the filter bar's tag menu share it, so the menu only
// offers tags that the place actually has.

import { useMemo } from "react";
import type { Folder, Item } from "./api";
import { binMatcher, folderTree, parseRules } from "./bins";
import { inSource } from "./filter";
import { batchOf } from "./batches";
import { useStore } from "./store";

/** A folder and all its subfolders, any depth. */
export function subtree(root: string, folders: Folder[]): Set<string> {
  const kids = new Map<string, string[]>();
  for (const f of folders) if (f.parent) kids.set(f.parent, [...(kids.get(f.parent) ?? []), f.id]);
  const out = new Set<string>();
  const stack = [root];
  while (stack.length) {
    const id = stack.pop()!;
    if (out.has(id)) continue;
    out.add(id);
    stack.push(...(kids.get(id) ?? []));
  }
  return out;
}

/** A test for "is this item in the open place". */
export function useInSource(): (it: Item) => boolean {
  const source = useStore((s) => s.source);
  const groups = useStore((s) => s.similarGroups);
  const withSubfolders = useStore((s) => s.prefs.includeSubfolders);
  const folders = useStore((s) => s.folders);
  const bins = useStore((s) => s.bins);
  const items = useStore((s) => (s.source.kind === "batch" ? s.items : null));
  return useMemo(() => {
    const now = Date.now();
    if (source.kind === "batch") {
      const key = source.key;
      return (it) => it.deletedAt === null && !!items && batchOf(items, it.id) === key;
    }
    if (source.kind === "similar") {
      const ids = new Set((groups ?? []).flat());
      return (it) => it.deletedAt === null && ids.has(it.id);
    }
    if (source.kind === "bin") {
      const bin = bins.find((b) => b.id === source.id);
      return bin ? binMatcher(parseRules(bin.rules), folderTree(folders)) : () => false;
    }
    // A folder can also show everything in its subfolders (any depth); each item still appears once.
    if (source.kind === "folder" && withSubfolders) {
      const tree = subtree(source.id, folders);
      return (it) => it.deletedAt === null && it.folders.some((f) => tree.has(f));
    }
    // Several folders and tags: with subfolders shown, each folder counts with everything under it.
    if (source.kind === "multi" && withSubfolders && source.folders.length) {
      const trees = source.folders.map((id) => subtree(id, folders));
      return (it) => {
        if (it.deletedAt !== null) return false;
        const tests = [...trees.map((tr) => it.folders.some((f) => tr.has(f))), ...source.tags.map((tag) => it.tags.includes(tag))];
        return source.mode === "all" ? tests.every(Boolean) : tests.some(Boolean);
      };
    }
    return (it) => inSource(it, source, null, now);
  }, [source, groups, withSubfolders, folders, bins, items]);
}
