import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/inter";
// Fonts of the special themes (loaded only when a theme uses them).
import "@fontsource/courier-prime/latin.css";
import "@fontsource/courier-prime/latin-ext.css";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/playfair-display";
import "./styles.css";
import { applyTheme, resolveTheme } from "./themes";
import { applyMotion, resolveMotion } from "./motion";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";

// Set the theme before the first paint to avoid a flash.
try {
  const theme = JSON.parse(localStorage.getItem("collector.prefs") ?? "{}").theme ?? "dark";
  applyTheme(resolveTheme(theme, window.matchMedia("(prefers-color-scheme: light)").matches));
} catch {
  applyTheme(resolveTheme("dark", false));
}
try {
  applyMotion(resolveMotion(JSON.parse(localStorage.getItem("collector.prefs") ?? "{}").motion));
} catch {
  applyMotion(resolveMotion(undefined));
}

// No browser context menu or reload shortcuts inside the app.
window.addEventListener("contextmenu", (e) => {
  const t = e.target as HTMLElement;
  if (!(t.tagName === "INPUT" || t.tagName === "TEXTAREA")) e.preventDefault();
});
window.addEventListener("keydown", (e) => {
  if (e.key === "F5" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r")) e.preventDefault();
});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
