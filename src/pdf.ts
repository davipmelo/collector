// PDFs are read in the webview with pdf.js: their preview (a page drawn to a picture), facts
// (pages, page size, title, author), text (for search) and the pages shown in the single view.
// pdf.js is loaded only when a PDF is first needed, so the app starts as fast as before.

import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.mjs?url";

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
export type PdfDoc = Awaited<ReturnType<PdfJs["getDocument"]>["promise"]>;
export type PdfPage = Awaited<ReturnType<PdfDoc["getPage"]>>;

let lib: Promise<PdfJs> | null = null;

/** pdf.js itself, loaded once. */
export function pdfjs(): Promise<PdfJs> {
  if (!lib) {
    lib = import("pdfjs-dist/legacy/build/pdf.mjs").then((m) => {
      m.GlobalWorkerOptions.workerSrc = workerUrl;
      return m;
    });
    lib.catch(() => (lib = null));
  }
  return lib;
}

const asset = (dir: string) => new URL(`/pdfjs/${dir}/`, window.location.href).href;

/** Opens a PDF from the library. The file is read whole (pdf.js then needs no range requests). */
export async function openPdf(url: string, password?: string): Promise<PdfDoc> {
  const m = await pdfjs();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`cannot read the file (${res.status})`);
  const data = new Uint8Array(await res.arrayBuffer());
  return m.getDocument({
    data,
    password,
    cMapUrl: asset("cmaps"),
    cMapPacked: true,
    standardFontDataUrl: asset("standard_fonts"),
    wasmUrl: asset("wasm"),
    iccUrl: asset("iccs"),
    enableXfa: false,
  }).promise;
}

/** Whether an error means the PDF needs a password. */
export const isLocked = (e: unknown) => (e as { name?: string })?.name === "PasswordException";

type RenderTask = ReturnType<PdfPage["render"]>;
const renders = new WeakMap<HTMLCanvasElement, RenderTask>();
/** When the last drawing on a canvas has really stopped (pdf.js won't start another before). */
const settled = new WeakMap<HTMLCanvasElement, Promise<unknown>>();
/** The latest drawing asked for on a canvas: an older one that was waiting gives up. */
const turn = new WeakMap<HTMLCanvasElement, number>();

/** The drawing slot a canvas holds, given back when its drawing ends or is stopped. */
const slots = new WeakMap<HTMLCanvasElement, () => void>();

/** Stops drawing on a canvas (a page scrolled away, or a new zoom). */
export function cancelDraw(canvas: HTMLCanvasElement) {
  renders.get(canvas)?.cancel();
  renders.delete(canvas);
  // Give its slot back now: a drawing pdf.js never finishes must not hold up every other page.
  slots.get(canvas)?.();
}

/** The error a drawing that was replaced by a newer one ends with (callers ignore it). */
function replaced() {
  const e = new Error("replaced by a newer drawing");
  e.name = "RenderingCancelledException";
  return e;
}

/** Whether an error only means the drawing was stopped on purpose. */
export const isCancelled = (e: unknown) => (e as { name?: string })?.name === "RenderingCancelledException";

/** Waits for a promise, but no longer than `ms`. */
const atMost = (p: Promise<unknown> | undefined, ms: number) =>
  p ? Promise.race([p, new Promise((res) => setTimeout(res, ms))]) : Promise.resolve();

/** A page taking longer than this to draw is given up (and tried again by its caller). */
const DRAW_TIMEOUT = 20000;

/**
 * Drawings wait their turn: at most two at once, the latest asked for first (the page just
 * scrolled to, not the ones scrolled past). A big PDF's pages are large pictures, and drawing many
 * at once made the ones on screen wait behind the others, or run out of memory.
 */
const MAX_AT_ONCE = 2;
let running = 0;
const waiting: { go: () => void; canvas: HTMLCanvasElement; mine: number }[] = [];
function nextInLine() {
  while (running < MAX_AT_ONCE && waiting.length) {
    const w = waiting.pop()!;
    // Asked again since (a new zoom) or given up: skip it, the newer request is in line.
    if (turn.get(w.canvas) !== w.mine) {
      w.go();
      continue;
    }
    running++;
    w.go();
  }
}
function takeTurn(canvas: HTMLCanvasElement, mine: number): Promise<boolean> {
  return new Promise((res) => {
    waiting.push({ canvas, mine, go: () => res(turn.get(canvas) === mine) });
    nextInLine();
  });
}
/** A slot's release: it frees the slot once, however many times it is called. */
function slotFor(canvas: HTMLCanvasElement) {
  let held = true;
  const release = () => {
    if (!held) return;
    held = false;
    if (slots.get(canvas) === release) slots.delete(canvas);
    running--;
    nextInLine();
  };
  slots.set(canvas, release);
  return release;
}

/** Draws a page on a canvas at a scale (1 = 72 dpi), rotated by `rotation` degrees more. */
export async function drawPage(page: PdfPage, canvas: HTMLCanvasElement, scale: number, rotation = 0) {
  const mine = (turn.get(canvas) ?? 0) + 1;
  turn.set(canvas, mine);
  cancelDraw(canvas);
  // pdf.js refuses a canvas while a cancelled drawing on it is still winding down (but one that
  // never winds down must not keep the canvas blank for good).
  await atMost(settled.get(canvas), 1500);
  if (turn.get(canvas) !== mine) throw replaced();
  if (!(await takeTurn(canvas, mine))) throw replaced();
  const release = slotFor(canvas);
  try {
    if (turn.get(canvas) !== mine) throw replaced();
    const viewport = page.getViewport({ scale, rotation: (page.rotate + rotation) % 360 });
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext("2d");
    // WebKit gives no canvas when its memory for canvases is used up.
    if (!ctx) throw new Error("no canvas memory");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const task = page.render({ canvas, canvasContext: ctx, viewport });
    renders.set(canvas, task);
    settled.set(canvas, task.promise.catch(() => {}));
    let timer = 0;
    try {
      await Promise.race([
        task.promise,
        new Promise((_, rej) => {
          timer = window.setTimeout(() => {
            task.cancel();
            rej(new Error("the page took too long to draw"));
          }, DRAW_TIMEOUT);
        }),
      ]);
    } finally {
      clearTimeout(timer);
      if (renders.get(canvas) === task) renders.delete(canvas);
    }
    return viewport;
  } finally {
    release();
  }
}

/** Gives back a canvas's memory (a page far from the screen). */
export function freeCanvas(canvas: HTMLCanvasElement) {
  turn.set(canvas, (turn.get(canvas) ?? 0) + 1);
  cancelDraw(canvas);
  canvas.width = 0;
  canvas.height = 0;
}

const PREVIEW_W = 720;
const PREVIEW_MAX_H = 2160;

export interface PdfPreview {
  /** The page drawn, as a JPEG (base64). */
  thumb: string;
  /** Its size in pixels at 144 dpi, so tiles keep the page's shape. */
  w: number;
  h: number;
  extra: Record<string, unknown>;
}

function jpeg(c: HTMLCanvasElement): Promise<string> {
  return new Promise((res, rej) =>
    c.toBlob(
      (b) => {
        if (!b) return rej(new Error("encode failed"));
        const r = new FileReader();
        r.onload = () => res(String(r.result).split(",")[1] ?? "");
        r.onerror = () => rej(r.error);
        r.readAsDataURL(b);
      },
      "image/jpeg",
      0.88,
    ),
  );
}

function clean(s: unknown): string | null {
  const v = typeof s === "string" ? s.replace(/\0/g, "").trim() : "";
  return v || null;
}

/**
 * A PDF's preview: page `pageNo` (the first unless another was chosen as its cover), with its
 * number of pages, page size (in points), title and author. A PDF that needs a password, or that
 * can't be read, gives no picture but says so (locked / broken), and its tile shows a card.
 */
export async function pdfPreview(url: string, pageNo = 1): Promise<PdfPreview | { locked?: true; broken?: true }> {
  let doc: PdfDoc;
  try {
    doc = await openPdf(url);
  } catch (e) {
    return isLocked(e) ? { locked: true } : { broken: true };
  }
  try {
    const n = Math.min(Math.max(1, pageNo), doc.numPages);
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(PREVIEW_W / base.width, PREVIEW_MAX_H / base.height, 3);
    const c = document.createElement("canvas");
    await drawPage(page, c, scale);
    const thumb = await jpeg(c);
    let title: string | null = null,
      author: string | null = null;
    try {
      const meta = await doc.getMetadata();
      const info = (meta.info ?? {}) as Record<string, unknown>;
      title = clean(meta.metadata?.get("dc:title")) ?? clean(info.Title);
      author = clean(meta.metadata?.get("dc:creator")) ?? clean(info.Author);
    } catch {
      /* no metadata */
    }
    const first = n === 1 ? base : (await doc.getPage(1)).getViewport({ scale: 1 });
    page.cleanup();
    return {
      thumb,
      w: Math.round(base.width * 2),
      h: Math.round(base.height * 2),
      extra: {
        pages: doc.numPages,
        pageW: Math.round(first.width),
        pageH: Math.round(first.height),
        coverPage: n > 1 ? n : null,
        docTitle: title,
        author,
        locked: null,
        broken: null,
      },
    };
  } finally {
    void doc.loadingTask.destroy();
  }
}

/** How much of a PDF's text is kept for search. */
const TEXT_MAX = 300_000;

/** A PDF's text, page by page (pages apart by a blank line), at most TEXT_MAX characters. */
export async function pdfText(url: string): Promise<string> {
  const doc = await openPdf(url);
  try {
    const out: string[] = [];
    let size = 0;
    for (let n = 1; n <= doc.numPages && size < TEXT_MAX; n++) {
      const page = await doc.getPage(n);
      const tc = await page.getTextContent();
      let s = "";
      for (const it of tc.items) {
        if (!("str" in it)) continue;
        s += it.str;
        if (it.hasEOL) s += "\n";
        else if (it.str && !/\s$/.test(it.str)) s += " ";
      }
      page.cleanup();
      s = s.replace(/[ \t]+\n/g, "\n").replace(/[ \t]{2,}/g, " ").trim();
      if (s) {
        out.push(s);
        size += s.length + 2;
      }
    }
    return out.join("\n\n").slice(0, TEXT_MAX);
  } finally {
    void doc.loadingTask.destroy();
  }
}
