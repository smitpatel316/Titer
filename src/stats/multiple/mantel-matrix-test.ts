// Mantel Matrix Correlation Test (Pearson & Spearman, Seeded Permutation) (Roadmap S2-125).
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
  if (lines.length === 0) {
    return { ok: false, error: "Enter a symmetric distance matrix (k ≥ 4)." };
  }
  const matrix: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\s;\t]+/).filter((s) => s.length > 0);
    const nums = parts.map(parseStrictFinite);
    if (nums.some((v) => v === null)) {
      return { ok: false, error: `Row ${i + 1} contains non-finite or invalid numbers.` };
    }
    matrix.push(nums as number[]);
  }
  return { ok: true, matrix };
}

function validateDistanceMatrix(M: number[][], name: string): string | null {
  const k = M.length;
  if (k < 4) return `Matrix ${name} must have at least 4 rows/columns (got ${k}).`;
  for (let i = 0; i < k; i++) {
    if (M[i].length !== k) {
      return `Matrix ${name} must be square (${k}×${k}); row ${i + 1} has ${M[i].length}.`;
    }
    for (let j = 0; j < k; j++) {
      if (!Number.isFinite(M[i][j])) {
        return `Matrix ${name} contains non-finite entry at (${i + 1}, ${j + 1}).`;
      }
    }
    if (Math.abs(M[i][i]) > 1e-9) {
      return `Matrix ${name} diagonal entry (${i + 1}, ${i + 1}) must be 0.`;
    }
  }
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      if (Math.abs(M[i][j] - M[j][i]) > 1e-6) {
        return `Matrix ${name} must be symmetric (mismatch at (${i + 1}, ${j + 1})).`;
      }
    }
  }
  return null;
}

function upperTriangle(M: number[][]): number[] {
  const out: number[] = [];
  for (let i = 0; i < M.length; i++) {
    for (let j = i + 1; j < M.length; j++) out.push(M[i][j]);
  }
  return out;
}

function rankWithTies(arr: number[]): number[] {
  const indexed = arr.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(arr.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[indexed[k].i] = avg;
    i = j + 1;
  }
  return ranks;
}

function pearson(a: number[], b: number[]): number {
  const m = a.length;
  const ma = a.reduce((s, v) => s + v, 0) / m;
  const mb = b.reduce((s, v) => s + v, 0) / m;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < m; i++) {
    const x = a[i] - ma;
    const y = b[i] - mb;
    num += x * y;
    da += x * x;
    db += y * y;
  }
  const denom = Math.sqrt(da * db);
  return denom > 0 ? num / denom : 0;
}

export type MantelResult =
  | {
      ok: true;
      k: number;
      pairs: number;
      perms: number;
      rPearson: number;
      rSpearman: number;
      zScore: number;
      pValue: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function runMantelTest(
  matA: number[][],
  matB: number[][],
  perms = 999,
  seed = 2027,
): MantelResult {
  const errA = validateDistanceMatrix(matA, "A");
  if (errA) return { ok: false, error: errA };
  const errB = validateDistanceMatrix(matB, "B");
  if (errB) return { ok: false, error: errB };
  if (matA.length !== matB.length) {
    return { ok: false, error: `Matrix dimensions must match (${matA.length} vs ${matB.length}).` };
  }
  if (!Number.isInteger(perms) || perms < 99 || perms > 9999) {
    return { ok: false, error: "Permutation count must be an integer between 99 and 9999." };
  }

  const k = matA.length;
  const a = upperTriangle(matA);
  const b = upperTriangle(matB);
  const m = a.length;
  const rPearson = pearson(a, b);
  const rSpearman = pearson(rankWithTies(a), rankWithTies(b));

  // Standardize A and B once for fast symmetric row/col permutation
  const ma = a.reduce((s, v) => s + v, 0) / m;
  const mb = b.reduce((s, v) => s + v, 0) / m;
  const sa = Math.sqrt(a.reduce((s, v) => s + (v - ma) * (v - ma), 0));
  const sb = Math.sqrt(b.reduce((s, v) => s + (v - mb) * (v - mb), 0));
  if (!(sa > 0) || !(sb > 0)) {
    return { ok: false, error: "Both distance matrices must have non-constant off-diagonal values." };
  }
  const za = a.map((v) => (v - ma) / sa);

  // Deterministic LCG PRNG
  let state = seed >>> 0;
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const perm = Array.from({ length: k }, (_, i) => i);
  const absObs = Math.abs(rPearson);
  let extreme = 0;
  let sumP = 0;
  let sumP2 = 0;

  for (let p = 0; p < perms; p++) {
    for (let i = k - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [perm[i], perm[j]] = [perm[j], perm[i]];
    }
    let idx = 0;
    let r = 0;
    for (let i = 0; i < k; i++) {
      const pi = perm[i];
      for (let j = i + 1; j < k; j++) {
        r += za[idx++] * ((matB[pi][perm[j]] - mb) / sb);
      }
    }
    if (Math.abs(r) >= absObs - 1e-12) extreme++;
    sumP += r;
    sumP2 += r * r;
  }

  const meanP = sumP / perms;
  const varP = Math.max(sumP2 / perms - meanP * meanP, 1e-18);
  const zScore = (rPearson - meanP) / Math.sqrt(varP);
  const pValue = (extreme + 1) / (perms + 1);

  return {
    ok: true,
    k,
    pairs: m,
    perms,
    rPearson,
    rSpearman,
    zScore,
    pValue,
    tableData: {
      columns: ["Metric", "Value", "Notes"],
      rows: [
        ["Mantel r (Pearson)", rPearson.toFixed(4), `${m} upper-triangle pairs`],
        ["Mantel ρ (Spearman)", rSpearman.toFixed(4), "rank-transformed"],
        ["Permutation z-score", zScore.toFixed(3), `${perms} perms`],
        ["Empirical p-value", pValue.toFixed(4), "two-sided"],
      ],
    },
  };
}
