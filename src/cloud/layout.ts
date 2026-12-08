// Where each tag sits in the Cloud: ForceAtlas2 (Jacomy et al., 2014, the layout of Gephi), in its
// LinLog mode, over the lines weighted by affinity (graph.ts). Tags push each other away (the more
// lines a tag has, the harder), lines pull the tags they join together (gently with distance, so
// groups of tags that go together end up tight and apart from the other groups), and gravity keeps
// it all together. Each tag's speed adapts on its own, so it settles without shaking. Then it is
// brought to a scale where names fit and nothing overlaps.
//
// It runs in the worker, once, until it settles, and then stops: nothing moves while the Cloud is
// just being looked at. Positions from before are kept, so the Cloud looks the same from one
// day to the next; new tags are placed next to the tags they go with.

import type { GraphEdge } from "./graph";

export interface LayoutInput {
  N: number;
  radius: Float32Array;
  edges: GraphEdge[];
  /** Known positions (NaN where there is none). */
  x: Float64Array;
  y: Float64Array;
  /** Nodes that stay where they are (known positions). */
  fixed: Uint8Array;
  fresh: boolean;
  /** Known positions may move too (a part of the catalog, laid out from the whole one's places). */
  relax: boolean;
  /** Room between the tags (×). */
  spacing: number;
}

const THETA2 = 0.81; // Barnes–Hut accuracy (θ = 0.9), squared
const DIST_MAX2 = 900 * 900;

interface Cell {
  x0: number;
  y0: number;
  size: number;
  /** Sum of charges, and their weighted center. */
  q: number;
  cx: number;
  cy: number;
  /** A leaf holds one node (or several at the same spot). */
  node: number;
  more: number[] | null;
  kids: (Cell | null)[] | null;
}

function cell(x0: number, y0: number, size: number): Cell {
  return { x0, y0, size, q: 0, cx: 0, cy: 0, node: -1, more: null, kids: null };
}

function insert(c: Cell, i: number, x: Float64Array, y: Float64Array, depth = 0) {
  if (c.kids) {
    const h = c.size / 2;
    const k = (x[i] >= c.x0 + h ? 1 : 0) + (y[i] >= c.y0 + h ? 2 : 0);
    if (!c.kids[k]) c.kids[k] = cell(c.x0 + (k & 1 ? h : 0), c.y0 + (k & 2 ? h : 0), h);
    insert(c.kids[k]!, i, x, y, depth + 1);
    return;
  }
  if (c.node < 0) {
    c.node = i;
    return;
  }
  // Two nodes in one leaf: split it, unless they are (almost) at the same spot.
  if (depth > 24 || (Math.abs(x[c.node] - x[i]) < 1e-6 && Math.abs(y[c.node] - y[i]) < 1e-6)) {
    (c.more ??= []).push(i);
    return;
  }
  const old = c.node;
  const more = c.more;
  c.node = -1;
  c.more = null;
  c.kids = [null, null, null, null];
  insert(c, old, x, y, depth);
  if (more) for (const m of more) insert(c, m, x, y, depth);
  insert(c, i, x, y, depth);
}

function accumulate(c: Cell, q: Float64Array, x: Float64Array, y: Float64Array) {
  let sq = 0,
    sx = 0,
    sy = 0;
  if (c.kids) {
    for (const k of c.kids) {
      if (!k) continue;
      accumulate(k, q, x, y);
      const w = Math.abs(k.q);
      sq += k.q;
      sx += k.cx * w;
      sy += k.cy * w;
    }
    const w = Math.abs(sq) || 1;
    c.q = sq;
    c.cx = sx / w;
    c.cy = sy / w;
    return;
  }
  const list = c.node >= 0 ? [c.node, ...(c.more ?? [])] : [];
  for (const i of list) {
    const w = Math.abs(q[i]);
    sq += q[i];
    sx += x[i] * w;
    sy += y[i] * w;
  }
  const w = Math.abs(sq) || 1;
  c.q = sq;
  c.cx = sx / w;
  c.cy = sy / w;
}

function repel(c: Cell, i: number, x: Float64Array, y: Float64Array, q: Float64Array, alpha: number, vx: Float64Array, vy: Float64Array, maxD2 = DIST_MAX2) {
  if (!c.q) return;
  let dx = c.cx - x[i],
    dy = c.cy - y[i];
  let d2 = dx * dx + dy * dy;
  const leaf = !c.kids;
  if (!leaf && (c.size * c.size) / (d2 || 1e-9) >= THETA2) {
    for (const k of c.kids!) if (k) repel(k, i, x, y, q, alpha, vx, vy, maxD2);
    return;
  }
  if (leaf && c.node === i && !c.more) return;
  if (d2 > maxD2) return;
  if (d2 < 1e-4) {
    // Same spot: nudge apart in a direction that depends on the node, so it is repeatable.
    dx = Math.cos(i * 2.399) * 0.01;
    dy = Math.sin(i * 2.399) * 0.01;
    d2 = dx * dx + dy * dy;
  }
  // A leaf counts only the others in it.
  const charge = leaf && (c.node === i || c.more?.includes(i)) ? c.q - q[i] : c.q;
  const f = (charge * alpha) / d2;
  vx[i] += dx * f;
  vy[i] += dy * f;
}

/** Places the nodes; returns x, y. */
export function layout(inp: LayoutInput): { x: Float64Array; y: Float64Array; moved: boolean } {
  const { N, radius, edges } = inp;
  const x = inp.x,
    y = inp.y;
  const fixed = inp.fixed;
  if (!N) return { x, y, moved: false };
  const sp = Math.max(0.4, Math.min(3, inp.spacing || 1));
  const maxR = Math.max(...radius);

  // New tags start next to the tags they go with (closest first); with none, on a spiral.
  const adj: { j: number; w: number }[][] = Array.from({ length: N }, () => []);
  for (const e of edges) {
    adj[e.a].push({ j: e.b, w: e.aff });
    adj[e.b].push({ j: e.a, w: e.aff });
  }
  const order = [...Array(N).keys()].sort((a, b) => radius[b] - radius[a]);
  let spiral = 0;
  const known = fixed.reduce((n, v) => n + v, 0);
  let anyNew = false;
  const isNew = new Uint8Array(N);
  for (const i of order) {
    if (!inp.fresh && Number.isFinite(x[i])) continue;
    anyNew = true;
    isNew[i] = 1;
    let sx = 0,
      sy = 0,
      m = 0;
    if (!inp.fresh)
      for (const { j, w } of adj[i])
        if (Number.isFinite(x[j])) {
          const k = 0.1 + w;
          sx += x[j] * k;
          sy += y[j] * k;
          m += k;
        }
    if (m) {
      const a = i * 2.399;
      x[i] = sx / m + Math.cos(a) * (radius[i] + 24) * sp;
      y[i] = sy / m + Math.sin(a) * (radius[i] + 24) * sp;
    } else {
      // Sunflower spiral: big tags near the middle. Around the known ones when there are some.
      const k = spiral++ + (inp.fresh ? 0 : known);
      const r = 26 * Math.sqrt(k + 0.5);
      x[i] = Math.cos(k * 2.399963) * r;
      y[i] = Math.sin(k * 2.399963) * r;
    }
  }
  if (!anyNew && !inp.fresh && !inp.relax) return { x, y, moved: false };

  // A few new tags in a Cloud laid out before: the others stay where they are, the new ones only
  // make room for themselves.
  if (!inp.fresh && !inp.relax && known > 0) {
    const mob = new Float64Array(N);
    for (let i = 0; i < N; i++) mob[i] = isNew[i] ? 1 : 0;
    for (let k = 0; k < 40; k++) collide(N, x, y, radius, mob, maxR, sp);
    return { x, y, moved: true };
  }

  // The whole layout (or a part of the catalog settling from the whole one's places).
  const iters = inp.fresh || known === 0 ? (N > 3000 ? 400 : N > 1000 ? 600 : 900) : 250;
  forceAtlas2(N, edges, x, y, iters);
  toScale(N, x, y, radius, sp);
  const mob = new Float64Array(N).fill(1);
  for (let k = 0; k < 60; k++) collide(N, x, y, radius, mob, maxR, sp);
  return { x, y, moved: true };
}

/** ForceAtlas2, LinLog mode. Big tags are kept from pulling everything to them by the affinity weights (graph.ts). */
function forceAtlas2(N: number, edges: GraphEdge[], x: Float64Array, y: Float64Array, iters: number) {
  const KR = 10; // repulsion
  const KG = 1; // gravity (strong: grows with distance, keeps far groups from drifting off)
  const mass = new Float64Array(N).fill(1);
  for (const e of edges) (mass[e.a]++, mass[e.b]++);
  const W = edges.map((e) => Math.max(e.aff, 0.02));

  // Centered on the tags' own middle (a part of the catalog starts where the whole one put it).
  let cx = 0,
    cy = 0;
  for (let i = 0; i < N; i++) (cx += x[i], cy += y[i]);
  cx /= N;
  cy /= N;
  for (let i = 0; i < N; i++) (x[i] -= cx, y[i] -= cy);

  const fx = new Float64Array(N),
    fy = new Float64Array(N),
    ox = new Float64Array(N),
    oy = new Float64Array(N);
  let speed = 1,
    efficiency = 1;
  for (let it = 0; it < iters; it++) {
    ox.set(fx);
    oy.set(fy);
    fx.fill(0);
    fy.fill(0);

    // Repulsion: kr · mass_i · mass_j / d (Barnes–Hut).
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (let i = 0; i < N; i++) {
      if (x[i] < x0) x0 = x[i];
      if (y[i] < y0) y0 = y[i];
      if (x[i] > x1) x1 = x[i];
      if (y[i] > y1) y1 = y[i];
    }
    const root = cell(x0 - 1, y0 - 1, Math.max(x1 - x0, y1 - y0) + 2);
    for (let i = 0; i < N; i++) insert(root, i, x, y);
    accumulate(root, mass, x, y);
    for (let i = 0; i < N; i++) repel(root, i, x, y, mass, -KR * mass[i], fx, fy, Infinity);

    // Gravity toward the middle.
    for (let i = 0; i < N; i++) {
      fx[i] -= x[i] * KG * mass[i] * 0.002;
      fy[i] -= y[i] * KG * mass[i] * 0.002;
    }

    // Attraction along the lines: weight · log(1 + d).
    for (let k = 0; k < edges.length; k++) {
      const { a, b } = edges[k];
      const dx = x[a] - x[b],
        dy = y[a] - y[b];
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1e-9) continue;
      const f = (-W[k] * Math.log(1 + d)) / d;
      fx[a] += dx * f;
      fy[a] += dy * f;
      fx[b] -= dx * f;
      fy[b] -= dy * f;
    }

    // Adaptive speed: as fast as the layout can go without its tags swinging back and forth.
    let swing = 0,
      traction = 0;
    for (let i = 0; i < N; i++) {
      swing += mass[i] * Math.hypot(ox[i] - fx[i], oy[i] - fy[i]);
      traction += (mass[i] * Math.hypot(ox[i] + fx[i], oy[i] + fy[i])) / 2;
    }
    const est = 0.05 * Math.sqrt(N);
    let jt = Math.max(Math.sqrt(est), Math.min(10, (est * traction) / (N * N)));
    if (swing / traction > 2) {
      if (efficiency > 0.05) efficiency *= 0.5;
      jt = Math.max(jt, 1);
    }
    const target = swing ? (jt * efficiency * traction) / swing : speed;
    if (swing > jt * traction) {
      if (efficiency > 0.05) efficiency *= 0.7;
    } else if (speed < 1000) efficiency *= 1.3;
    speed += Math.min(target - speed, 0.5 * speed);

    for (let i = 0; i < N; i++) {
      const sw = mass[i] * Math.hypot(ox[i] - fx[i], oy[i] - fy[i]);
      const factor = speed / (1 + Math.sqrt(speed * sw));
      x[i] += fx[i] * factor;
      y[i] += fy[i] * factor;
    }
  }
  for (let i = 0; i < N; i++) (x[i] += cx, y[i] += cy);
}

/**
 * Brings the layout to the Cloud's scale: tags that are next to each other end up about a name's
 * room apart (× spacing). Overlaps are cleared after.
 */
function toScale(N: number, x: Float64Array, y: Float64Array, radius: Float32Array, sp: number) {
  if (N < 2) return;
  // Distance from each tag to its nearest one (a sample of tags when there are many).
  const step = Math.max(1, Math.floor(N / 1500));
  const near: number[] = [];
  for (let i = 0; i < N; i += step) {
    let best = Infinity;
    for (let j = 0; j < N; j++) {
      if (j === i) continue;
      const d = (x[j] - x[i]) ** 2 + (y[j] - y[i]) ** 2;
      if (d < best) best = d;
    }
    near.push(Math.sqrt(best));
  }
  near.sort((a, b) => a - b);
  const median = near[Math.floor(near.length / 2)] || 1;
  const rs = [...radius].sort((a, b) => a - b);
  const want = (2 * rs[Math.floor(N / 2)] + 30) * sp;
  const k = want / median;
  let cx = 0,
    cy = 0;
  for (let i = 0; i < N; i++) (cx += x[i], cy += y[i]);
  cx /= N;
  cy /= N;
  for (let i = 0; i < N; i++) {
    x[i] = cx + (x[i] - cx) * k;
    y[i] = cy + (y[i] - cy) * k;
  }
}

/** Pushes overlapping tags apart (a grid of cells, so it stays fast with many tags). */
function collide(N: number, x: Float64Array, y: Float64Array, radius: Float32Array, mob: Float64Array, maxR: number, sp = 1) {
  const PAD = 8 * sp;
  const size = 2 * maxR + PAD;
  const grid = new Map<number, number[]>();
  const key = (cx: number, cy: number) => cx * 73856093 + cy * 19349663;
  for (let i = 0; i < N; i++) {
    const k = key(Math.floor(x[i] / size), Math.floor(y[i] / size));
    const list = grid.get(k);
    if (list) list.push(i);
    else grid.set(k, [i]);
  }
  for (let i = 0; i < N; i++) {
    const cx = Math.floor(x[i] / size),
      cy = Math.floor(y[i] / size);
    for (let ox = -1; ox <= 1; ox++)
      for (let oy = -1; oy <= 1; oy++) {
        const list = grid.get(key(cx + ox, cy + oy));
        if (!list) continue;
        for (const j of list) {
          if (j <= i) continue;
          const dx = x[j] - x[i],
            dy = y[j] - y[i];
          const min = radius[i] + radius[j] + PAD;
          const d2 = dx * dx + dy * dy;
          if (d2 >= min * min) continue;
          const d = Math.sqrt(d2) || 1e-3;
          const push = ((min - d) / d) * 0.5;
          const wi = mob[i] + mob[j] ? mob[i] / (mob[i] + mob[j]) : 0.5,
            wj = 1 - wi;
          x[i] -= dx * push * wi;
          y[i] -= dy * push * wi;
          x[j] += dx * push * wj;
          y[j] += dy * push * wj;
        }
      }
  }
}
