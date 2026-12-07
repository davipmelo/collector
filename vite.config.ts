import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// @ts-expect-error type error without @types/node package
import fs from "node:fs";
// @ts-expect-error type error without @types/node package
import path from "node:path";
// @ts-expect-error type error without @types/node package
import process from "node:process";
const host = process.env.TAURI_DEV_HOST;

// pdf.js reads fonts, character maps, color profiles and its image decoders (wasm) from files
// next to it. They are served under /pdfjs/ while developing and copied there when building,
// so PDFs render offline, from inside the app.
const PDFJS_DIRS = ["cmaps", "standard_fonts", "wasm", "iccs"];
const pdfjsRoot = path.resolve("node_modules/pdfjs-dist");
function pdfjsAssets() {
  let outDir = "dist";
  return {
    name: "pdfjs-assets",
    configResolved(c: { build: { outDir: string } }) {
      outDir = c.build.outDir;
    },
    configureServer(server: { middlewares: { use: (f: (req: any, res: any, next: () => void) => void) => void } }) {
      server.middlewares.use((req, res, next) => {
        const m = /^\/pdfjs\/([a-z_]+)\/([^?#]+)/.exec(req.url ?? "");
        if (!m || !PDFJS_DIRS.includes(m[1])) return next();
        const file = path.join(pdfjsRoot, m[1], decodeURIComponent(m[2]));
        if (!file.startsWith(pdfjsRoot) || !fs.existsSync(file)) return next();
        if (file.endsWith(".wasm")) res.setHeader("Content-Type", "application/wasm");
        fs.createReadStream(file).pipe(res);
      });
    },
    closeBundle() {
      for (const d of PDFJS_DIRS) {
        const from = path.join(pdfjsRoot, d);
        if (fs.existsSync(from)) fs.cpSync(from, path.resolve(outDir, "pdfjs", d), { recursive: true });
      }
    },
  };
}

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [react(), pdfjsAssets()],

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
