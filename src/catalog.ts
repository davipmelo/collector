// Catalogs (a `Name.library` folder on disk): create, open, switch, rename, close.
// The menu behind the Collector icon and name works like the File menu of other apps.
import { open } from "@tauri-apps/plugin-dialog";
import { api, errorText, type LibInfo } from "./api";
import { useStore } from "./store";
import { useUi, type MenuEntry } from "./actions";
import { useUpdate } from "./updater";

const isMac = navigator.userAgent.includes("Mac");

async function switchTo(load: () => Promise<LibInfo>) {
  const { toast, setLib } = useStore.getState();
  try {
    const lib = await load();
    await setLib(lib);
    useStore.setState({ view: "mosaic", focusMode: false });
    return true;
  } catch (e) {
    toast(errorText(e), "error");
    return false;
  }
}

export async function newCatalog(onDone?: () => void) {
  const parent = await open({ directory: true, title: "Where should the catalog live? (e.g. your Google Drive folder)" });
  if (!parent || Array.isArray(parent)) return;
  useUi.getState().askText("Name your catalog", "Collector", "Create catalog", async (name) => {
    if (await switchTo(() => api.createLibrary(parent, name))) onDone?.();
  });
}

export async function openCatalog(onDone?: () => void) {
  const path = await open({ directory: true, title: "Choose a Collector catalog (a folder ending in .library)" });
  if (!path || Array.isArray(path)) return;
  if (await switchTo(() => api.openLibrary(path))) onDone?.();
}

export async function openRecent(path: string) {
  if (useStore.getState().lib?.path === path) return;
  await switchTo(() => api.openLibrary(path));
}

export function renameCatalog() {
  const lib = useStore.getState().lib;
  if (!lib) return;
  useUi.getState().askText("Rename catalog", lib.name, "Rename", async (name) => {
    if (name.trim() === lib.name) return;
    const ok = await switchTo(() => api.renameLibrary(name));
    if (ok)
      useStore
        .getState()
        .toast("Renamed. On your other computers, open it again with Open Catalog… once it has synced.", "info");
  });
}

export async function closeCatalog() {
  try {
    await api.closeLibrary();
  } finally {
    await useStore.getState().setLib(null);
  }
}

export async function catalogMenu(x: number, y: number) {
  const recent = await api.recentLibraries().catch(() => []);
  const current = useStore.getState().lib?.path;
  const others = recent.filter((r) => r.path !== current);
  const recentEntries: MenuEntry[] = others.length
    ? [
        ...others.map((r) => ({
          label: r.exists ? r.name : `${r.name} (not found)`,
          title: r.path,
          disabled: !r.exists,
          onClick: () => openRecent(r.path),
        })),
        { divider: true },
        {
          label: "Clear Recent",
          onClick: () => api.forgetRecent(null),
        },
      ]
    : [{ label: "No other catalogs yet", disabled: true }];

  const mod = isMac ? "⌘" : "Ctrl+";
  useUi.getState().openMenu(x, y, [
    { label: "New Catalog…", onClick: () => newCatalog() },
    { label: "Open Catalog…", hint: `${mod}O`, onClick: () => openCatalog() },
    { label: "Open Recent", submenu: recentEntries },
    { divider: true },
    { label: isMac ? "Show in Finder" : "Show in Explorer", onClick: () => api.revealLibrary().catch(() => {}) },
    { label: "Rename Catalog…", onClick: renameCatalog },
    { label: "Close Catalog", onClick: closeCatalog },
    { divider: true },
    { label: "Settings…", hint: `${mod},`, onClick: () => useStore.getState().setSettings(true) },
    {
      label: "Check for Updates…",
      onClick: async () => {
        const r = await useUpdate.getState().checkNow(true);
        if (r === "none") useStore.getState().toast("Collector is up to date", "ok");
        if (r === "error") useStore.getState().toast(useUpdate.getState().error ?? "Could not check for updates", "error");
      },
    },
  ]);
}
