// Isotonic (Monotonic) Regression via Exact PAVA + Permutation Test (Roadmap S2-91).
import type { TableData } from "../../store/types";

export type IsotonicDirection = "increasing" | "decreasing";

export interface IsoPoint {
  x: number;
  y: number;
}

export interface IsoFittedPoint {
  x: number;
  y: number;
  yHat: number;
}

export interface IsotonicPavaSuccess {
  ok: true;
  n: number;
  direction: IsotonicDirection;
  nBlocks: number;
  sseIso: number;
  r2Iso: number;
  pMono: number;
  iterations: number;
  fitted: IsoFittedPoint[];
  tableData: TableData;
}

export interface IsotonicPavaError {
  ok: false;
  error: string;
}

export type IsotonicPavaResult = IsotonicPavaSuccess | IsotonicPavaError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function parseIsotonicPoints(
  text: string,
): { ok: true; points: IsoPoint[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 4) {
    return { ok: false, error: "Enter at least 4 (X, Y) data points." };
  }

  let start = 0;
  const first = lines[0].split(/[,\t;\s]+/);
  if (first.every((t) => parseStrictFinite(t) === null)) {
    if (first.length !== 2) {
      return { ok: false, error: "Header must have 2 columns (X, Y)." };
    }
    start = 1;
  }

  const dataLines = lines.slice(start);
  if (dataLines.length < 4) {
    return { ok: false, error: "Enter at least 4 numeric (X, Y) rows." };
  }

  const points: IsoPoint[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const tokens = dataLines[i].split(/[,\t;\s]+/);
    if (tokens.length !== 2) {
      return { ok: false, error: `Row ${i + 1} expected 2 columns (X, Y), got ${tokens.length}.` };
    }
    const x = parseStrictFinite(tokens[0]);
    const y = parseStrictFinite(tokens[1]);
    if (x === null || y === null) {
      return { ok: false, error: `Row ${i + 1} contains an invalid numeric value.` };
    }
    points.push({ x, y });
  }
  return { ok: true, points };
}

function pavaIncreasing(means: number[], weights: number[]): { blockMeans: number[]; blockWeights: number[]; blockCounts: number[] } {
  const bm: number[] = [];
  const bw: number[] = [];
  const bc: number[] = [];

  for (let i = 0; i < means.length; i++) {
    bm.push(means[i]);
    bw.push(weights[i]);
    bc.push(1);
    while (bm.length >= 2 && bm[bm.length - 2] > bm[bm.length - 1]) {
      const w2 = bw.pop()!;
      const w1 = bw.pop()!;
      const m2 = bm.pop()!;
      const m1 = bm.pop()!;
      const c2 = bc.pop()!;
      const c1 = bc.pop()!;
      const w = w1 + w2;
      bm.push((w1 * m1 + w2 * m2) / w);
      bw.push(w);
      bc.push(c1 + c2);
    }
  }
  return { blockMeans: bm, blockWeights: bw, blockCounts: bc };
}

function computeIsoSse(
  groupStarts: number[],
  groupLens: number[],
  ys: number[],
  sign: number,
): { sse: number; nBlocks: number; yHat: number[] } {
  const g = groupStarts.length;
  const means = new Array<number>(g);
  for (let k = 0; k < g; k++) {
    let s = 0;
    const st = groupStarts[k];
    const len = groupLens[k];
    for (let i = st; i < st + len; i++) s += sign * ys[i];
    means[k] = s / len;
  }
  const { blockMeans, blockCounts } = pavaIncreasing(means, groupLens);
  const yHat = new Array<number>(ys.length);
  let gi = 0;
  let sse = 0;
  for (let b = 0; b < blockMeans.length; b++) {
    const val = sign * blockMeans[b];
    const cnt = blockCounts[b];
    for (let c = 0; c < cnt; c++) {
      const st = groupStarts[gi];
      const len = groupLens[gi];
      for (let i = st; i < st + len; i++) {
        yHat[i] = val;
        const e = ys[i] - val;
        sse += e * e;
      }
      gi++;
    }
  }
  return { sse, nBlocks: blockMeans.length, yHat };
}

export function fitIsotonicPava(input: {
  points: IsoPoint[];
  direction?: IsotonicDirection;
  nPerm?: number;
  seed?: number;
}): IsotonicPavaResult {
  const { points, direction = "increasing", nPerm = 2000, seed = 42 } = input;
  if (!Array.isArray(points) || points.length < 4) {
    return { ok: false, error: "Isotonic regression requires at least 4 points." };
  }
  if (!Number.isInteger(nPerm) || nPerm < 100 || nPerm > 10_000) {
    return { ok: false, error: "Permutations must be an integer between 100 and 10,000." };
  }
  if (!Number.isInteger(seed)) {
    return { ok: false, error: "Seed must be an integer." };
  }
  for (let i = 0; i < points.length; i++) {
    if (!Number.isFinite(points[i].x) || !Number.isFinite(points[i].y)) {
      return { ok: false, error: `Point ${i + 1} contains non-finite values.` };
    }
  }

  const sorted = [...points].sort((a, b) => a.x - b.x);
  const n = sorted.length;
  const xs = sorted.map((p) => p.x);
  const ys = sorted.map((p) => p.y);

  const groupStarts: number[] = [];
  const groupLens: number[] = [];
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && xs[j + 1] === xs[i]) j++;
    groupStarts.push(i);
    groupLens.push(j - i + 1);
    i = j + 1;
  }
  if (groupStarts.length < 2) {
    return { ok: false, error: "At least 2 distinct X values are required." };
  }

  const sign = direction === "increasing" ? 1 : -1;
  const obsFit = computeIsoSse(groupStarts, groupLens, ys, sign);
  const yMean = ys.reduce((a, b) => a + b, 0) / n;
  const ssTot = ys.reduce((a, y) => a + (y - yMean) ** 2, 0);
  // Constant y: R2 is undefined (0/0), not 1.
  const r2Iso = ssTot > 0 ? Math.min(1, Math.max(0, 1 - obsFit.sse / ssTot)) : NaN;

  // Deterministic permutation test for monotonic trend (R²_iso)
  const rng = mulberry32(seed);
  const permY = [...ys];
  let extreme = 0;
  for (let b = 0; b < nPerm; b++) {
    for (let k = n - 1; k > 0; k--) {
      const j = Math.floor(rng() * (k + 1));
      const tmp = permY[k];
      permY[k] = permY[j];
      permY[j] = tmp;
    }
    const pf = computeIsoSse(groupStarts, groupLens, permY, sign);
    const pr2 = ssTot > 0 ? 1 - pf.sse / ssTot : NaN;
    if (ssTot === 0 || pr2 >= r2Iso - 1e-12) extreme++;
  }
  const pMono = (extreme + 1) / (nPerm + 1);

  const fitted: IsoFittedPoint[] = sorted.map((p, idx) => ({
    x: p.x,
    y: p.y,
    yHat: obsFit.yHat[idx],
  }));

  const tableData: TableData = {
    columns: ["X", "Observed Y", "Isotonic Fit"],
    rows: fitted.map((f) => [f.x.toFixed(4), f.y.toFixed(4), f.yHat.toFixed(4)]),
  };

  return {
    ok: true,
    n,
    direction,
    nBlocks: obsFit.nBlocks,
    sseIso: obsFit.sse,
    r2Iso,
    pMono,
    iterations: nPerm,
    fitted,
    tableData,
  };
}
