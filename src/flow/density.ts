// 2-D binning / KDE smoothing / downsampling for the flow viewer — pure
// functions over Float32Arrays, no store access. Full-data computation
// underneath; only the *plotted* points are ever capped (see
// FLOW_SCATTER_CAP).

/** The most dots any flow plot draws — the same cap as the SVG scatter
 *  (XY_SCATTER_MAX_POINTS, src/views/graphs/xy-scatter.ts). At 100k events
 *  a plot never draws points 1:1: the density grid carries the full data
 *  and the scatter overlay is capped/downsampled. */
export const FLOW_SCATTER_CAP = 5000;
export const FLOW_BIN_LIMITS = { min: 8, max: 256 } as const;
export const FLOW_DOWNSAMPLE_LIMITS = { min: 100, max: FLOW_SCATTER_CAP } as const;

export function boundedFlowCount(value: unknown, { min, max }: { min: number; max: number }): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.round(Math.min(max, Math.max(min, value)))
    : undefined;
}

/** The cap a scatter overlay actually draws. A positive finite cap clamps
 *  to FLOW_DOWNSAMPLE_LIMITS ([100, 5000]); a missing, non-finite, or
 *  non-positive cap is garbage from a file or caller, not a request for the
 *  minimum — fall back to the default FLOW_SCATTER_CAP. (bug138: a raw
 *  `downsampleCap: -5` drew an empty trace, `100000` drew past the cap.) */
export function effectiveDownsampleCap(cap: unknown): number {
  return typeof cap === "number" && Number.isFinite(cap) && cap > 0
    ? boundedFlowCount(cap, FLOW_DOWNSAMPLE_LIMITS) ?? FLOW_SCATTER_CAP
    : FLOW_SCATTER_CAP;
}

/** Finite min/max of a column; [0, 0] when it holds no finite value. */
export function finiteRange(values: Float32Array): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (let r = 0; r < values.length; r++) {
    const v = values[r];
    if (Number.isFinite(v)) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  return min === Infinity ? [0, 0] : [min, max];
}

/** Linear bin edges over [lo, hi] (a zero-width range widens by ±0.5 so a
 *  constant column still bins). */
export function linearEdges(lo: number, hi: number, bins: number): number[] {
  const [a, b] = hi > lo ? [lo, hi] : [lo - 0.5, hi + 0.5];
  const edges: number[] = [];
  const span = b - a;
  // A span past the finite range (e.g. [-1e308, 1e308]) makes `b - a`
  // Infinity and the naive form NaN at every interior edge; the
  // weighted form stays finite. Finite spans keep the exact naive
  // arithmetic, so ordinary edges are bit-identical to before.
  for (let i = 0; i <= bins; i++) {
    const t = i / bins;
    edges.push(Number.isFinite(span) ? a + (span * i) / bins : a * (1 - t) + b * t);
  }
  return edges;
}

export function binCenters(edges: number[]): number[] {
  const centers: number[] = [];
  for (let i = 0; i + 1 < edges.length; i++) {
    const sum = edges[i] + edges[i + 1];
    // Adjacent edges near ±1e308 sum to Infinity; the halved form
    // stays finite. Finite sums keep the exact naive arithmetic.
    centers.push(Number.isFinite(sum) ? sum / 2 : edges[i] / 2 + edges[i + 1] / 2);

  }
  return centers;
}

/** Sanitize an explicit binning range against the data's finite range
 *  (bug16-C1): a non-finite endpoint takes the data's endpoint on the
 *  same side, an inverted range swaps. Without this a crafted range
 *  produced zero-width/NaN edges — bin2D threw on a NaN bin index
 *  (inverted) or silently lost every event (NaN-ended) — breaking
 *  the "every finite event lands in exactly one bin" invariant.
 *  Ordinary caller ranges (finite, ordered) pass through untouched. */
function saneRange(range: [number, number] | undefined, data: Float32Array): [number, number] {
  const [dLo, dHi] = finiteRange(data);
  if (!range) return [dLo, dHi];
  let [lo, hi] = range;
  if (!Number.isFinite(lo)) lo = dLo;
  if (!Number.isFinite(hi)) hi = dHi;
  return hi < lo ? [hi, lo] : [lo, hi];
}

/** Fractional bin position of v over [lo, hi] split into `bins`.
 *  A span past the finite range (linearEdges' [-1e308, 1e308] case)
 *  makes the width Infinity: every event collapsed to bin 0 (and a
 *  NaN index at the endpoint), destroying the distribution the
 *  finite edges were computed to preserve. The scaled form divides
 *  by `bins` first, so no intermediate overflows; finite spans keep
 *  the exact naive arithmetic, so ordinary positions are unchanged. */
const binPosition = (v: number, lo: number, hi: number, bins: number): number => {
  const width = (hi - lo) / bins;
  return Number.isFinite(width)
    ? (v - lo) / width
    : (v / bins - lo / bins) / ((hi / bins - lo / bins) / bins);
};

const binIndex = (v: number, lo: number, hi: number, bins: number): number => {
  const i = Math.floor(binPosition(v, lo, hi, bins));
  // !(i >= 0) also catches NaN (degenerate foreign range): the event
  // still lands in a bin, so total == sum of counts holds.
  let index = !(i >= 0) ? 0 : i >= bins ? bins - 1 : i;
  if (Number.isFinite(lo) && Number.isFinite(hi) && !Number.isFinite((hi - lo) / bins)) {
    // Span-overflow range: the scaled position rounds offsets far
    // below the range magnitude away (v=-5 over [-1e308, 1e308]
    // computes position exactly 4 of 8), losing which side of an
    // edge the value falls on. Re-check against the weighted edges
    // linearEdges produced — comparisons keep the side even when
    // the position cannot represent the offset.
    const edge = (k: number): number => {
      const t = k / bins;
      return lo * (1 - t) + hi * t;
    };
    while (index > 0 && v < edge(index)) index--;
    while (index < bins - 1 && v >= edge(index + 1)) index++;
  }
  return index;

};

export interface Bin2DResult {
  /** counts[yBin][xBin] — rows are Y bins, so a Plotly heatmap/contour's
   *  z reads straight off. */
  counts: number[][];
  xEdges: number[];
  yEdges: number[];
  /** Events binned (== x.length when every pair is finite). */
  total: number;
  /** Pairs skipped for a non-finite coordinate. */
  skipped: number;
}

/** Bin (x, y) event pairs onto a binsX × binsY grid. Ranges default to the
 *  data's finite min/max. Every finite pair lands in exactly one bin. */
export function bin2D(
  x: Float32Array,
  y: Float32Array,
  binsX: number,
  binsY: number,
  xRange?: [number, number],
  yRange?: [number, number],
): Bin2DResult {
  const n = Math.min(x.length, y.length);
  // bug138: bins arrive raw from callers (a file's flowBins, a plot's
  // opts.bins) — clamp to [8, 256] here so no caller can throw on a
  // negative count or allocate a 10^10-cell grid on a huge one.
  const bx = boundedFlowCount(binsX, FLOW_BIN_LIMITS) ?? 64;
  const by = boundedFlowCount(binsY, FLOW_BIN_LIMITS) ?? 64;
  const [xLo, xHi] = saneRange(xRange, x);
  const [yLo, yHi] = saneRange(yRange, y);
  const xEdges = linearEdges(xLo, xHi, bx);
  const yEdges = linearEdges(yLo, yHi, by);
  const counts: number[][] = Array.from({ length: by }, () => new Array<number>(bx).fill(0));
  let total = 0;
  let skipped = 0;
  for (let r = 0; r < n; r++) {
    const xv = x[r];
    const yv = y[r];
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) {
      skipped++;
      continue;
    }
    counts[binIndex(yv, yEdges[0], yEdges[by], by)][binIndex(xv, xEdges[0], xEdges[bx], bx)]++;
    total++;
  }
  return { counts, xEdges, yEdges, total, skipped };
}

/** Separable Gaussian blur of a count grid (the KDE: binning + smoothing).
 *  Boundary-corrected by reflecting the DATA across each domain edge (the
 *  edge cell repeats — numpy's `symmetric` mode, a mirror across the
 *  boundary, not across the edge cell's centre): kernel mass that would
 *  fall outside the grid folds back in, so the total mass is preserved
 *  exactly and a constant grid stays constant. That matters for flow data,
 *  whose populations hug the low edge of a linear range — a renormalised
 *  blur silently loses a fifth of the events there, and a centre-mirror
 *  loses three fifths of a corner peak. */
export function smoothGrid(counts: number[][], sigma: number): number[][] {
  const rows = counts.length;
  const cols = counts[0]?.length ?? 0;
  if (rows === 0 || cols === 0) return [];
  if (!Number.isFinite(sigma) || sigma <= 0) return counts.map((row) => [...row]);
  // Bound the kernel by the grid extent (bug138 pattern): a sigma far
  // larger than the grid makes the kernel span millions of entries —
  // seconds of loop per cell, or a RangeError past the array-length
  // cap — for a blur that is already flat. Clamping to the larger grid
  // dimension keeps such a sigma at ~global-mean smoothing; sigmas at
  // or below the grid extent (every real caller) are bit-identical.
  const effectiveSigma = Math.min(sigma, Math.max(rows, cols));
  const radius = Math.ceil(3 * effectiveSigma);
  const kernel: number[] = [];
  for (let d = -radius; d <= radius; d++) {
    const offset = d / effectiveSigma;
    kernel.push(Math.exp(-0.5 * offset * offset));
  }
  const kernelSum = kernel.reduce((s, w) => s + w, 0);
  const blur1D = (line: number[]): number[] => {
    if (line.length <= 1) return [...line];
    // Fold offsets across both edges even when the kernel spans the line more than once.
    const period = 2 * line.length;
    const sym = (k: number): number => {
      const folded = ((k % period) + period) % period;
      return folded < line.length ? folded : period - 1 - folded;
    };
    return line.map((_, i) => {
      let sum = 0;
      for (let d = -radius; d <= radius; d++) sum += kernel[d + radius] * line[sym(i + d)];
      return sum / kernelSum;
    });
  };
  const across = counts.map(blur1D);
  const out: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let c = 0; c < cols; c++) {
    const column = blur1D(across.map((row) => row[c]));
    for (let r = 0; r < rows; r++) out[r][c] = column[r];
  }
  return out;
}

/** Per-event density in [0, 1]: the smoothed grid, bilinearly interpolated
 *  at each event's bin position and normalised by the grid's peak. A
 *  non-finite coordinate scores 0. */
export function pointDensities(
  x: Float32Array,
  y: Float32Array,
  smoothed: number[][],
  xEdges: number[],
  yEdges: number[],
): Float32Array {
  const out = new Float32Array(Math.min(x.length, y.length));
  const rows = smoothed.length;
  const cols = smoothed[0]?.length ?? 0;
  if (rows === 0 || cols === 0) return out;
  let peak = 0;
  for (const row of smoothed) for (const v of row) if (v > peak) peak = v;
  if (peak <= 0) return out;
  const xLo = xEdges[0];
  const xHi = xEdges[xEdges.length - 1];
  const yLo = yEdges[0];
  const yHi = yEdges[yEdges.length - 1];
  const at = (fx: number, fy: number): number => {
    const x0 = Math.max(0, Math.min(cols - 1, Math.floor(fx)));
    const y0 = Math.max(0, Math.min(rows - 1, Math.floor(fy)));
    const x1 = Math.min(cols - 1, x0 + 1);
    const y1 = Math.min(rows - 1, y0 + 1);
    const tx = Math.max(0, Math.min(1, fx - x0));
    const ty = Math.max(0, Math.min(1, fy - y0));
    const top = smoothed[y0][x0] * (1 - tx) + smoothed[y0][x1] * tx;
    const bottom = smoothed[y1][x0] * (1 - tx) + smoothed[y1][x1] * tx;
    return top * (1 - ty) + bottom * ty;
  };
  for (let r = 0; r < out.length; r++) {
    const xv = x[r];
    const yv = y[r];
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) {
      out[r] = 0;
      continue;
    }
    const fx = binPosition(xv, xLo, xHi, cols) - 0.5;
    const fy = binPosition(yv, yLo, yHi, rows) - 0.5;
    // Degenerate edges (zero/NaN span from a foreign grid) make fx/fy
    // non-finite; score 0 like a non-finite coordinate instead of
    // indexing the grid at NaN (which threw / propagated NaN).
    out[r] = Number.isFinite(fx) && Number.isFinite(fy) ? at(fx, fy) / peak : 0;
  }
  return out;
}

/** Deterministic downsample: the first `cap` stride positions over n
 *  events (evenly spread, so ordered populations stay proportional). A
 *  sample at or under the cap is returned whole, never padded. `_seed` is
 *  reserved for a future random mode; stride sampling is seed-independent. */
export function downsampleIndices(n: number, cap: number, _seed = 0): Uint32Array {
  // bug138: the cap is clamped to the flow limits here (invalid caps fall
  // back to FLOW_SCATTER_CAP) so a raw file/caller value can neither empty
  // the trace (cap -5) nor draw past the cap (cap 100000).
  const effective = effectiveDownsampleCap(cap);
  if (n <= 0) return new Uint32Array(0);
  if (n <= effective) return Uint32Array.from({ length: n }, (_, i) => i);
  const step = n / effective;
  return Uint32Array.from({ length: effective }, (_, i) => Math.floor(i * step));
}

export interface Histogram1DResult {
  edges: number[];
  counts: number[];
  total: number;
}

/** 1-D histogram over finite values; ranges default to the data's min/max. */
export function histogram1D(values: Float32Array, binCount: number, range?: [number, number]): Histogram1DResult {
  // bug138: clamp the raw bin count to [8, 256] — a negative count threw
  // RangeError, a huge one allocated an unbounded array.
  const bins = boundedFlowCount(binCount, FLOW_BIN_LIMITS) ?? 32;
  const [lo, hi] = saneRange(range, values);
  const edges = linearEdges(lo, hi, bins);
  const counts = new Array<number>(bins).fill(0);
  let total = 0;
  for (let r = 0; r < values.length; r++) {
    const v = values[r];
    if (!Number.isFinite(v)) continue;
    counts[binIndex(v, edges[0], edges[bins], bins)]++;
    total++;
  }
  return { edges, counts, total };
}
