import { useEffect } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useStore } from "./store";

/** Apply the chosen theme to the page and to the window frame. */
export function useTheme() {
  const theme = useStore((s) => s.prefs.theme);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const apply = () => {
      // A theme this version doesn't have (Halloween and Christmas were removed) is Dark.
      const known = ["dark", "light", "system", "hacker", "amber", "darkroom", "synthwave"].includes(theme);
      const resolved = !known ? "dark" : theme === "system" ? (media.matches ? "light" : "dark") : theme;
      document.documentElement.dataset.theme = resolved;
      // The special themes are dark, so the window frame is too.
      getCurrentWindow()
        .setTheme(theme === "system" ? null : resolved === "light" ? "light" : "dark")
        .catch(() => {});
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
}

/** The window's title: "Collector 0.1.4 — Catalog name" (Windows shows it in the title bar). */
export function useWindowTitle() {
  const version = useStore((s) => s.app?.version);
  const name = useStore((s) => s.lib?.name);
  useEffect(() => {
    const title = ["Collector" + (version ? ` ${version}` : ""), name].filter(Boolean).join(" — ");
    document.title = title;
    getCurrentWindow()
      .setTitle(title)
      .catch(() => {});
  }, [version, name]);
}
