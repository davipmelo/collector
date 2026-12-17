// Narrow windows: when there is not enough room for the gallery, the side panels hide by
// themselves (the right one first) and come back when the window is wide again. While hidden
// this way they work as in focus mode: they come out at the window edge, or with the panel
// buttons, floating over the gallery.

import { create } from "zustand";

/** Narrowest the gallery gets before a panel gives way, px. */
export const MIN_CENTER = 600;

interface LayoutState {
  /** Panels hidden because the window is too narrow (the user's choice is kept in prefs). */
  auto: { left: boolean; right: boolean };
  /** Auto-hidden panels opened with their toolbar button: they float until a click elsewhere. */
  pinned: { left: boolean; right: boolean };
  setAuto(a: { left: boolean; right: boolean }): void;
  pin(side: "left" | "right", on: boolean): void;
  unpinAll(): void;
}

export const useLayout = create<LayoutState>((set, get) => ({
  auto: { left: false, right: false },
  pinned: { left: false, right: false },
  setAuto(auto) {
    const cur = get().auto;
    if (cur.left === auto.left && cur.right === auto.right) return;
    set({ auto, pinned: { left: get().pinned.left && auto.left, right: get().pinned.right && auto.right } });
  },
  pin(side, on) {
    set((s) => ({ pinned: { ...s.pinned, [side]: on } }));
  },
  unpinAll() {
    const p = get().pinned;
    if (p.left || p.right) set({ pinned: { left: false, right: false } });
  },
}));

/** Which panels must give way at this window width (keepRight: the right one is in use, so the left one does). */
export function autoHide(width: number, o: { left: boolean; right: boolean; leftW: number; rightW: number; keepRight?: boolean }) {
  const right = o.right && !o.keepRight && width - (o.left ? o.leftW : 0) - o.rightW < MIN_CENTER;
  const left = o.left && width - (o.right && !right ? o.rightW : 0) - o.leftW < MIN_CENTER;
  return { left, right };
}
