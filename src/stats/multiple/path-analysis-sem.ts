// Standardized 4-Variable Recursive Path Analysis / SEM (Roadmap S2-104).
import type { TableData } from "../../store/types";

export type PathModelMode = "serial" | "saturated";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parsePathRows(
  text: string,
): { ok: true; matrix: number[][] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter rows with 4 columns: X, M1, M2, Y." };
  }
  const matrix: number[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 4) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1}: expected 4 numeric columns (X, M1, M2, Y).` };
    }
    const vals = parts.slice(0, 4).map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1}: invalid numeric value.` };
    }
    matrix.push(vals as number[]);
  }
  if (matrix.length === 0) {
    return { ok: false, error: "No valid 4-column rows found." };
  }
  return { ok: true, matrix };
}

function standardize(col: number[]): number[] | null {
  const n = col.length;
  const mean = col.reduce((s, v) => s + v, 0) / n;
  const ss = col.reduce((s, v) => s + (v - mean) * (v - mean), 0);
  if (!(ss > 1e-12)) return null;
  const sd = Math.sqrt(ss / (n - 1));
  return col.map((v) => (v - mean) / sd);
}

function solveLinear(A: number[][], b: number[]): number[] | null {
  const m = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < m; col++) {
    let pivRow = col;
    for (let r = col + 1; r < m; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivRow][col])) pivRow = r;
    }
    if (Math.abs(M[pivRow][col]) < 1e-12) return null;
    if (pivRow !== col) {
      const tmp = M[col];
      M[col] = M[pivRow];
      M[pivRow] = tmp;
    }
    const piv = M[col][col];
    for (let c = col; c <= m; c++) M[col][c] /= piv;
    for (let r = 0; r < m; r++) {
      if (r === col) continue;
      const f = M[r][col];
      for (let c = col; c <= m; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((r) => r[m]);
}

function olsStd(X: number[][], y: number[]): { betas: number[]; r2: number } | null {
  const n = y.length;
  const p = X.length;
  const A = Array.from({ length: p }, () => new Array(p).fill(0));
  const rhs = new Array(p).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < p; j++) {
      rhs[j] += X[j][i] * y[i];
      for (let k = 0; k < p; k++) A[j][k] += X[j][i] * X[k][i];
    }
  }
  const betas = solveLinear(A, rhs);
  if (!betas) return null;
  let sse = 0;
  let sst = 0;
  for (let i = 0; i < n; i++) {
    let yhat = 0;
    for (let j = 0; j < p; j++) yhat += betas[j] * X[j][i];
    sse += (y[i] - yhat) * (y[i] - yhat);
    sst += y[i] * y[i];
  }
  const r2 = sst > 0 ? Math.max(0, Math.min(1, 1 - sse / sst)) : 0;
  return { betas, r2 };
}

function corrStd(a: number[], b: number[]): number {
  const n = a.length;
  let s = 0;
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s / (n - 1);
}

export type PathAnalysisResult =
  | {
      ok: true;
      mode: PathModelMode;
      n: number;
      df: number;
      bXM1: number;
      bXM2: number;
      bM1M2: number;
      bXY: number;
      bM1Y: number;
      bM2Y: number;
      r2M1: number;
      r2M2: number;
      r2Y: number;
      serialIndirect: number;
      directEffect: number;
      totalEffect: number;
      srmr: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitPathAnalysis(
  matrix: number[][],
  mode: PathModelMode = "serial",
): PathAnalysisResult {
  const n = matrix.length;
  if (n < 8) {
    return { ok: false, error: "At least 8 observations are required." };
  }
  const cols = [0, 1, 2, 3].map((j) => matrix.map((r) => r[j]));
  const std = cols.map(standardize);
  if (std.some((c) => c === null)) {
    return { ok: false, error: "All four variables (X, M1, M2, Y) must have non-zero variance." };
  }
  const [zX, zM1, zM2, zY] = std as number[][];

  const m1Fit = olsStd([zX], zM1);
  const m2Fit = mode === "saturated" ? olsStd([zX, zM1], zM2) : olsStd([zM1], zM2);
  const yFit = mode === "saturated" ? olsStd([zX, zM1, zM2], zY) : olsStd([zX, zM2], zY);
  if (!m1Fit || !m2Fit || !yFit) {
    return { ok: false, error: "Model design matrix is singular." };
  }

  const bXM1 = m1Fit.betas[0];
  const bXM2 = mode === "saturated" ? m2Fit.betas[0] : 0;
  const bM1M2 = mode === "saturated" ? m2Fit.betas[1] : m2Fit.betas[0];
  const bXY = yFit.betas[0];
  const bM1Y = mode === "saturated" ? yFit.betas[1] : 0;
  const bM2Y = mode === "saturated" ? yFit.betas[2] : yFit.betas[1];

  const serialIndirect = bXM1 * bM1M2 * bM2Y;
  const directEffect = bXY;
  const totalEffect = bXY + bXM1 * bM1Y + bXM2 * bM2Y + serialIndirect;

  // Model-implied correlations for unit-variance recursive system
  const impXM1 = bXM1;
  const impXM2 = bXM2 + bXM1 * bM1M2;
  const impM1M2 = bM1M2 + bXM1 * bXM2;
  const impXY = bXY + bM1Y * impXM1 + bM2Y * impXM2;
  const impM1Y = bXY * impXM1 + bM1Y + bM2Y * impM1M2;
  const impM2Y = bXY * impXM2 + bM1Y * impM1M2 + bM2Y;

  const obs = [
    corrStd(zX, zM1),
    corrStd(zX, zM2),
    corrStd(zM1, zM2),
    corrStd(zX, zY),
    corrStd(zM1, zY),
    corrStd(zM2, zY),
  ];
  const imp = [impXM1, impXM2, impM1M2, impXY, impM1Y, impM2Y];
  // SRMR averages over all p(p+1)/2 = 10 distinct covariance elements
  // (diagonal residuals are 0 for unit-variance implied model), not just
  // the 6 off-diagonals.
  const mse = obs.reduce((s, v, i) => s + (v - imp[i]) * (v - imp[i]), 0) / 10;
  const srmr = Math.sqrt(mse);
  const df = mode === "serial" ? 2 : 0;

  const tableData: TableData = {
    columns: ["Path", "Std. Beta (β)", "Node R²"],
    rows: [
      ["X → M1", bXM1.toFixed(4), m1Fit.r2.toFixed(3)],
      ["X → M2", bXM2.toFixed(4), mode === "serial" ? "fixed 0" : m2Fit.r2.toFixed(3)],
      ["M1 → M2", bM1M2.toFixed(4), m2Fit.r2.toFixed(3)],
      ["X → Y (direct)", bXY.toFixed(4), yFit.r2.toFixed(3)],
      ["M1 → Y", bM1Y.toFixed(4), mode === "serial" ? "fixed 0" : yFit.r2.toFixed(3)],
      ["M2 → Y", bM2Y.toFixed(4), yFit.r2.toFixed(3)],
      ["Serial X→M1→M2→Y", serialIndirect.toFixed(4), `SRMR = ${srmr.toFixed(4)} (df=${df})`],
    ],
  };

  return {
    ok: true,
    mode,
    n,
    df,
    bXM1,
    bXM2,
    bM1M2,
    bXY,
    bM1Y,
    bM2Y,
    r2M1: m1Fit.r2,
    r2M2: m2Fit.r2,
    r2Y: yFit.r2,
    serialIndirect,
    directEffect,
    totalEffect,
    srmr,
    tableData,
  };
}
