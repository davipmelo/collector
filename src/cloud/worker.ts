// The Cloud's background worker: builds the graph and lays it out away from the window's own
// thread, so the app never stutters while it works (see cloud/engine.ts).

import { buildGraph, type GraphInput, type GraphResult } from "./graph";
import { layout } from "./layout";

self.onmessage = (e: MessageEvent<{ seq: number; input: GraphInput }>) => {
  const { seq, input } = e.data;
  const t0 = performance.now();
  const g = buildGraph(input);
  const N = g.ids.length;
  const x = new Float64Array(N).fill(NaN),
    y = new Float64Array(N).fill(NaN);
  const fixed = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const p = input.prev[g.ids[i]];
    if (p && !input.fresh) {
      x[i] = p[0];
      y[i] = p[1];
      fixed[i] = 1;
    }
  }
  const r = layout({ N, radius: g.radius, edges: g.edges, x, y, fixed, fresh: input.fresh, relax: input.relax, spacing: input.spacing });
  const pos = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    pos[2 * i] = r.x[i];
    pos[2 * i + 1] = r.y[i];
  }
  const out: GraphResult = { ...g, pos, moved: r.moved, ms: performance.now() - t0 };
  (self as unknown as Worker).postMessage({ seq, out }, [pos.buffer, g.counts.buffer, g.radius.buffer]);
};
