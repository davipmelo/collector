export const isMac = navigator.userAgent.includes("Mac");

/** The key that turns the mouse wheel into zoom: ⌘ on macOS, Alt on Windows. */
export function isZoomWheel(e: { metaKey: boolean; altKey: boolean }) {
  return isMac ? e.metaKey : e.altKey;
}

/** True while the space bar is held (for panning a zoomed image). */
let spaceDown = false;
export function isSpaceDown() {
  return spaceDown;
}
const listeners = new Set<(down: boolean) => void>();
export function onSpace(fn: (down: boolean) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
function setSpace(v: boolean) {
  if (v === spaceDown) return;
  spaceDown = v;
  listeners.forEach((fn) => fn(v));
}
window.addEventListener("keydown", (e) => {
  const t = e.target as HTMLElement | null;
  const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
  if (e.key === " " && !typing) setSpace(true);
});
window.addEventListener("keyup", (e) => e.key === " " && setSpace(false));
window.addEventListener("blur", () => setSpace(false));
