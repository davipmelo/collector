// Catalogs (a `Name.library` folder on disk): create, open, switch, rename, close.
// The menu behind the Collector icon and name works like the File menu of other apps.
import { open } from "@tauri-apps/plugin-dialog";
import { api, errorText, type LibInfo } from "./api";
import { useStore } from "./store";
import { useUi, type MenuEntry } from "./actions";
import { useUpdate } from "./updater";
import { t } from "./i18n";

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
  const parent = await open({ directory: true, title: t("Where should the catalog live? (e.g. your Google Drive folder)") });
  if (!parent || Array.isArray(parent)) return;
  useUi.getState().askText(t("Name your catalog"), "Collector", t("Create catalog"), async (name) => {
    if (await switchTo(() => api.createLibrary(parent, name))) onDone?.();
  });
}

export async function openCatalog(onDone?: () => void) {
  const path = await open({ directory: true, title: t("Choose a Collector catalog (a folder ending in .library)") });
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
  useUi.getState().askText(t("Rename catalog"), lib.name, t("Rename"), async (name) => {
    if (name.trim() === lib.name) return;
    const ok = await switchTo(() => api.renameLibrary(name));
    if (ok)
      useStore
        .getState()
        .toast(t("Renamed. On your other computers, open it again with Open Catalog… once it has synced."), "info");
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
          label: r.exists ? r.name : t("{name} (not found)", { name: r.name }),
          title: r.path,
          disabled: !r.exists,
          onClick: () => openRecent(r.path),
        })),
        { divider: true },
        {
          label: t("Clear Recent"),
          onClick: () => api.forgetRecent(null),
        },
      ]
    : [{ label: t("No other catalogs yet"), disabled: true }];

  const mod = isMac ? "⌘" : "Ctrl+";
  useUi.getState().openMenu(x, y, [
    { label: t("New Catalog…"), onClick: () => newCatalog() },
    { label: t("Open Catalog…"), hint: `${mod}O`, onClick: () => openCatalog() },
    { label: t("Open Recent"), submenu: recentEntries },
    { divider: true },
    { label: isMac ? t("Show in Finder") : t("Show in Explorer"), onClick: () => api.revealLibrary().catch(() => {}) },
    { label: t("Rename Catalog…"), onClick: renameCatalog },
    { label: t("Close Catalog"), onClick: closeCatalog },
    { divider: true },
    { label: t("Settings…"), hint: `${mod},`, onClick: () => useStore.getState().setSettings(true) },
    {
      label: t("Check for Updates…"),
      onClick: async () => {
        const r = await useUpdate.getState().checkNow(true);
        if (r === "none") useStore.getState().toast(t("Collector is up to date"), "ok");
        if (r === "error") useStore.getState().toast(useUpdate.getState().error ?? t("Could not check for updates"), "error");
      },
    },
  ]);
}
