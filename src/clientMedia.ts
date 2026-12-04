// Previews for formats the Rust side cannot decode (video, AVIF, HEIC, SVG):
// the webview decodes them, draws a frame and hands back a JPEG (a PNG when
// the image has transparency, so it shows without a background).

import { api, originalUrl, type Item, type LibInfo } from "./api";
import { useStore } from "./store";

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
  v.currentTime = Math.min(1, dur * 0.1);
  await new Promise<void>((res, rej) => {
    v.onseeked = () => res();
    v.onerror = () => rej(new Error("seek failed"));
  });
  const w = v.videoWidth,
    h = v.videoHeight;
  const c = canvasFor(w, h);
  c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
  const thumb = await canvasJpeg(c);
  v.removeAttribute("src");
  v.load();
  return { thumb, w, h, dur };
}

interface Preview {
  thumb: string;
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
  const isVideo = ["mp4", "m4v", "mov", "webm", "mkv", "avi"].includes(ext);
  try {
    const r = await withTimeout(isVideo ? videoPreview(url) : imagePreview(url, ext), 30000);
    await api.setClientMedia(id, r.thumb, r.w, r.h, r.dur);
  } catch {
    await api.setClientMedia(id, null, 0, 0, null);
  }
}

/** Make previews for every item that still lacks one. */
export async function processPending() {
  if (running) return;
  running = true;
  try {
    for (let round = 0; round < 3; round++) {
      const lib = useStore.getState().lib;
      if (!lib) return;
      const pending = await api.pendingMedia();
      if (!pending.length) return;
      for (const [id, ext] of pending) {
        if (useStore.getState().lib?.id !== lib.id) return;
        await processOne(lib, id, ext);
      }
      await useStore.getState().reload();
    }
  } finally {
    running = false;
  }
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
