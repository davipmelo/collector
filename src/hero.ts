// Opening an item large and going back (0.7.0): the picture flies from its tile in the gallery to
// its place in the single view, and back to the tile on the way out, so the eye never loses it.
//
// The flight is a copy of the picture laid over the window, moved only by transform and opacity
// (the graphics card's work: nothing is laid out again while it flies). To never show an empty
// frame, the copy (and, going back, the single view's background) is put up the moment the view
// is asked to change, before anything is redrawn; the flight starts as soon as the new view is
// laid out (useHero, before it is painted). Opening, the copy stays over the picture until the
// sharp one has loaded and only then dissolves into it, so the blurred placeholder never shows.
//
// With animations Off, for an item without a picture, a zoomed-in picture or a tile out of
// sight, there is no flight: the view just changes.

import { useLayoutEffect } from "react";
import { motionLevel } from "./motion";
import { useStore, viewChangeHooks } from "./store";
import { dims } from "./filter";
import { fitLift, fitScale } from "./fit";

type Rect = { x: number; y: number; w: number; h: number };
type Pending = { kind: "open" | "close"; id: string; from: Rect; ghost: HTMLImageElement; veil: HTMLDivElement | null; radius: number };

let pending: Pending | null = null;
let cleanup: (() => void) | null = null;

const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
const SPRING = "cubic-bezier(0.3, 1.12, 0.45, 1)";

const rectOf = (el: Element): Rect => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};
/** Where the picture itself is: an image shown whole in its square leaves bars around it. */
const picRect = (img: HTMLElement): Rect => {
  const r = rectOf(img);
  if (!(img instanceof HTMLImageElement) || !img.naturalWidth || !r.w || !r.h || getComputedStyle(img).objectFit !== "contain") return r;
  const s = Math.min(r.w / img.naturalWidth, r.h / img.naturalHeight);
  const w = img.naturalWidth * s,
    h = img.naturalHeight * s;
  return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
};
const onScreen = (r: Rect, area: Rect) => r.w > 0 && r.y + r.h > area.y && r.y < area.y + area.h && r.x + r.w > area.x && r.x < area.x + area.w;
const isWhole = (el: HTMLElement) => getComputedStyle(el).objectFit === "contain";
const tileSel = (id: string) => `.mosaic .tile[data-id="${CSS.escape(id)}"]`;
const fullImg = () => document.querySelector<HTMLImageElement>(".viewer-stage .zoom-img:not(.blur)");
const place = (el: HTMLElement, r: Rect) => {
  el.style.left = `${r.x}px`;
  el.style.top = `${r.y}px`;
  el.style.width = `${r.w}px`;
  el.style.height = `${r.h}px`;
};

/** Hides the real pictures under the flight (a rule, so it holds while React redraws). */
function hide(rules: string[] | null) {
  let el = document.getElementById("hero-hide") as HTMLStyleElement | null;
  if (!rules) return el?.remove();
  if (!el) {
    el = document.createElement("style");
    el.id = "hero-hide";
    document.head.appendChild(el);
  }
  el.textContent = `${rules.join(", ")} { opacity: 0 !important; transition: none !important; }`;
}

function finish() {
  cleanup?.();
  cleanup = null;
  pending?.ghost.remove();
  pending?.veil?.remove();
  pending = null;
  hide(null);
}

function before(from: "mosaic" | "single", to: "mosaic" | "single", id: string | null) {
  finish();
  if (!id || motionLevel() === "off" || from === to) return;
  const stage = document.querySelector(".stage");
  const area = stage ? rectOf(stage) : { x: 0, y: 0, w: innerWidth, h: innerHeight };
  const ghost = document.createElement("img");
  ghost.className = "hero-ghost";
  // The same picture already on screen: drawn at once, not decoded on the side first.
  ghost.decoding = "sync";
  if (from === "mosaic" && to === "single") {
    const tile = document.querySelector<HTMLElement>(tileSel(id));
    const img = tile?.querySelector<HTMLImageElement>(".tile-media img");
    if (!tile || !img?.currentSrc || !img.naturalWidth) return;
    const r = picRect(img);
    if (!onScreen(r, area)) return;
    const radius = isWhole(img) ? 0 : parseFloat(getComputedStyle(tile).borderRadius) || 0;
    ghost.src = img.currentSrc;
    place(ghost, r);
    ghost.style.borderRadius = `${radius}px`;
    document.body.appendChild(ghost);
    hide([".viewer-stage .zoom-img", `${tileSel(id)} .tile-media`]);
    pending = { kind: "open", id, from: r, ghost, veil: null, radius };
  } else if (from === "single" && to === "mosaic") {
    // Zoomed in or moved around: the picture isn't where a flight would start from.
    if (!document.querySelector(".zoom-stage[data-fit]")) return;
    const full = fullImg();
    const img = full && full.complete && full.naturalWidth && full.style.opacity !== "0" ? full : document.querySelector<HTMLImageElement>(".viewer-stage .zoom-img.blur");
    if (!img?.currentSrc) return;
    const r = rectOf(img);
    const veil = document.createElement("div");
    veil.className = "hero-veil";
    place(veil, area);
    ghost.src = img.currentSrc;
    place(ghost, r);
    document.body.append(veil, ghost);
    hide([`${tileSel(id)} .tile-media`]);
    pending = { kind: "close", id, from: r, ghost, veil, radius: 0 };
  }
}

/** Where the single view will show the item's picture (as ZoomImage lays it out, at fit). */
function viewerRect(id: string): Rect | null {
  const stage = document.querySelector(".viewer-stage .zoom-stage");
  const item = useStore.getState().items.find((i) => i.id === id);
  if (!stage || !item) return null;
  const box = rectOf(stage);
  let [nw, nh] = dims(item);
  if (!nw || !nh) [nw, nh] = [1600, 1200];
  const bar = !useStore.getState().focusMode;
  const s = fitScale(box.w, box.h, nw, nh, bar);
  const w = nw * s,
    h = nh * s;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2 - fitLift(box.h, h, bar), w, h };
}

function launch(p: Pending): boolean {
  const fancy = motionLevel() === "fancy";
  const dur = fancy ? 440 : 280;
  const stage = document.querySelector(".stage");
  const area = stage ? rectOf(stage) : { x: 0, y: 0, w: innerWidth, h: innerHeight };
  let to: Rect | null;
  let r1 = 0;
  if (p.kind === "open") {
    to = viewerRect(p.id);
  } else {
    const tile = document.querySelector<HTMLElement>(tileSel(p.id));
    const media = tile?.querySelector<HTMLElement>(".tile-media img") ?? tile?.querySelector<HTMLElement>(".tile-media");
    to = media ? picRect(media) : null;
    r1 = tile && !(media && isWhole(media)) ? parseFloat(getComputedStyle(tile).borderRadius) || 0 : 0;
    if (to && !onScreen(to, area)) to = null;
  }
  if (!to || !to.w || !to.h) return false;

  // The copy is moved to where it lands, then animated from where it was (a transform only).
  const g = p.ghost;
  const from = p.from;
  place(g, to);
  const sameShape = Math.abs(from.w / from.h - to.w / to.h) < 0.04;
  const sx = from.w / to.w;
  const sy = sameShape ? from.h / to.h : sx;
  const dx = from.x + from.w / 2 - (to.x + to.w / 2);
  const dy = from.y + from.h / 2 - (to.y + to.h / 2);
  const r0 = p.kind === "open" ? p.radius / sx : 0;
  g.style.borderRadius = `${p.kind === "open" ? 4 : r1}px`;
  const anim = g.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, borderRadius: `${r0}px`, opacity: sameShape ? 1 : 0.7 },
      { transform: "none", borderRadius: `${p.kind === "open" ? 4 : r1}px`, opacity: 1 },
    ],
    { duration: dur, easing: fancy ? SPRING : EASE, fill: "forwards" },
  );
  p.veil?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur * 0.75, easing: "ease-out", fill: "forwards" });

  let timer: number | undefined;
  let alive = true;
  cleanup = () => {
    alive = false;
    clearTimeout(timer);
    anim.cancel();
  };
  anim.finished.then(
    () => {
      if (!alive) return;
      if (p.kind === "close") return finish();
      // Landed: wait for the sharp picture under the copy, then dissolve into it.
      const reveal = () => {
        if (!alive || pending !== p) return;
        hide(null);
        const fade = g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: "ease-out", fill: "forwards" });
        fade.finished.then(() => pending === p && finish(), () => {});
      };
      const img = fullImg();
      if (!img || (img.complete && img.naturalWidth)) return reveal();
      img.addEventListener("load", reveal, { once: true });
      img.addEventListener("error", reveal, { once: true });
      // A picture slow to come (Google Drive): show the placeholder rather than hold the copy forever.
      timer = window.setTimeout(reveal, 1500);
    },
    () => {},
  );
  return true;
}

/** Starts the flight once the new view is laid out, before it is painted. Use once, in the app. */
export function useHero() {
  const view = useStore((s) => s.view);
  useLayoutEffect(() => {
    const p = pending;
    if (!p) return;
    if ((p.kind === "open") !== (view === "single")) return;
    if (!launch(p)) finish();
  }, [view]);
}

/** Call once when the app starts. */
export function installHero(): () => void {
  viewChangeHooks.push(before);
  return () => {
    finish();
    const i = viewChangeHooks.indexOf(before);
    if (i >= 0) viewChangeHooks.splice(i, 1);
  };
}
