// Auto-update: checks GitHub Releases at startup and every hour. When a new
// version exists, a prompt offers to install it and restart.

import { create } from "zustand";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { errorText } from "./api";

const FIRST_CHECK_MS = 5_000;
const EVERY_MS = 60 * 60 * 1000;

interface UpdateState {
  update: Update | null;
  /** The user chose "Later" for this version: don't ask again this session. */
  dismissed: string | null;
  phase: "idle" | "checking" | "downloading" | "installing" | "error";
  downloaded: number;
  total: number;
  error: string | null;
  lastChecked: number | null;
  checkNow(manual?: boolean): Promise<"update" | "none" | "error">;
  install(): Promise<void>;
  later(): void;
}

export const useUpdate = create<UpdateState>((set, get) => ({
  update: null,
  dismissed: null,
  phase: "idle",
  downloaded: 0,
  total: 0,
  error: null,
  lastChecked: null,

  async checkNow(manual = false) {
    if (get().phase === "downloading" || get().phase === "installing") return "update";
    set({ phase: "checking", error: null });
    try {
      const update = await check({ timeout: 30_000 });
      set({ phase: "idle", lastChecked: Date.now() });
      if (!update) return "none";
      // A manual check always shows the prompt, even after "Later".
      set({ update, dismissed: manual ? null : get().dismissed });
      return "update";
    } catch (e) {
      set({ phase: manual ? "error" : "idle", error: errorText(e), lastChecked: Date.now() });
      if (!manual) console.warn("update check failed", e);
      return "error";
    }
  },

  async install() {
    const u = get().update;
    if (!u) return;
    set({ phase: "downloading", downloaded: 0, total: 0, error: null });
    try {
      await u.downloadAndInstall((ev) => {
        if (ev.event === "Started") set({ total: ev.data.contentLength ?? 0 });
        else if (ev.event === "Progress") set((s) => ({ downloaded: s.downloaded + ev.data.chunkLength }));
        else if (ev.event === "Finished") set({ phase: "installing" });
      });
      await relaunch();
    } catch (e) {
      set({ phase: "error", error: errorText(e) });
    }
  },

  later() {
    set({ dismissed: get().update?.version ?? null });
  },
}));

/** Start checking for updates. Returns a function that stops the checks. */
export function startUpdateChecks(): () => void {
  if (import.meta.env.DEV) return () => {};
  const first = setTimeout(() => useUpdate.getState().checkNow(), FIRST_CHECK_MS);
  const every = setInterval(() => useUpdate.getState().checkNow(), EVERY_MS);
  // Also check when the window comes back after a long time away.
  const onFocus = () => {
    const last = useUpdate.getState().lastChecked ?? 0;
    if (Date.now() - last > EVERY_MS) useUpdate.getState().checkNow();
  };
  window.addEventListener("focus", onFocus);
  return () => {
    clearTimeout(first);
    clearInterval(every);
    window.removeEventListener("focus", onFocus);
  };
}
