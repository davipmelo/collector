// Thumbnails kept in memory.
//
// The webview does not cache files from the app's asset protocol, so every time a tile appeared
// (scrolling back, switching folders, coming back from another view) its thumbnail was read from
// disk again, and from Google Drive that can take a moment. Here each thumbnail is fetched once,
// kept as a Blob, and tiles use a blob: URL from then on, which shows at once.
//
// Thumbnails near the screen are fetched first; the rest of what is listed follows when the app
// is idle. The cache gives up the least recently used ones past MAX_BYTES.

import { useEffect, useReducer } from "react";

const MAX_BYTES = 768 * 1024 * 1024;
const PARALLEL = 6;

interface Entry {
  url: string;
  bytes: number;
}

const cache = new Map<string, Entry>(); // source URL → blob URL (Map order = least recent first)
const inflight = new Set<string>();
let urgent: string[] = [];
let later: string[] = [];
let total = 0;
let running = 0;

function touch(src: string, e: Entry) {
  cache.delete(src);
  cache.set(src, e);
}

/** The URL to put in an <img>: the cached copy if there is one, else the file itself. */
export function thumbSrc(src: string): string {
  const e = cache.get(src);
  if (!e) return src;
  touch(src, e);
  return e.url;
}

export function isCached(src: string) {
  return cache.has(src);
}

// Tiles showing a thumbnail listen for it: when its cached copy arrives (or is given up), the
// tile draws again with the new URL. Before, a tile that had started on the file itself while
// that file was slow to come (Google Drive) could stay an empty dark square until something
// else redrew it, such as the mouse passing over it.
const listeners = new Map<string, Set<() => void>>();

function notify(src: string) {
  listeners.get(src)?.forEach((fn) => fn());
}

/** The URL to show for this thumbnail, kept current as the cache changes. */
export function useThumbSrc(src: string | null): string | null {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!src) return;
    let set = listeners.get(src);
    if (!set) listeners.set(src, (set = new Set()));
    set.add(redraw);
    // It may have arrived between the first render and now.
    if (cache.has(src)) redraw();
    return () => {
      set.delete(redraw);
      if (!set.size) listeners.delete(src);
    };
  }, [src]);
  return src ? thumbSrc(src) : null;
}

function evict() {
  for (const [src, e] of cache) {
    if (total <= MAX_BYTES) break;
    // A thumbnail on screen is never given up: its tile would lose its picture.
    if (listeners.has(src)) continue;
    URL.revokeObjectURL(e.url);
    cache.delete(src);
    total -= e.bytes;
  }
}

async function load(src: string) {
  try {
    const r = await fetch(src);
    if (!r.ok) return;
    const blob = await r.blob();
    if (cache.has(src)) return;
    cache.set(src, { url: URL.createObjectURL(blob), bytes: blob.size });
    total += blob.size;
    evict();
    notify(src);
  } catch {
    /* the tile falls back to the file itself */
  }
}

function pump() {
  while (running < PARALLEL) {
    const src = urgent.shift() ?? later.shift();
    if (!src) return;
    if (cache.has(src) || inflight.has(src)) continue;
    inflight.add(src);
    running++;
    load(src).finally(() => {
      inflight.delete(src);
      running--;
      // Background work waits for an idle moment so it never competes with scrolling.
      if (urgent.length) pump();
      else if (later.length) idle(pump);
    });
  }
}

const idle = (fn: () => void) =>
  "requestIdleCallback" in window
    ? (window as unknown as { requestIdleCallback: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback(fn, { timeout: 500 })
    : setTimeout(fn, 30);

/**
 * Fetch these thumbnails: `soon` (near the screen) right away, `rest` when idle.
 * Each call replaces the previous wish list.
 */
export function warm(soon: string[], rest: string[] = []) {
  urgent = soon.filter((s) => !cache.has(s));
  later = rest.filter((s) => !cache.has(s));
  pump();
  if (!urgent.length && later.length) idle(pump);
}

/** Forget everything (another catalog was opened). */
export function clearThumbCache() {
  for (const e of cache.values()) URL.revokeObjectURL(e.url);
  cache.clear();
  total = 0;
  urgent = [];
  later = [];
}

// ----- originals around the one shown in the single view -----

const ORIGINALS_MAX = 12;
const originals = new Map<string, string>(); // source URL → blob URL
const originalsLoading = new Set<string>();

/** The URL for a full-size image: the preloaded copy if there is one. */
export function originalSrc(src: string): string {
  return originals.get(src) ?? src;
}

/** Load full-size images ahead (the next and previous items), keeping the last few. */
export function preloadOriginals(srcs: string[]) {
  for (const src of srcs) {
    if (originals.has(src) || originalsLoading.has(src)) continue;
    originalsLoading.add(src);
    fetch(src)
      .then((r) => (r.ok ? r.blob() : null))
      .then(async (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        // Decode now so showing it later costs nothing.
        const im = new Image();
        im.src = url;
        await im.decode().catch(() => {});
        originals.set(src, url);
        while (originals.size > ORIGINALS_MAX) {
          const [old, u] = originals.entries().next().value as [string, string];
          originals.delete(old);
          URL.revokeObjectURL(u);
        }
      })
      .catch(() => {})
      .finally(() => originalsLoading.delete(src));
  }
}
