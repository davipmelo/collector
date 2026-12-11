// Undo and redo (⌘Z / ⇧⌘Z on macOS, Ctrl+Z / Ctrl+Y on Windows).
//
// Every change the app makes is a list of field changes (see api.applyChanges). Before making
// one, the store records the values it replaces; undoing applies those back as new changes, so
// an undo is synced to the other computers like any other edit. Permanently deleting items and
// emptying the Trash cannot be undone (they ask first).

import { api, errorText, type Change } from "./api";
import { useStore } from "./store";
import { t } from "./i18n";
import { tagName } from "./tags";

interface Step {
  label: string;
  undo: Change[];
  redo: Change[];
}

const LIMIT = 100;
let undoStack: Step[] = [];
let redoStack: Step[] = [];
/** Steps recorded while a group is open become one step. */
let group: Step | null = null;
let groupDepth = 0;
let quiet = 0;

/** Remember a change: `undo` puts things back as they were, `redo` makes the change again. */
export function record(label: string, undo: Change[], redo: Change[]) {
  if (quiet || (!undo.length && !redo.length)) return;
  if (group) {
    // Undone in reverse order of recording.
    group.undo = [...undo, ...group.undo];
    group.redo = [...group.redo, ...redo];
    return;
  }
  undoStack.push({ label, undo, redo });
  if (undoStack.length > LIMIT) undoStack.shift();
  redoStack = [];
}

/** Run several changes as one undo step. */
export async function undoGroup<T>(label: string, fn: () => Promise<T>): Promise<T> {
  if (groupDepth++ === 0) group = { label, undo: [], redo: [] };
  try {
    return await fn();
  } finally {
    if (--groupDepth === 0) {
      const g = group!;
      group = null;
      if (g.undo.length || g.redo.length) {
        undoStack.push(g);
        if (undoStack.length > LIMIT) undoStack.shift();
        redoStack = [];
      }
    }
  }
}

/** Changes made by the app itself (not the user) that should not be undoable. */
export async function withoutHistory<T>(fn: () => Promise<T>): Promise<T> {
  quiet++;
  try {
    return await fn();
  } finally {
    quiet--;
  }
}

export function clearHistory() {
  undoStack = [];
  redoStack = [];
}

async function apply(changes: Change[]) {
  await api.applyChanges(changes);
  await useStore.getState().reload();
}

export async function undo() {
  const step = undoStack.pop();
  const st = useStore.getState();
  if (!step) return st.toast(t("Nothing to undo"), "info");
  try {
    await apply(step.undo);
    redoStack.push(step);
    st.toast(t("Undo: {what}", { what: t(step.label) }), "info");
  } catch (e) {
    st.toast(errorText(e), "error");
  }
}

export async function redo() {
  const step = redoStack.pop();
  const st = useStore.getState();
  if (!step) return st.toast(t("Nothing to redo"), "info");
  try {
    await apply(step.redo);
    undoStack.push(step);
    st.toast(t("Redo: {what}", { what: t(step.label) }), "info");
  } catch (e) {
    st.toast(errorText(e), "error");
  }
}

/** Short name of an item change, for the "Undo: …" message. */
export function changeLabel(field: string, value: unknown, n: number): string {
  // Translated here (the label is shown as it is; t() on a translated text leaves it alone).
  const what = n > 1 ? t(" ({n} items)", { n }) : "";
  if (field.startsWith("tag:")) {
    const tag = tagName(field.slice(4));
    return (value ? t("add tag “{tag}”", { tag }) : t("remove tag “{tag}”", { tag })) + what;
  }
  if (field.startsWith("folder:")) {
    const f = useStore.getState().folders.find((x) => x.id === field.slice(7));
    const name = f?.name ?? t("folder");
    return (value ? t("add to “{name}”", { name }) : t("remove from “{name}”", { name })) + what;
  }
  if (field.startsWith("notTag:")) {
    const tag = tagName(field.slice(7));
    return (value ? t("mark as not fitting “{tag}”", { tag }) : t("unmark as not fitting “{tag}”", { tag })) + what;
  }
  if (field.startsWith("pin:")) return t(value === null ? "unpin" : "pin to the top") + what;
  const names: Record<string, string> = {
    rating: "rating",
    flag: value === 1 ? "add to favorites" : "remove from favorites",
    label: "color label",
    name: "rename",
    note: "note",
    sourceUrl: "source link",
    text: "edit text",
    createdAt: "date",
    deletedAt: value ? "move to Trash" : "restore",
  };
  return t(names[field] ?? field) + what;
}
