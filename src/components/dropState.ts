import { create } from "zustand";

interface DropState {
  /** Files from outside the app are being dragged over the window. */
  external: boolean;
  /** Sidebar target under the cursor: "folder:<id>", "tag:<name>" or "favorites". */
  target: string | null;
  set(p: Partial<Pick<DropState, "external" | "target">>): void;
}

export const useDrop = create<DropState>((set) => ({
  external: false,
  target: null,
  set: (p) => set(p),
}));
