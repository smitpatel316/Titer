// Henze–Zirkler multivariate normality test (p = 2..4) (Roadmap S2-339).
import { finiteOk } from "../../lib/finite-result";
import type { TableData } from "../../store/types";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function erfcApprox(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(
    -z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
    t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 +
    t * (-0.82215223 + t * 0.17087277)))))))),
  );
  return x >= 0 ? r : 2 - r;
}

function invertMatrix(mat: number[][]): number[][] | null {
  const p = mat.length;
  const aug = mat.map((row, i) => [
    ...row,
    ...Array.from({ length: p }, (_, j) => (i === j ? 1 : 0)),
  ]);
  for (let i = 0; i < p; i++) {
    let pivotRow = i;
    let maxVal = Math.abs(aug[i][i]);
    for (let r = i + 1; r < p; r++) {
      if (Math.abs(aug[r][i]) > maxVal) {
        maxVal = Math.abs(aug[r][i]);
        pivotRow = r;
      }
    }
    if (!Number.isFinite(maxVal) || maxVal < 1e-12) return null;
    if (pivotRow !== i) [aug[i], aug[pivotRow]] = [aug[pivotRow], aug[i]];
    const piv = aug[i][i];
    for (let c = 0; c < 2 * p; c++) aug[i][c] /= piv;
    for (let r = 0; r < p; r++) {
      if (r === i) continue;
      const factor = aug[r][i];
      for (let c = 0; c < 2 * p; c++) aug[r][c] -= factor * aug[i][c];
    }
  }
  return aug.map((row) => row.slice(p));
}

export function parseHenzeZirklerText(raw: string): Result<{ matrix: number[][] }> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 6) {
    return { ok: false, error: "Enter at least 6 multivariate rows (2 to 4 columns each)." };
  }
  const matrix: number[][] = [];
  let pCols = -1;
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 2 || parts.length > 4) {
      return { ok: false, error: `Row ${i + 1}: expected 2 to 4 numeric columns.` };
    }
    if (pCols === -1) pCols = parts.length;
    else if (parts.length !== pCols) {
      return { ok: false, error: `Row ${i + 1}: inconsistent column count (expected ${pCols}).` };
    }
    const vals: number[] = [];
    for (let j = 0; j < parts.length; j++) {
      const v = Number(parts[j]);
      if (!Number.isFinite(v)) {
        return { ok: false, error: `Row ${i + 1}, col ${j + 1}: invalid number "${parts[j]}".` };
      }
      vals.push(v);
    }
    matrix.push(vals);
  }
  return { ok: true, matrix };
}

export interface HenzeZirklerResult {
  n: number;
  p: number;
  beta: number;
  hzStat: number;
  pValue: number;
  mvnOk: boolean;
  tableData: TableData;
}

export function computeHenzeZirklerNormality(input: {
  matrix: number[][];
}): Result<HenzeZirklerResult> {
  const matrix = input?.matrix;
  if (!Array.isArray(matrix) || matrix.length < 6 || !Array.isArray(matrix[0])) {
    return { ok: false, error: "Provide at least 6 rows with 2 to 4 numeric columns." };
  }
  const n = matrix.length;
  const p = matrix[0].length;
  if (p < 2 || p > 4 || n < p + 4) {
    return { ok: false, error: "Require 2..4 variables and n >= p + 4 observations." };
  }
  for (let i = 0; i < n; i++) {
    if (!Array.isArray(matrix[i]) || matrix[i].length !== p || matrix[i].some((v) => !Number.isFinite(v))) {
      return { ok: false, error: "All rows must have identical length with finite values." };
    }
  }
  if (n > 200) {
    return { ok: false, error: "Sample size capped at n=200 for pairwise Mahalanobis matrix." };
  }

  // Sweep196: HZ is affine invariant, so scale-normalize each column by
  // its max |value| first; raw sums/squares overflow at 1e200 and
  // underflow at 1e-200, falsely reporting zero variance.
  const colScale = Array.from({ length: p }, (_, j) =>
    matrix.reduce((m, row) => Math.max(m, Math.abs(row[j])), 0));
  const scaledMatrix = matrix.map((row) =>
    row.map((v, j) => (colScale[j] > 0 ? v / colScale[j] : v)));
  // Standardize columns for numerical stability (HZ is affine invariant).
  const means = new Array<number>(p).fill(0);
  const sds = new Array<number>(p).fill(0);
  for (let j = 0; j < p; j++) {
    for (let i = 0; i < n; i++) means[j] += scaledMatrix[i][j];
    means[j] /= n;
    for (let i = 0; i < n; i++) {
      const d = scaledMatrix[i][j] - means[j];
      sds[j] += d * d;
    }
    sds[j] = Math.sqrt(sds[j] / n);
    if (!Number.isFinite(sds[j]) || sds[j] === 0) {
      return { ok: false, error: `Column ${j + 1} has zero variance; covariance is singular.` };
    }
  }
  const Z = scaledMatrix.map((row) => row.map((v, j) => (v - means[j]) / sds[j]));
  // Sample MLE covariance S = (1/n) Z^T Z.
  const S: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  for (let r = 0; r < p; r++) {
    for (let c = 0; c < p; c++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += Z[i][r] * Z[i][c];
      S[r][c] = s / n;
    }
  }
  const Sinv = invertMatrix(S);
  if (!Sinv) {
    return { ok: false, error: "Sample covariance matrix is singular or collinear." };
  }

  const quad = (u: number[]): number => {
    let total = 0;
    for (let r = 0; r < p; r++) {
      let inner = 0;
      for (let c = 0; c < p; c++) inner += Sinv[r][c] * u[c];
      total += u[r] * inner;
    }
    return total;
  };

  const beta = (1 / Math.SQRT2) * Math.pow(((2 * p + 1) * n) / 4, 1 / (p + 4));
  const beta2 = beta * beta;
  let term1 = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const diff = new Array<number>(p);
      for (let c = 0; c < p; c++) diff[c] = Z[i][c] - Z[j][c];
      const dij = quad(diff);
      term1 += Math.exp(-0.5 * beta2 * dij);
    }
  }
  term1 /= n;
  let term2 = 0;
  const coef2 = 2 * Math.pow(1 + beta2, -p / 2);
  for (let i = 0; i < n; i++) {
    const di = quad(Z[i]);
    term2 += Math.exp((-0.5 * beta2 * di) / (1 + beta2));
  }
  term2 = (coef2 * term2) / n;
  const term3 = n * Math.pow(1 + 2 * beta2, -p / 2);
  const hzStat = Math.max(0, term1 - term2 + term3);

  // Lognormal asymptotic mean and variance (Henze & Zirkler 1990).
  const a = 1 + 2 * beta2;
  const b = 1 + 4 * beta2;
  const c = 1 + 3 * beta2;
  const mu = 1 - Math.pow(a, -p / 2) * (1 + (p * beta2) / a + (p * (p + 2) * beta2 * beta2) / (2 * a * a));
  const si2 = 2 * Math.pow(1 + 4 * beta2, -p / 2)
    + 2 * Math.pow(a, -p) * (1 + (2 * p * beta2) / a + (3 * p * (p + 2) * beta2 * beta2) / (2 * a * a))
    - 4 * Math.pow(c, -p / 2) * (1 + (3 * p * beta2) / (2 * c) + (p * (p + 2) * beta2 * beta2) / (2 * c * c));
  void b;
  const logVar = Math.log(1 + Math.max(1e-12, si2) / (mu * mu));
  const logMean = Math.log(Math.max(1e-12, mu)) - 0.5 * logVar;
  const zScore = (Math.log(Math.max(1e-12, hzStat)) - logMean) / Math.sqrt(logVar);
  const pValue = Math.min(1, Math.max(0, 0.5 * erfcApprox(zScore / Math.SQRT2)));
  const mvnOk = pValue >= 0.05;

  const tableData: TableData = {
    columns: ["Henze-Zirkler Metric", "Value", "Notes"],
    rows: [
      ["n / Dimensions (p)", `${n} / ${p}`, `β=${beta.toFixed(4)}`],
      ["HZ Statistic", hzStat.toFixed(4), "Affine-invariant EDF test"],
      ["Lognormal p-value", pValue.toExponential(3), mvnOk ? "Consistent with MVN" : "Reject MVN (α=0.05)"],
    ],
  };
  return finiteOk({ ok: true, n, p, beta, hzStat, pValue, mvnOk, tableData });
}
