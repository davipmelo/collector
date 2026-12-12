// How much the app moves (0.7.0): Settings → General → Animations.
//
// - Off: nothing moves (spinners and progress bars still show that work is going on).
// - Fast: the default; short, quiet movements that help follow what changed.
// - Fancy: a little longer and springier, with extra touches (things blur in, lists cascade,
//   the gallery slides into place even when many items move).
//
// Until the user picks one, the app follows the system's "reduce motion": Off when it is on,
// Fast otherwise. The level is put on <html data-motion="…">, where the CSS reads it (the
// durations and curves are variables there, see "motion" in styles.css); code that animates by
// itself asks `motionLevel()`.
//
// Everything that moves only changes position, scale or opacity, which the graphics card does
// on its own, so even a modest computer keeps up.

import { useEffect } from "react";
import { flushSync } from "react-dom";
import { useStore } from "./store";

export type Motion = "off" | "fast" | "fancy";

const reduceQuery = () => window.matchMedia("(prefers-reduced-motion: reduce)");

/** The level for a saved choice (none saved: from the system's "reduce motion"). */
export function resolveMotion(pref: Motion | undefined): Motion {
  if (pref === "off" || pref === "fast" || pref === "fancy") return pref;
  return reduceQuery().matches ? "off" : "fast";
}

export function applyMotion(level: Motion) {
  document.documentElement.dataset.motion = level;
}

/** The level now in effect. */
export function motionLevel(): Motion {
  return (document.documentElement.dataset.motion as Motion) || "fast";
}

/** Keeps <html data-motion> in step with the setting (and with the system, while it is not set). */
export function useMotion() {
  const pref = useStore((s) => s.prefs.motion);
  useEffect(() => {
    const q = reduceQuery();
    const apply = () => applyMotion(resolveMotion(pref));
    apply();
    q.addEventListener("change", apply);
    return () => q.removeEventListener("change", apply);
  }, [pref]);
}

type VT = { finished: Promise<void> };
type DocVT = Document & { startViewTransition?: (cb: () => void) => VT };

/**
 * Runs `change` (a state update that redraws part of the window) as a view transition: the
 * browser takes a picture of the window before and after and blends one into the other, and
 * elements given the same `view-transition-name` on both sides move from one place to the other
 * (a thumbnail growing into the open picture). Where it isn't supported, or with Off, the change
 * just happens.
 */
export function viewTransition(change: () => void, kind?: string): Promise<void> {
  const doc = document as DocVT;
  if (motionLevel() === "off" || !doc.startViewTransition) {
    change();
    return Promise.resolve();
  }
  const root = document.documentElement;
  if (kind) root.dataset.vt = kind;
  try {
    const vt = doc.startViewTransition(() => flushSync(change));
    return vt.finished.catch(() => {}).finally(() => {
      if (root.dataset.vt === kind) delete root.dataset.vt;
    });
  } catch {
    change();
    return Promise.resolve();
  }
}
