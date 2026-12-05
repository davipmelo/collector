import { useEffect } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useStore } from "./store";
import { applyTheme, resolveTheme } from "./themes";

/** Apply the chosen theme to the page and to the window frame. */
export function useTheme() {
  const theme = useStore((s) => s.prefs.theme);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const apply = () => {
      const info = resolveTheme(theme, media.matches);
      applyTheme(info);
      // The window frame follows the theme's tone (Typewriter is light, the other special themes dark).
      getCurrentWindow()
        .setTheme(theme === "system" ? null : info.tone)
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
