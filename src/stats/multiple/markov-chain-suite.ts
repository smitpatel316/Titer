// Discrete-Time Finite Markov Chain Stationary Distribution & MFPT Suite (Roadmap S2-122).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseTransitionMatrix(
  text: string,
): { ok: true; matrix: number[][] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter a square transition probability matrix (2–10 states)." };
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

function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-15) return null;
    if (pivot !== col) [M[col], M[pivot]] = [M[pivot], M[col]];
    const diag = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) M[r][c] -= factor * M[col][c];
    }
  }
  return M.map((row) => row[n]);
}

function matMul(A: number[][], B: number[][]): number[][] {
  const k = A.length;
  return Array.from({ length: k }, (_, i) =>
    Array.from({ length: k }, (__, j) => {
      let s = 0;
      for (let m = 0; m < k; m++) s += A[i][m] * B[m][j];
      return s;
    }),
  );
}

export type MarkovResult =
  | {
      ok: true;
      k: number;
      steps: number;
      stationary: number[];
      maxResidual: number;
      pN: number[][];
      mfpt: number[][];
      tableData: TableData;
    }
  | { ok: false; error: string };

export function analyzeMarkovChain(rawMatrix: number[][], steps: number): MarkovResult {
  const k = rawMatrix.length;
  if (k < 2 || k > 10) {
    return { ok: false, error: "Transition matrix size k must satisfy 2 ≤ k ≤ 10." };
  }
  if (!Number.isFinite(steps) || !Number.isInteger(steps) || steps < 1) {
    return { ok: false, error: "Step count n must be a positive integer ≥ 1." };
  }
  const P: number[][] = [];
  for (let i = 0; i < k; i++) {
    if (rawMatrix[i].length !== k) {
      return { ok: false, error: `Matrix must be square (${k}×${k}); row ${i + 1} has ${rawMatrix[i].length} entries.` };
    }
    let rowSum = 0;
    for (let j = 0; j < k; j++) {
      const v = rawMatrix[i][j];
      if (!Number.isFinite(v) || v < 0) {
        return { ok: false, error: `Entry (${i + 1}, ${j + 1}) must be finite and ≥ 0.` };
      }
      rowSum += v;
    }
    if (Math.abs(rowSum - 1) > 1e-3) {
      return { ok: false, error: `Row ${i + 1} sums to ${rowSum.toFixed(4)}; expected 1.000 (±0.001).` };
    }
    P.push(rawMatrix[i].map((v) => v / rowSum));
  }

  // Solve (P^T - I) pi = 0 with last row sum(pi) = 1
  const A: number[][] = Array.from({ length: k }, (_, r) =>
    Array.from({ length: k }, (__, c) => (r < k - 1 ? P[c][r] - (c === r ? 1 : 0) : 1)),
  );
  const b = new Array<number>(k).fill(0);
  b[k - 1] = 1;
  const rawPi = solveLinear(A, b);
  if (!rawPi || rawPi.some((v) => !Number.isFinite(v) || v < -1e-9)) {
    return { ok: false, error: "Chain is reducible, absorbing, or lacks a unique positive stationary distribution." };
  }
  const clamped = rawPi.map((v) => Math.max(v, 0));
  const piSum = clamped.reduce((s, v) => s + v, 0);
  if (!(piSum > 0)) {
    return { ok: false, error: "Failed to normalize stationary distribution." };
  }
  const stationary = clamped.map((v) => v / piSum);
  if (stationary.some((v) => v <= 0)) {
    return { ok: false, error: "Chain contains transient or absorbing states (non-ergodic)." };
  }

  let maxResidual = 0;
  for (let j = 0; j < k; j++) {
    let piPj = 0;
    for (let i = 0; i < k; i++) piPj += stationary[i] * P[i][j];
    const diff = Math.abs(piPj - stationary[j]);
    if (diff > maxResidual) maxResidual = diff;
  }

  if (!(maxResidual <= 1e-7)) {
    return { ok: false, error: "Stationary distribution solve did not converge (chain may be reducible)." };
  }

  // Exact P^n by binary exponentiation: O(log steps) multiplications, so a
  // huge step count cannot hang the panel.
  let pN: number[][] = Array.from({ length: k }, (_, i) =>
    Array.from({ length: k }, (__, j) => (i === j ? 1 : 0)),
  );
  let base = P.map((row) => row.slice());
  let exp = steps;
  while (exp > 0) {
    if (exp % 2 === 1) pN = matMul(pN, base);
    exp = Math.floor(exp / 2);
    if (exp > 0) base = matMul(base, base);
  }

  // Mean first passage time matrix M
  const mfpt: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  for (let j = 0; j < k; j++) {
    mfpt[j][j] = 1 / stationary[j];
    const others = Array.from({ length: k }, (_, i) => i).filter((i) => i !== j);
    const sysA = others.map((rowIdx) =>
      others.map((colIdx) => (rowIdx === colIdx ? 1 - P[rowIdx][colIdx] : -P[rowIdx][colIdx])),
    );
    const sysB = new Array<number>(others.length).fill(1);
    const mCol = solveLinear(sysA, sysB);
    if (!mCol || mCol.some((v) => !Number.isFinite(v) || v <= 0)) {
      return { ok: false, error: "Failed to solve mean first passage time system (chain may be reducible)." };
    }
    others.forEach((rowIdx, idx) => {
      mfpt[rowIdx][j] = mCol[idx];
    });
  }

  return {
    ok: true,
    k,
    steps,
    stationary,
    maxResidual,
    pN,
    mfpt,
    tableData: {
      columns: ["State", "Stationary π", "Mean Return M_ii"],
      rows: stationary.map((v, i) => [`S${i + 1}`, v.toFixed(4), mfpt[i][i].toFixed(3)]),
    },
  };
}
