import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/inter";
import "./styles.css";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";

// Set the theme before the first paint to avoid a flash.
try {
  const theme = JSON.parse(localStorage.getItem("collector.prefs") ?? "{}").theme ?? "dark";
  const light = theme === "light" || (theme === "system" && window.matchMedia("(prefers-color-scheme: light)").matches);
  const special = ["hacker", "amber", "darkroom", "synthwave"].includes(theme);
  document.documentElement.dataset.theme = special ? theme : light ? "light" : "dark";
} catch {
  document.documentElement.dataset.theme = "dark";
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
