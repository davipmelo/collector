// The Cloud's graph (0.5.0): tags are the points, and two tags are joined when items have both.
// Pure functions with no imports from the app, so the worker (worker.ts) can run them.
//
// Items are never points of the graph: with thousands of items the lines would be in the tens of
// thousands and say nothing. They are drawn only when asked for (tags picked, or one item focused).

/** What the worker is given: the tags of each item, as numbers (indices into `tags`). */
export interface GraphInput {
  /** Tag ids, in index order. */
  tags: string[];
  /** For item i, its tags are data[offsets[i]] … data[offsets[i + 1] - 1]. */
  offsets: Int32Array;
  data: Int32Array;
  /** Positions known from before (tag id → [x, y]); they are kept as far as possible. */
  prev: Record<string, [number, number]>;
  /** Lay everything out again from nothing (the Rearrange button). */
  fresh: boolean;
  /** A part of the catalog (a folder, a filter): let the known positions settle closer together. */
  relax: boolean;
  /** Strongest lines kept per tag. */
  topK: number;
  /** Room between the tags (×). */
  spacing: number;
}

export interface GraphEdge {
  a: number;
  b: number;
  /** Items that have both tags. */
  shared: number;
  /** How strongly they go together, 0–1 (shared / √(count a × count b)): how strong the line looks. */
  w: number;
  /**
   * Affinity, 0–1: how much more often they are together than chance would put them together
   * (normalized PMI, tempered when they share only a few items). A tag on nearly every item (a
   * hub) is with everything by chance, so its affinity to each tag is small. The layout and the
   * order lines are drawn in go by this.
   */
  aff: number;
}

export interface GraphResult {
  /** The tags with items, in node order. */
  ids: string[];
  /** Items with each tag. */
  counts: Int32Array;
  /** x, y of each node (world units). */
  pos: Float32Array;
  /** Radius of each node (world units). */
  radius: Float32Array;
  /** The lines the layout uses: each tag's closest few (by affinity). */
  edges: GraphEdge[];
  /**
   * Every pair of tags that share items, the most telling first: each tag's strongest line comes
   * before anyone's second one, and so on. The Cloud draws the first part of it ("Connections" %).
   */
  links: GraphEdge[];
  /** Pairs of tags that are almost always together: worth merging. */
  merges: { a: string; b: string; shared: number; ratio: number }[];
  /** Tags on a single item. */
  singles: string[];
  /** Items with no tag at all. */
  untagged: number;
  /** Whether the layout had to move anything (false: the positions given were kept). */
  moved: boolean;
  ms: number;
}

/** Tags this much together (Jaccard) are offered for merging. */
const MERGE_AT = 0.8;
/** Items with more tags than this count only their first ones for the lines (a pathological item can't flood the pairs). */
const MAX_TAGS_PER_ITEM = 48;
/** Lines kept for drawing at most (a huge catalog can have millions of pairs). */
const MAX_LINKS = 40000;
/** Lines each tag brings into the layout at most (its closest ones). */
const LAYOUT_PER_NODE = 12;

/** Normalized PMI, kept above 0 and tempered by how many items the two tags share. */
function affinity(shared: number, na: number, nb: number, n: number): number {
  if (shared >= n) return 0;
  const pab = shared / n;
  const npmi = Math.log(pab / ((na / n) * (nb / n))) / -Math.log(pab);
  return Math.max(0, Math.min(1, npmi)) * (shared / (shared + 2));
}

export function nodeRadius(count: number, max: number): number {
  return 4 + 22 * Math.sqrt(count / Math.max(1, max));
}

export function buildGraph(inp: GraphInput): Omit<GraphResult, "pos" | "moved" | "ms"> {
  const TOP_PER_NODE = Math.max(1, Math.min(12, Math.round(inp.topK || 4)));
  const T = inp.tags.length;
  const n = inp.offsets.length - 1;
  const count = new Int32Array(T);
  const pairs = new Map<number, number>();
  let untagged = 0;
  for (let i = 0; i < n; i++) {
    const s = inp.offsets[i],
      e = Math.min(inp.offsets[i + 1], s + MAX_TAGS_PER_ITEM);
    if (e === s) {
      untagged++;
      continue;
    }
    for (let j = s; j < inp.offsets[i + 1]; j++) count[inp.data[j]]++;
    for (let j = s; j < e; j++) {
      const a = inp.data[j];
      for (let k = j + 1; k < e; k++) {
        const b = inp.data[k];
        if (a === b) continue;
        const key = a < b ? a * T + b : b * T + a;
        pairs.set(key, (pairs.get(key) ?? 0) + 1);
      }
    }
  }

  // Nodes: tags some item has.
  const node = new Int32Array(T).fill(-1);
  const ids: string[] = [];
  const counts: number[] = [];
  for (let t = 0; t < T; t++)
    if (count[t] > 0) {
      node[t] = ids.length;
      ids.push(inp.tags[t]);
      counts.push(count[t]);
    }
  const N = ids.length;
  const max = Math.max(1, ...counts);

  // A line between two tags that share only one item says little in a big catalog: ask for two.
  const minShared = n > 400 && N > 60 ? 2 : 1;
  const all: GraphEdge[] = [];
  const weak: GraphEdge[] = [];
  const merges: GraphResult["merges"] = [];
  for (const [key, shared] of pairs) {
    const ta = Math.floor(key / T),
      tb = key % T;
    const na = count[ta],
      nb = count[tb];
    const jac = shared / (na + nb - shared);
    if (jac >= MERGE_AT && Math.min(na, nb) >= 2)
      merges.push({ a: na >= nb ? inp.tags[ta] : inp.tags[tb], b: na >= nb ? inp.tags[tb] : inp.tags[ta], shared, ratio: jac });
    const e = { a: node[ta], b: node[tb], shared, w: shared / Math.sqrt(na * nb), aff: affinity(shared, na, nb, n) };
    if (shared < minShared) weak.push(e);
    else all.push(e);
  }

  // Each tag brings its closest few lines into the layout; a line stays if either end wants it.
  // A tag that is with others only by chance (no affinity to any) still keeps its two most shared
  // lines, faintly, so it sits near them and not off on its own.
  const byNode: GraphEdge[][] = Array.from({ length: N }, () => []);
  for (const e of all) {
    byNode[e.a].push(e);
    byNode[e.b].push(e);
  }
  const keep = new Set<GraphEdge>();
  const rank = new Map<GraphEdge, number>();
  for (const list of byNode) {
    list.sort((x, y) => y.aff - x.aff || y.shared - x.shared);
    const close = list.filter((e) => e.aff > 0).slice(0, Math.max(LAYOUT_PER_NODE, TOP_PER_NODE));
    if (close.length) for (const e of close) keep.add(e);
    else for (const e of [...list].sort((x, y) => y.shared - x.shared).slice(0, 2)) keep.add(e);
    for (let i = 0; i < list.length; i++) {
      const r = rank.get(list[i]);
      if (r === undefined || i < r) rank.set(list[i], i);
    }
  }
  // A tag whose items share no other tag twice (a tag on one item, say) still sits next to the
  // tags it is with: its lines to them count in the layout.
  const has = new Uint8Array(N);
  for (const e of keep) has[e.a] = has[e.b] = 1;
  const lone: GraphEdge[][] = Array.from({ length: N }, () => []);
  for (const e of weak) {
    if (!has[e.a]) lone[e.a].push(e);
    if (!has[e.b]) lone[e.b].push(e);
  }
  for (const list of lone) for (const e of list.sort((x, y) => y.aff - x.aff || y.shared - x.shared).slice(0, 3)) keep.add(e);
  const edges = [...keep];
  // For drawing: by how high each line ranks for either of its tags, then by affinity; the lines
  // between tags that share a single item (left out of the layout) come last.
  all.sort((x, y) => rank.get(x)! - rank.get(y)! || y.aff - x.aff);
  weak.sort((x, y) => y.aff - x.aff || y.w - x.w);
  const links = all.concat(weak).slice(0, MAX_LINKS);

  const radius = new Float32Array(N);
  for (let i = 0; i < N; i++) radius[i] = nodeRadius(counts[i], max);
  merges.sort((x, y) => y.ratio - x.ratio || y.shared - x.shared);
  return {
    ids,
    counts: Int32Array.from(counts),
    radius,
    edges,
    links,
    merges: merges.slice(0, 40),
    singles: ids.filter((_, i) => counts[i] === 1),
    untagged,
  };
}
