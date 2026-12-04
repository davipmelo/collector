import { create } from "zustand";

interface DropState {
  /** Files from outside the app are being dragged over the window. */
  external: boolean;
  /** Folder currently under the cursor. */
  folderId: string | null;
  set(p: Partial<Pick<DropState, "external" | "folderId">>): void;
}

export const useDrop = create<DropState>((set) => ({
  external: false,
  folderId: null,
  set: (p) => set(p),
}));
