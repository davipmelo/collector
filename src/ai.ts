// The local AI on the app's side (the model itself runs in Rust: see src-tauri/src/ai.rs).
//
// It is used by Tagging, in the left panel: pick a tag and the gallery shows every item that
// doesn't have it yet, from the most likely to fit to the least, judged by the tag's name, its
// description (written in Manage Tags or the right panel) and the items that already have it.
// The user marks the right ones and adds the tag, or marks the wrong ones as not fitting (never
// suggested for that tag again). Nothing is tagged without the user saying so.
//
// The model (about 400 MB) is downloaded once, from Tagging, and works offline. Pictures are
// analyzed in the background as they come in; the results stay on this computer.

import { create } from "zustand";
import { listen } from "@tauri-apps/api/event";
import { api, errorText, type AiStatus } from "./api";
import { useStore } from "./store";
import { tagById, tagName } from "./tags";
import { t, tn } from "./i18n";

interface Rank {
  tag: string;
  /** What the ranking was made from (name, description, how many examples and turned down). */
  key: string;
  /** Item ids, most likely to fit first. */
  order: string[];
  /** Each item's chance of fitting the tag, 0–1 (shown on its tile). */
  scores: Map<string, number>;
}

interface AiState {
  status: AiStatus | null;
  /** Analyzing pictures now: how many done of how many. */
  indexing: { done: number; total: number } | null;
  rank: Rank | null;
  /** A ranking is being made. */
  ranking: boolean;
  /** Tagging shows every picture without the tag, the ones with little chance too. */
  showAll: boolean;

  refresh(): Promise<void>;
  install(): Promise<void>;
  cancelInstall(): Promise<void>;
  /** Analyze the pictures that have no embedding yet. */
  index(): Promise<void>;
  /** Make the ranking for the tag open in Tagging (again, if what it's made from changed). */
  loadRank(force?: boolean): Promise<void>;
}

/** Tagging's gallery, for going back to its top (set by the gallery while it is shown). */
export const taggingView: { toTop: (() => void) | null } = { toTop: null };
/** After Add or Doesn't fit: the next ranking starts the list again from the top. */
let topAfterRank = false;

let indexing = false;
let rankRun = 0;
let rankTimer: number | undefined;

function taggingTag(): string | null {
  const src = useStore.getState().source;
  return src.kind === "tagging" ? src.tag : null;
}

/** What a tag's ranking depends on: when it changes, the ranking is made again. */
function rankKey(tag: string): string {
  const items = useStore.getState().items;
  let has = 0,
    not = 0;
  for (const it of items) {
    if (it.deletedAt !== null) continue;
    if (it.tags.includes(tag)) has++;
    if (it.notTags?.includes(tag)) not++;
  }
  return JSON.stringify([tag, tagName(tag), tagById(tag)?.note ?? "", has, not]);
}

export const useAi = create<AiState>((set, get) => ({
  status: null,
  indexing: null,
  rank: null,
  ranking: false,
  showAll: false,

  async refresh() {
    try {
      set({ status: await api.aiStatus() });
    } catch (e) {
      console.warn("ai status", e);
    }
  },

  async install() {
    try {
      const st = get().status;
      set({ status: st ? { ...st, download: { done: 0, total: st.size } } : st });
      await api.aiInstall();
      await get().refresh();
      useStore.getState().toast(t("The AI is ready. Your pictures are being analyzed in the background."), "ok");
      get().index();
    } catch (e) {
      const msg = errorText(e);
      if (!msg.includes("cancelled")) useStore.getState().toast(t("Could not download the AI: {e}", { e: msg }), "error");
      await get().refresh();
    }
  },

  async cancelInstall() {
    await api.aiCancelInstall();
  },

  async index() {
    if (indexing || !get().status?.installed) return;
    indexing = true;
    try {
      const st = await api.aiStatus();
      set({ status: st });
      if (st.indexed < st.total) {
        set({ indexing: { done: st.indexed, total: st.total } });
        await api.aiIndex();
      }
    } catch (e) {
      console.warn("ai index", e);
    } finally {
      indexing = false;
      set({ indexing: null });
      await get().refresh();
      // New pictures were analyzed: the open tag's list may now hold more.
      get().loadRank(true);
    }
  },

  async loadRank(force = false) {
    const tag = taggingTag();
    if (!tag || !get().status?.installed) return;
    const key = rankKey(tag);
    const cur = get().rank;
    if (!force && cur?.tag === tag && cur.key === key) return;
    const run = ++rankRun;
    set({ ranking: true, ...(cur?.tag === tag ? {} : { rank: null }) });
    try {
      const r = await api.aiRankTag(tag, tagName(tag), tagById(tag)?.note?.trim() || null);
      if (run !== rankRun) return;
      set({ rank: { tag, key, order: r.map((x) => x[0]), scores: new Map(r) } });
      // The new order puts the next best pictures first: show them, once it is drawn.
      if (topAfterRank) {
        topAfterRank = false;
        requestAnimationFrame(() => taggingView.toTop?.());
      }
    } catch (e) {
      if (run === rankRun) useStore.getState().toast(errorText(e), "error");
    } finally {
      if (run === rankRun) set({ ranking: false });
    }
  },
}));

/** Make the ranking again a little later (after a few more items were tagged or turned down). */
export function scheduleRank(delay = 700) {
  clearTimeout(rankTimer);
  rankTimer = window.setTimeout(() => useAi.getState().loadRank(), delay);
}

/** Tagging: put the open tag on `ids`. They leave the list (they have it now). */
export async function acceptForTag(ids: string[]) {
  const tag = taggingTag();
  if (!tag || !ids.length) return;
  const st = useStore.getState();
  await st.change(ids, `tag:${tag}`, true);
  st.select([], null, null);
  st.toast(tn(ids.length, "Added “{tag}” to 1 item", "Added “{tag}” to {n} items", { tag: tagName(tag) }), "ok");
  topAfterRank = true;
  scheduleRank();
}

/** Tagging: the open tag doesn't fit `ids`; they leave the list and are not suggested for it again. */
export async function rejectForTag(ids: string[]) {
  const tag = taggingTag();
  if (!tag || !ids.length) return;
  const st = useStore.getState();
  await st.change(ids, `notTag:${tag}`, true);
  st.select([], null, null);
  st.toast(tn(ids.length, "1 item won't be suggested for “{tag}” again", "{n} items won't be suggested for “{tag}” again", { tag: tagName(tag) }), "ok");
  topAfterRank = true;
  scheduleRank();
}

/** Listens for the AI's progress and keeps it in step with the catalog; call once when the app starts. */
export function installAi(): () => void {
  const offs = [
    listen<{ done: number; total: number }>("ai-download", (e) =>
      useAi.setState((s) => ({ status: s.status ? { ...s.status, download: e.payload } : s.status })),
    ),
    listen<{ done: number; total: number }>("ai-progress", (e) => {
      useAi.setState({ indexing: e.payload });
      // The model is loaded by now: learn whether it runs on the graphics card.
      if (useAi.getState().status?.gpu == null) useAi.getState().refresh();
    }),
  ];
  // A catalog opened, or items came in: analyze what is new (if the AI is here).
  let lastLib: string | null = null;
  let lastCount = -1;
  let timer: number | undefined;
  const unsub = useStore.subscribe((s) => {
    const lib = s.lib?.id ?? null;
    const count = s.items.length;
    if (lib === lastLib && count === lastCount) return;
    const opened = lib !== lastLib;
    lastLib = lib;
    lastCount = count;
    if (!lib || !count) return;
    if (opened) useAi.setState({ rank: null });
    clearTimeout(timer);
    timer = window.setTimeout(async () => {
      await useAi.getState().refresh();
      const st = useAi.getState().status;
      if (st?.installed && st.indexed < st.total) useAi.getState().index();
    }, opened ? 1500 : 3000);
  });
  // Tagging opened on a tag (or its description changed, or items were tagged elsewhere).
  const unsubSrc = useStore.subscribe((s, prev) => {
    if (s.source.kind !== "tagging" || !s.source.tag) return;
    // Another tag: back to its likely pictures only.
    if (prev.source.kind !== "tagging" || prev.source.tag !== s.source.tag) useAi.setState({ showAll: false });
    if (s.source !== prev.source || s.tags !== prev.tags) useAi.getState().loadRank();
  });
  return () => {
    offs.forEach((p) => p.then((f) => f()));
    unsub();
    unsubSrc();
    clearTimeout(timer);
  };
}
