// Previews for formats the Rust side cannot decode (video, AVIF, HEIC, SVG):
// the webview decodes them, draws a frame and hands back a JPEG (a PNG when
// the image has transparency, so it shows without a background).

import { api, originalUrl, type Item, type LibInfo } from "./api";
import { useStore } from "./store";
import { pdfPreview, pdfText } from "./pdf";

const MAX_W = 720;
const MAX_H = 2160;
let running = false;

function canvasFor(w: number, h: number) {
  const scale = Math.min(MAX_W / w, MAX_H / h, 1);
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  return c;
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] ?? "");
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}

function canvasJpeg(c: HTMLCanvasElement): Promise<string> {
  return new Promise((res, rej) =>
    c.toBlob((b) => (b ? toBase64(b).then(res, rej) : rej(new Error("encode failed"))), "image/jpeg", 0.86),
  );
}

function hasAlpha(c: HTMLCanvasElement) {
  const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}

function canvasPng(c: HTMLCanvasElement): Promise<string> {
  return new Promise((res, rej) =>
    c.toBlob((b) => (b ? toBase64(b).then(res, rej) : rej(new Error("encode failed"))), "image/png"),
  );
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
}

/** Where in a video to look for its picture, as fractions of its length. */
const FRAME_AT = [0.1, 0.3, 0.5, 0.7, 0.9];
/** A frame darker or flatter than this (0–1) is a fade, a title card or a black start. */
const DARK = 0.1;
const FLAT = 0.035;

function seek(v: HTMLVideoElement, t: number) {
  return new Promise<void>((res, rej) => {
    v.onseeked = () => res();
    v.onerror = () => rej(new Error("seek failed"));
    v.currentTime = t;
  });
}

/** Mean brightness and contrast (standard deviation) of a small canvas, 0–1. */
function frameStats(c: HTMLCanvasElement) {
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  let sum = 0,
    sq = 0;
  const n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) {
    const l = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    sum += l;
    sq += l * l;
  }
  const mean = sum / n;
  return { mean, sd: Math.sqrt(Math.max(0, sq / n - mean * mean)) };
}

/**
 * A video's preview: the first of several frames across it that isn't black or flat (the
 * one with the most contrast if all are). Its colors come from all the frames that show
 * something, side by side, so a dark opening doesn't make the palette all black.
 */
async function videoPreview(url: string): Promise<Preview> {
  const v = document.createElement("video");
  v.crossOrigin = "anonymous";
  v.muted = true;
  v.preload = "auto";
  v.src = url;
  await new Promise<void>((res, rej) => {
    v.onloadedmetadata = () => res();
    v.onerror = () => rej(new Error("cannot play this video"));
  });
  const dur = isFinite(v.duration) ? v.duration : 0;
  const w = v.videoWidth,
    h = v.videoHeight;
  const times = dur > 0 ? FRAME_AT.map((f) => f * dur) : [0];

  const SW = 64,
    SH = Math.max(1, Math.round((64 * h) / Math.max(1, w)));
  const frames: { t: number; mean: number; sd: number; small: HTMLCanvasElement }[] = [];
  for (const t of times) {
    try {
      await withTimeout(seek(v, t), 8000);
    } catch {
      continue;
    }
    const small = document.createElement("canvas");
    small.width = SW;
    small.height = SH;
    small.getContext("2d")!.drawImage(v, 0, 0, SW, SH);
    frames.push({ t, ...frameStats(small), small });
  }
  if (!frames.length) throw new Error("no frames");
  const good = frames.filter((f) => f.mean > DARK && f.sd > FLAT);
  const pick = good[0] ?? frames.reduce((a, b) => (b.sd + b.mean * 0.5 > a.sd + a.mean * 0.5 ? b : a));

  if (v.currentTime !== pick.t) await withTimeout(seek(v, pick.t), 8000);
  const c = canvasFor(w, h);
  c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
  const thumb = await canvasJpeg(c);

  const use = good.length ? good : [pick];
  const strip = document.createElement("canvas");
  strip.width = SW * use.length;
  strip.height = SH;
  use.forEach((f, i) => strip.getContext("2d")!.drawImage(f.small, i * SW, 0));
  const colors = await canvasPng(strip);

  v.removeAttribute("src");
  v.load();
  return { thumb, colors, w, h, dur };
}

interface Preview {
  thumb: string;
  /** For a video: frames from across it, for its colors. */
  colors?: string;
  w: number;
  h: number;
  dur: number | null;
}

async function imagePreview(url: string, ext: string): Promise<Preview> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.decoding = "async";
  img.src = url;
  await img.decode();
  let w = img.naturalWidth,
    h = img.naturalHeight;
  if (ext === "svg" && (!w || !h)) {
    w = 1024;
    h = 1024;
  }
  const c = canvasFor(w, h);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return { thumb: await (hasAlpha(c) ? canvasPng(c) : canvasJpeg(c)), w, h, dur: null };
}

async function processOne(lib: LibInfo, id: string, ext: string) {
  const url = originalUrl(lib, { id, ext });
  if (ext === "pdf") return processPdf(url, id);
  const isVideo = ["mp4", "m4v", "mov", "webm", "mkv", "avi"].includes(ext);
  try {
    const r = await withTimeout(isVideo ? videoPreview(url) : imagePreview(url, ext), 30000);
    await api.setClientMedia(id, r.thumb, r.w, r.h, r.dur, r.colors ?? null);
  } catch {
    // Redoing a preview that exists (an older video preview): keep it rather than lose it.
    const had = useStore.getState().items.find((i) => i.id === id)?.media?.thumb;
    if (had) failed.add(id);
    else await api.setClientMedia(id, null, 0, 0, null);
  }
}
async function processPdf(url: string, id: string, page = 1) {
  try {
    const r = await withTimeout(pdfPreview(url, page), 60000);
    if ("thumb" in r) await api.setClientMedia(id, r.thumb, r.w, r.h, null, null, r.extra);
    else await api.setClientMedia(id, null, 0, 0, null, null, r);
  } catch {
    const had = useStore.getState().items.find((i) => i.id === id)?.media?.thumb;
    if (had) failed.add(id);
    else await api.setClientMedia(id, null, 0, 0, null, null, { broken: true });
  }
}

/** Makes page `page` of a PDF its picture (its cover). */
export async function setPdfCover(lib: LibInfo, item: Item, page: number) {
  await processPdf(originalUrl(lib, item), item.id, page);
  await useStore.getState().reload();
}

/** Previews that could not be redone this session: not tried again until the next start. */
const failed = new Set<string>();

/** Make previews for every item that still lacks one, then bring old color analyses up to date. */
export async function processPending() {
  if (running) return;
  running = true;
  try {
    await makePreviews();
    await makeDocTexts();
    await refreshColors();
  } finally {
    running = false;
  }
}

/** Colors analyzed by an older version are analyzed again, once, from the thumbnails (in the
 * background, a batch at a time); the results sync to the other computers through the log. */
async function refreshColors() {
  const lib = useStore.getState().lib;
  if (!lib) return;
  try {
    const n = await api.refreshColors();
    if (n && useStore.getState().lib?.id === lib.id) await useStore.getState().reload();
  } catch (e) {
    console.warn("color refresh", e);
  }
}

async function makePreviews() {
  {
    for (let round = 0; round < 3; round++) {
      const lib = useStore.getState().lib;
      if (!lib) return;
      const pending = (await api.pendingMedia()).filter(([id]) => !failed.has(id));
      if (!pending.length) return;
      for (const [id, ext] of pending) {
        if (useStore.getState().lib?.id !== lib.id) return;
        await processOne(lib, id, ext);
      }
      await useStore.getState().reload();
    }
  }
}

/** Reads the text of PDFs that have none yet (for search). Once per PDF: the text is kept next
 * to the item, so the other computers find it there instead of reading the PDF again. */
async function makeDocTexts() {
  const lib = useStore.getState().lib;
  if (!lib) return;
  let pending: [string, string][];
  try {
    pending = await api.pendingDocText();
  } catch {
    return;
  }
  for (const [id, ext] of pending) {
    if (useStore.getState().lib?.id !== lib.id) return;
    let text = "";
    try {
      text = await withTimeout(pdfText(originalUrl(lib, { id, ext })), 120000);
    } catch {
      /* locked or unreadable: no text, and not tried again */
    }
    await api.setDocText(id, text).catch(() => {});
  }
  if (pending.length) await useStore.getState().reload();
}

/** Copy an image the Rust side cannot decode, by drawing it in the webview. */
export async function copyViaCanvas(lib: LibInfo, item: Item) {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = originalUrl(lib, item);
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.naturalWidth || 1024;
  c.height = img.naturalHeight || 1024;
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  await api.copyPng(await canvasPng(c));
}
