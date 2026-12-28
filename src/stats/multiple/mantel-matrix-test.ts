// Mantel Matrix Correlation Test (Roadmap S2-125).
// Pearson / Spearman correlation between the off-diagonal entries of two
// symmetric matrices, with a seeded label-permutation p-value.
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseMatrixText(
  text: string,
): { ok: true; matrix: number[][] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const matrix: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\s;\t]+/).filter((s) => s.length > 0);
    const row: number[] = [];
    for (const p of parts) {
      const v = parseStrictFinite(p);
      if (v === null) {
        if (i === 0 && matrix.length === 0 && parts.every((t) => parseStrictFinite(t) === null)) {
          row.length = 0;
          break;
        }
        return { ok: false, error: `Row ${i + 1} contains non-finite or invalid numbers.` };
      }
      row.push(v);
    }
    if (row.length > 0) matrix.push(row);
  }
  if (matrix.length === 0) return { ok: false, error: "No valid matrix rows found." };
  return { ok: true, matrix };
}

export type MantelResult =
  | {
      ok: true;
      n: number;
      pairs: number;
      method: "pearson" | "spearman";
      r: number;
      permutations: number;
      seed: number;
      pGreater: number;
      pTwoSided: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ranks(values: number[]): number[] {
  const order = values.map((v, i) => [v, i] as const).sort((x, y) => x[0] - y[0]);
  const out = new Array<number>(values.length);
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[order[k][1]] = avg;
    i = j + 1;
  }
  return out;
}

function pearson(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  // Mean as sum of v/n (a plain sum overflows at |v| ~ 1e308), then
  // normalize deviations by their max magnitude: r is scale-invariant,
  // but unnormalized dx*dx overflows to Infinity at |dx| ~ 1e200
  // (silently giving r = 0 against a small-scale partner) and
  // underflows to 0 at |dx| ~ 1e-200.
  if (xs.every((v) => v === xs[0]) || ys.every((v) => v === ys[0])) return null;
  const mx = xs.reduce((s, v) => s + v / n, 0);
  const my = ys.reduce((s, v) => s + v / n, 0);
  let maxDx = 0;
  let maxDy = 0;
  for (let i = 0; i < n; i++) {
    maxDx = Math.max(maxDx, Math.abs(xs[i] - mx));
    maxDy = Math.max(maxDy, Math.abs(ys[i] - my));
  }
  if (!(maxDx > 0) || !(maxDy > 0)) return null;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = (xs[i] - mx) / maxDx;
    const dy = (ys[i] - my) / maxDy;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (!(sxx > 0) || !(syy > 0) || !Number.isFinite(sxy)) return null;
  return Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy)));
}

function validateMatrix(m: number[][], name: string): string | null {
  if (!Array.isArray(m) || m.length < 4) return `Matrix ${name} must be at least 4x4.`;
  const n = m.length;
  for (let i = 0; i < n; i++) {
    if (!Array.isArray(m[i]) || m[i].length !== n)
      return `Matrix ${name} must be square (${n}x${n}); row ${i + 1} has ${Array.isArray(m[i]) ? m[i].length : 0} entries.`;
    for (let j = 0; j < n; j++) {
      if (!Number.isFinite(m[i][j])) return `Matrix ${name} entry (${i + 1},${j + 1}) is not finite.`;
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const scale = Math.max(1, Math.abs(m[i][j]), Math.abs(m[j][i]));
      if (Math.abs(m[i][j] - m[j][i]) > 1e-9 * scale)
        return `Matrix ${name} must be symmetric; (${i + 1},${j + 1})=${m[i][j]} but (${j + 1},${i + 1})=${m[j][i]}.`;
    }
  }
  return null;
}

export function computeMantelTest(
  matrixA: number[][],
  matrixB: number[][],
  options: { method?: string; permutations?: number; seed?: number } = {},
): MantelResult {
  const method = options.method ?? "pearson";
  if (method !== "pearson" && method !== "spearman")
    return { ok: false, error: `method must be "pearson" or "spearman"; got ${JSON.stringify(method)}.` };
  const permutations = options.permutations ?? 999;
  if (!Number.isInteger(permutations) || permutations < 99 || permutations > 99999)
    return { ok: false, error: "Permutations must be an integer between 99 and 99999." };
  const seed = options.seed ?? 42;
  if (!Number.isInteger(seed)) return { ok: false, error: "Seed must be an integer." };
  const errA = validateMatrix(matrixA, "A");
  if (errA) return { ok: false, error: errA };
  const errB = validateMatrix(matrixB, "B");
  if (errB) return { ok: false, error: errB };
  const n = matrixA.length;
  if (matrixB.length !== n)
    return { ok: false, error: `Matrices must have the same size; A is ${n}x${n}, B is ${matrixB.length}x${matrixB.length}.` };

  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push([i, j]);
  // Each permutation costs O(pairs); cap the total work so a large
  // matrix at 99999 permutations cannot freeze the panel for hours.
  if (pairs.length * permutations > 50_000_000)
    return {
      ok: false,
      error: `Matrix size (${n}x${n}, ${pairs.length} pairs) x ${permutations} permutations is too much work; reduce the permutations or the matrix size.`,
    };
  const aVals = pairs.map(([i, j]) => matrixA[i][j]);
  const bVals = pairs.map(([i, j]) => matrixB[i][j]);
  const aVec = method === "spearman" ? ranks(aVals) : aVals;
  const bVec = method === "spearman" ? ranks(bVals) : bVals;
  const r = pearson(aVec, bVec);
  if (r === null)
    return { ok: false, error: "Off-diagonal entries of both matrices must have positive variance (rescale if values overflow)." };

  // Permute labels of B (rows+columns together). For Spearman the rank
  // multiset is invariant under label permutation, so permuting the
  // ranked upper-triangle entries by the induced pair map is exact.
  const pairIndex = new Map(pairs.map(([i, j], idx) => [`${i},${j}`, idx]));
  const rand = mulberry32(seed);
  const labels = Array.from({ length: n }, (_, i) => i);
  let geCount = 0;
  let absGeCount = 0;
  for (let p = 0; p < permutations; p++) {
    for (let i = n - 1; i > 0; i--) {
      const k = Math.floor(rand() * (i + 1));
      [labels[i], labels[k]] = [labels[k], labels[i]];
    }
    const permuted = pairs.map(([i, j]) => {
      const u = Math.min(labels[i], labels[j]);
      const v = Math.max(labels[i], labels[j]);
      return method === "spearman" ? bVec[pairIndex.get(`${u},${v}`)!] : matrixB[u][v];
    });
    const rp = pearson(aVec, permuted);
    if (rp === null) continue;
    if (rp >= r) geCount++;
    if (Math.abs(rp) >= Math.abs(r)) absGeCount++;
  }
  const pGreater = (1 + geCount) / (1 + permutations);
  const pTwoSided = (1 + absGeCount) / (1 + permutations);
  const fmtP = (p: number) => (p < 1e-4 ? p.toExponential(2) : p.toFixed(4));
  return {
    ok: true,
    n,
    pairs: pairs.length,
    method,
    r,
    permutations,
    seed,
    pGreater,
    pTwoSided,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        [`Mantel r (${method})`, r.toFixed(4), `${pairs.length} off-diagonal pairs, ${n} objects`],
        ["Permutation p (r_perm >= r)", fmtP(pGreater), `${permutations} label permutations, seed ${seed}`],
        ["Permutation p (two-sided)", fmtP(pTwoSided), "|r_perm| >= |r|"],
      ],
    },
  };
}
