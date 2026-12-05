// Auto-update: checks GitHub Releases at startup and every hour. When a new
// version exists, a prompt offers to install it and restart.
//
// Safety net: before installing, the version being installed is remembered. If Collector
// starts again still on an older version, the install didn't take (the installer was
// blocked, cancelled or failed), so a card says so and offers the installer from GitHub.

import { create } from "zustand";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { getVersion } from "@tauri-apps/api/app";
import { errorText } from "./api";

const FIRST_CHECK_MS = 5_000;
const EVERY_MS = 60 * 60 * 1000;
const PENDING_KEY = "collector.pendingUpdate";
export const RELEASES_URL = "https://github.com/davipmelo/collector/releases/latest";

/** -1, 0 or 1 comparing two "x.y.z" versions. */
function compareVersions(a: string, b: string) {
  const pa = a.split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const pb = b.split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

interface UpdateState {
  update: Update | null;
  /** The user chose "Later" for this version: don't ask again this session. */
  dismissed: string | null;
  phase: "idle" | "checking" | "downloading" | "installing" | "error";
  downloaded: number;
  total: number;
  error: string | null;
  lastChecked: number | null;
  /** An update was installed but Collector still runs an older version: the version it tried. */
  stuck: string | null;
  dismissStuck(): void;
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
  stuck: null,

  dismissStuck() {
    localStorage.removeItem(PENDING_KEY);
    set({ stuck: null });
  },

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
      localStorage.setItem(PENDING_KEY, JSON.stringify({ version: u.version, from: u.currentVersion, at: Date.now() }));
      await u.downloadAndInstall((ev) => {
        if (ev.event === "Started") set({ total: ev.data.contentLength ?? 0 });
        else if (ev.event === "Progress") set((s) => ({ downloaded: s.downloaded + ev.data.chunkLength }));
        else if (ev.event === "Finished") set({ phase: "installing" });
      });
      await relaunch();
    } catch (e) {
      localStorage.removeItem(PENDING_KEY);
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
  checkPendingInstall();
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

/** After a restart: did the last update actually install? */
async function checkPendingInstall() {
  const raw = localStorage.getItem(PENDING_KEY);
  if (!raw) return;
  try {
    const { version } = JSON.parse(raw) as { version: string };
    const now = await getVersion();
    if (compareVersions(now, version) >= 0) localStorage.removeItem(PENDING_KEY);
    else {
      console.warn(`update to ${version} did not install; still on ${now}`);
      useUpdate.setState({ stuck: version });
    }
  } catch {
    localStorage.removeItem(PENDING_KEY);
  }
}
