// Tooltips drawn by the app, in the theme's colors, instead of the system's.
//
// Every element keeps using the ordinary `title` attribute. The first time the pointer comes over
// one, its text moves to `data-tip` (so the system tooltip never shows) and this module shows it
// after a short wait. Once a tooltip is up, moving to the next button shows its tooltip at once.

const DELAY_MS = 650;
/** After a tooltip hides, others show without waiting for this long. */
const WARM_MS = 400;
const GAP = 8;

let tip: HTMLDivElement | null = null;
let target: HTMLElement | null = null;
let timer = 0;
let hiddenAt = 0;

function tipFor(el: Element | null): HTMLElement | null {
  const found = el?.closest?.("[title], [data-tip]") as HTMLElement | null;
  if (!found) return null;
  const title = found.getAttribute("title");
  if (title !== null) {
    if (title) found.dataset.tip = title;
    else delete found.dataset.tip;
    found.removeAttribute("title");
  }
  return found.dataset.tip ? found : null;
}

function place(el: HTMLElement) {
  if (!tip) return;
  const text = el.dataset.tip ?? "";
  tip.textContent = text;
  tip.style.left = "0px";
  tip.style.top = "0px";
  tip.classList.add("on");
  const r = el.getBoundingClientRect();
  const t = tip.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // Below the element, centered; above it when there is no room below.
  let top = r.bottom + GAP;
  if (top + t.height > vh - 6) top = r.top - GAP - t.height;
  // Elements in a vertical list (the sidebar): beside it reads better than below.
  if (el.closest(".sidebar") && r.right + GAP + t.width < vw - 6 && r.width > 120) {
    top = r.top + (r.height - t.height) / 2;
    tip.style.left = `${Math.round(r.right + GAP)}px`;
    tip.style.top = `${Math.round(Math.min(Math.max(6, top), vh - t.height - 6))}px`;
    return;
  }
  let left = r.left + r.width / 2 - t.width / 2;
  left = Math.min(Math.max(6, left), vw - t.width - 6);
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(Math.max(6, top))}px`;
}

function hide() {
  clearTimeout(timer);
  if (tip?.classList.contains("on")) hiddenAt = Date.now();
  tip?.classList.remove("on");
  target = null;
}

function onOver(e: MouseEvent) {
  const el = tipFor(e.target as Element);
  if (el === target) return;
  clearTimeout(timer);
  const wasShowing = !!tip?.classList.contains("on");
  if (wasShowing) hiddenAt = Date.now();
  tip?.classList.remove("on");
  target = el;
  if (!el) return;
  const warm = wasShowing || Date.now() - hiddenAt < WARM_MS;
  timer = window.setTimeout(
    () => {
      // The element may have gone (a menu closed) or lost its text.
      if (target === el && el.isConnected && el.dataset.tip) place(el);
    },
    warm ? 0 : DELAY_MS,
  );
}

/** Start drawing tooltips. Returns a function that stops. */
export function installTooltips(): () => void {
  tip = document.createElement("div");
  tip.className = "app-tip";
  tip.setAttribute("role", "tooltip");
  document.body.appendChild(tip);
  const onOut = (e: MouseEvent) => {
    if (!e.relatedTarget) hide();
  };
  const onDown = () => {
    hide();
    hiddenAt = 0;
  };
  document.addEventListener("mouseover", onOver, true);
  document.addEventListener("mouseout", onOut, true);
  document.addEventListener("pointerdown", onDown, true);
  document.addEventListener("wheel", hide, { capture: true, passive: true });
  document.addEventListener("scroll", hide, true);
  window.addEventListener("keydown", onDown, true);
  window.addEventListener("blur", hide);
  return () => {
    hide();
    tip?.remove();
    tip = null;
    document.removeEventListener("mouseover", onOver, true);
    document.removeEventListener("mouseout", onOut, true);
    document.removeEventListener("pointerdown", onDown, true);
    document.removeEventListener("wheel", hide, true);
    document.removeEventListener("scroll", hide, true);
    window.removeEventListener("keydown", onDown, true);
    window.removeEventListener("blur", hide);
  };
}
