// Bivariate Granger Causality F-Test Suite (Roadmap S2-112).
import { centralFCdf } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseGrangerRows(
  text: string,
): { ok: true; x: number[]; y: number[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) {
    return { ok: false, error: "Enter time-ordered rows as: x, y." };
  }
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 2) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1}: expected "x, y".` };
    }
    const xv = parseStrictFinite(parts[0]);
    const yv = parseStrictFinite(parts[1]);
    if (xv === null || yv === null) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1}: invalid numeric value.` };
    }
    x.push(xv);
    y.push(yv);
  }
  if (x.length === 0) {
    return { ok: false, error: "No valid (x, y) rows found." };
  }
  return { ok: true, x, y };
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

function olsRss(X: number[][], y: number[]): number | null {
  const n = y.length;
  const p = X[0].length;
  const A = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const rhs = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < p; j++) {
      rhs[j] += X[i][j] * y[i];
      for (let k = 0; k < p; k++) A[j][k] += X[i][j] * X[i][k];
    }
  }
  const beta = solveLinear(A, rhs);
  if (!beta) return null;
  let rss = 0;
  for (let i = 0; i < n; i++) {
    let yhat = 0;
    for (let j = 0; j < p; j++) yhat += beta[j] * X[i][j];
    const r = y[i] - yhat;
    rss += r * r;
  }
  return rss;
}

export interface DirectionResult {
  fStat: number;
  df1: number;
  df2: number;
  pValue: number;
  rssRestricted: number;
  rssUnrestricted: number;
}

export type GrangerResult =
  | {
      ok: true;
      n: number;
      lag: number;
      xToY: DirectionResult;
      yToX: DirectionResult;
      verdict: "X → Y" | "Y → X" | "Bidirectional" | "No Granger Causality";
      tableData: TableData;
    }
  | { ok: false; error: string };

function testDirection(cause: number[], effect: number[], lag: number): DirectionResult | null {
  const n = effect.length;
  const tEff = n - lag;
  const df1 = lag;
  const df2 = tEff - 2 * lag - 1;
  if (df2 < 2) return null;

  const yTarget: number[] = [];
  const xR: number[][] = [];
  const xU: number[][] = [];
  for (let t = lag; t < n; t++) {
    yTarget.push(effect[t]);
    const rRow = [1];
    for (let k = 1; k <= lag; k++) rRow.push(effect[t - k]);
    xR.push(rRow);
    const uRow = [...rRow];
    for (let k = 1; k <= lag; k++) uRow.push(cause[t - k]);
    xU.push(uRow);
  }
  const rssR = olsRss(xR, yTarget);
  const rssU = olsRss(xU, yTarget);
  if (rssR === null || rssU === null) return null;

  let fStat = 0;
  let pValue = 1;
  if (rssU <= 1e-15 && rssR > 1e-12) {
    fStat = Infinity;
    pValue = 0;
  } else if (rssU > 1e-15) {
    fStat = Math.max(0, (rssR - rssU) / df1 / (rssU / df2));
    pValue = Math.max(0, Math.min(1, 1 - centralFCdf(fStat, df1, df2)));
  }
  return { fStat, df1, df2, pValue, rssRestricted: rssR, rssUnrestricted: rssU };
}

export function runGrangerCausality(
  x: number[],
  y: number[],
  lag = 1,
): GrangerResult {
  if (!Number.isInteger(lag) || lag < 1 || lag > 4) {
    return { ok: false, error: "Lag order must be an integer between 1 and 4." };
  }
  if (x.length !== y.length) {
    return { ok: false, error: "Series X and Y must have equal length." };
  }
  const minN = 2 * lag + 6;
  if (x.length < minN) {
    return { ok: false, error: `At least ${minN} time points are required for lag = ${lag}.` };
  }
  for (let i = 0; i < x.length; i++) {
    if (!Number.isFinite(x[i]) || !Number.isFinite(y[i])) {
      return { ok: false, error: "All observations must be finite numbers." };
    }
  }

  const xToY = testDirection(x, y, lag);
  const yToX = testDirection(y, x, lag);
  if (!xToY || !yToX) {
    return { ok: false, error: "Lag regression design matrix is singular." };
  }

  const sigXY = xToY.pValue < 0.05;
  const sigYX = yToX.pValue < 0.05;
  const verdict =
    sigXY && sigYX
      ? "Bidirectional"
      : sigXY
        ? "X → Y"
        : sigYX
          ? "Y → X"
          : "No Granger Causality";

  const fmt = (d: DirectionResult) =>
    Number.isFinite(d.fStat) ? d.fStat.toFixed(3) : "Inf";
  const fmtP = (p: number) => (p < 1e-4 && p > 0 ? p.toExponential(2) : p.toFixed(4));

  const tableData: TableData = {
    columns: ["Direction", "F-stat", "df", "p-value"],
    rows: [
      ["X → Y", fmt(xToY), `(${xToY.df1}, ${xToY.df2})`, fmtP(xToY.pValue)],
      ["Y → X", fmt(yToX), `(${yToX.df1}, ${yToX.df2})`, fmtP(yToX.pValue)],
      ["Verdict (α=0.05)", verdict, `lag = ${lag}`, `n = ${x.length}`],
    ],
  };

  return { ok: true, n: x.length, lag, xToY, yToX, verdict, tableData };
}
