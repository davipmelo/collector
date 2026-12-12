// The Cloud's motion (0.5.0): springs instead of fixed-length tweens, like the system animations
// on macOS. A spring has no set duration: it heads for its target with the speed it already has,
// so a click in the middle of a movement turns it smoothly instead of starting over.

/** Animations turned Off in Settings (see src/motion.ts): everything lands at once. */
const motionOff = () => typeof document !== "undefined" && document.documentElement.dataset.motion === "off";
function snap(x: Float32Array, v: Float32Array | null, t: Float32Array): boolean {
  x.set(t);
  v?.fill(0);
  return false;
}

/** Points: quick, with a hint of overshoot. */
export const POINT_SPRING = { k: 170, zeta: 0.82 };
/** Camera: a little slower and with no overshoot (a bouncing view is tiring). */
export const CAMERA_SPRING = { k: 120, zeta: 1 };

/**
 * Moves x (with speed v) toward t, for every value in the arrays, over dt seconds. Returns
 * whether anything is still moving; values that arrived are snapped to their targets.
 */
export function stepSprings(x: Float32Array, v: Float32Array, t: Float32Array, dt: number, sp = POINT_SPRING, eps = 0.02): boolean {
  if (motionOff()) return snap(x, v, t);
  const c = 2 * sp.zeta * Math.sqrt(sp.k);
  // Small steps keep a stiff spring steady whatever the frame rate.
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  let moving = false;
  for (let i = 0; i < x.length; i++) {
    let xi = x[i],
      vi = v[i];
    const ti = t[i];
    if (vi === 0 && xi === ti) continue;
    for (let s = 0; s < steps; s++) {
      vi += (-sp.k * (xi - ti) - c * vi) * h;
      xi += vi * h;
    }
    if (Math.abs(xi - ti) < eps && Math.abs(vi) < eps * 4) {
      xi = ti;
      vi = 0;
    } else moving = true;
    x[i] = xi;
    v[i] = vi;
  }
  return moving;
}

/** Eases x toward t (fades, sizes): no overshoot, about 90% of the way in `ms`. */
export function approach(x: Float32Array, t: Float32Array, dt: number, ms = 260, eps = 0.003): boolean {
  if (motionOff()) return snap(x, null, t);
  const f = 1 - Math.exp((-dt * 1000 * 2.3) / ms);
  let moving = false;
  for (let i = 0; i < x.length; i++) {
    const d = t[i] - x[i];
    if (d === 0) continue;
    if (Math.abs(d) < eps) x[i] = t[i];
    else {
      x[i] += d * f;
      moving = true;
    }
  }
  return moving;
}
