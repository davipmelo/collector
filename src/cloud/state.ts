// What the Cloud shows besides the filters: an item it was opened from, the Tidy Up panel, and the
// gallery to go back to. Small and loaded with the app (the Cloud's drawing is loaded on demand).

import { create } from "zustand";
import { useStore } from "../store";

type Gallery = "mosaic" | "grid" | "list";

interface CloudUi {
  /** "From this item": the item, its tags and the items most like it by tags. */
  focusItem: string | null;
  /** The Tidy Up panel is open. */
  tidy: boolean;
  /** The settings panel (how the Cloud looks) is open; only one panel at a time. */
  look: boolean;
  /** The gallery the Cloud was opened from ("Open in the gallery" goes back to it). */
  back: Gallery;
  setFocusItem(id: string | null): void;
  setTidy(on: boolean): void;
  setLook(on: boolean): void;
}

export const useCloud = create<CloudUi>((set) => ({
  focusItem: null,
  tidy: false,
  look: false,
  back: "mosaic",
  setFocusItem: (focusItem) => set({ focusItem }),
  setTidy: (tidy) => set(tidy ? { tidy, look: false } : { tidy }),
  setLook: (look) => set(look ? { look, tidy: false } : { look }),
}));

/** Show the Cloud (N), remembering which gallery to come back to. */
export function openCloud() {
  const s = useStore.getState();
  if (s.prefs.gallery !== "cloud") useCloud.setState({ back: s.prefs.gallery });
  s.setPrefs({ gallery: "cloud" });
  s.setView("mosaic");
}

/** Leave the Cloud for the gallery it was opened from (the filters stay). */
export function leaveCloud() {
  const s = useStore.getState();
  useCloud.setState({ focusItem: null });
  s.setPrefs({ gallery: useCloud.getState().back });
  s.setView("mosaic");
}

/** Open the Cloud from one item: its tags and the items that share the most tags with it. */
export function showInCloud(id: string) {
  useCloud.setState({ focusItem: id });
  openCloud();
}

/** Esc in the Cloud: first the item it was opened from, then the picked tags. False if nothing to undo. */
export function cloudEscape(): boolean {
  const s = useStore.getState();
  if (s.prefs.gallery !== "cloud" || s.view !== "mosaic") return false;
  const c = useCloud.getState();
  if (c.focusItem) {
    c.setFocusItem(null);
    return true;
  }
  if (s.filters.tags.length || s.filters.tagsNot.length) {
    s.setFilters({ tags: [], tagsNot: [] });
    return true;
  }
  if (c.tidy || c.look) {
    useCloud.setState({ tidy: false, look: false });
    return true;
  }
  return false;
}
