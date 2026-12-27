// Partial Least Squares (NIPALS PLS1) Regression & VIP Scores (Roadmap S2-96).
import type { TableData } from "../../store/types";

export interface PlsSuccess {
  ok: true;
  n: number;
  p: number;
  nComp: number;
  varNames: string[];
  r2X: number;
  r2Y: number;
  q2Loo: number;
  betas: number[];
  intercept: number;
  vips: number[];
  tableData: TableData;
}

export interface PlsError {
  ok: false;
  error: string;
}

export type PlsResult = PlsSuccess | PlsError;

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parsePlsTable(
  text: string,
): { ok: true; xMatrix: number[][]; y: number[]; varNames: string[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 5) {
    return { ok: false, error: "Enter at least 5 observations (X1, X2, ..., Y)." };
  }

  let start = 0;
  let varNames: string[] = [];
  const first = lines[0].split(/[,\t;\s]+/);
  if (first.some((t) => parseStrictFinite(t) === null)) {
    if (first.length < 3) {
      return { ok: false, error: "Header must have at least 2 predictors plus response Y." };
    }
    varNames = first.slice(0, -1);
    start = 1;
  }

  const dataLines = lines.slice(start);
  if (dataLines.length < 5) {
    return { ok: false, error: "Enter at least 5 numeric data rows." };
  }

  const cols = dataLines[0].split(/[,\t;\s]+/).length;
  if (cols < 3) {
    return { ok: false, error: "Each row must have at least 2 predictors plus response Y." };
  }

  const xMatrix: number[][] = [];
  const y: number[] = [];
  for (let r = 0; r < dataLines.length; r++) {
    const tokens = dataLines[r].split(/[,\t;\s]+/);
    if (tokens.length !== cols) {
      return { ok: false, error: `Row ${r + 1} expected ${cols} columns, got ${tokens.length}.` };
    }
    const vals: number[] = [];
    for (let c = 0; c < cols; c++) {
      const v = parseStrictFinite(tokens[c]);
      if (v === null) {
        return { ok: false, error: `Row ${r + 1}, col ${c + 1} is not a valid number.` };
      }
      vals.push(v);
    }
    xMatrix.push(vals.slice(0, -1));
    y.push(vals[cols - 1]);
  }
  const p = cols - 1;
  if (varNames.length !== p) {
    varNames = Array.from({ length: p }, (_, j) => `X${j + 1}`);
  }
  return { ok: true, xMatrix, y, varNames };
}

function invertSmall(mat: number[][]): number[][] | null {
  const n = mat.length;
  const aug = mat.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivotAbs = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      const cand = Math.abs(aug[r][col]);
      if (cand > pivotAbs) {
        pivotAbs = cand;
        pivotRow = r;
      }
    }
    if (pivotAbs < 1e-12) return null;
    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }
    const piv = aug[col][col];
    for (let c = 0; c < 2 * n; c++) aug[col][c] /= piv;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = aug[r][col];
      for (let c = 0; c < 2 * n; c++) aug[r][c] -= f * aug[col][c];
    }
  }
  return aug.map((row) => row.slice(n));
}

function runNipals(xRaw: number[][], yRaw: number[], nComp: number) {
  const n = xRaw.length;
  const p = xRaw[0].length;

  const xMean = new Array<number>(p).fill(0);
  const xSd = new Array<number>(p).fill(0);
  for (let j = 0; j < p; j++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += xRaw[i][j];
    const m = s / n;
    xMean[j] = m;
    let ss = 0;
    for (let i = 0; i < n; i++) ss += (xRaw[i][j] - m) ** 2;
    const sd = Math.sqrt(ss / (n - 1));
    if (sd <= 1e-12) return null;
    xSd[j] = sd;
  }
  const yMean = yRaw.reduce((a, b) => a + b, 0) / n;
  let ySs = 0;
  for (let i = 0; i < n; i++) ySs += (yRaw[i] - yMean) ** 2;
  const ySd = Math.sqrt(ySs / (n - 1));
  if (ySd <= 1e-12) return null;

  const X = xRaw.map((row) => row.map((v, j) => (v - xMean[j]) / xSd[j]));
  const y = yRaw.map((v) => (v - yMean) / ySd);
  const tssX = p * (n - 1);
  const tssY = n - 1;

  const W: number[][] = [];
  const P: number[][] = [];
  const Q: number[] = [];
  const ssy: number[] = [];
  let explainedX = 0;
  let explainedY = 0;

  for (let a = 0; a < nComp; a++) {
    const w = new Array<number>(p).fill(0);
    for (let j = 0; j < p; j++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += X[i][j] * y[i];
      w[j] = s;
    }
    const wNorm = Math.sqrt(w.reduce((acc, v) => acc + v * v, 0));
    if (wNorm <= 1e-12) break;
    for (let j = 0; j < p; j++) w[j] /= wNorm;

    const t = new Array<number>(n).fill(0);
    let tt = 0;
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = 0; j < p; j++) s += X[i][j] * w[j];
      t[i] = s;
      tt += s * s;
    }
    if (tt <= 1e-12) break;

    const pVec = new Array<number>(p).fill(0);
    let pp = 0;
    for (let j = 0; j < p; j++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += X[i][j] * t[i];
      pVec[j] = s / tt;
      pp += pVec[j] * pVec[j];
    }
    let q = 0;
    for (let i = 0; i < n; i++) q += y[i] * t[i];
    q /= tt;

    for (let i = 0; i < n; i++) {
      for (let j = 0; j < p; j++) X[i][j] -= t[i] * pVec[j];
      y[i] -= t[i] * q;
    }

    W.push(w);
    P.push(pVec);
    Q.push(q);
    const compSsy = q * q * tt;
    ssy.push(compSsy);
    explainedY += compSsy;
    explainedX += pp * tt;
  }

  const k = W.length;
  if (k === 0) return null;

  // R = W * (P'W)^-1, betaStd = R * Q
  const ptW = Array.from({ length: k }, (_, a) =>
    Array.from({ length: k }, (_, b) => {
      let s = 0;
      for (let j = 0; j < p; j++) s += P[a][j] * W[b][j];
      return s;
    }),
  );
  const invPtW = invertSmall(ptW);
  if (!invPtW) return null;

  const betaStd = new Array<number>(p).fill(0);
  for (let j = 0; j < p; j++) {
    let b = 0;
    for (let a = 0; a < k; a++) {
      let rja = 0;
      for (let c = 0; c < k; c++) rja += W[c][j] * invPtW[c][a];
      b += rja * Q[a];
    }
    betaStd[j] = b;
  }

  const betas = betaStd.map((bs, j) => (bs * ySd) / xSd[j]);
  let intercept = yMean;
  for (let j = 0; j < p; j++) intercept -= betas[j] * xMean[j];

  const totalSsy = ssy.reduce((a, b) => a + b, 0);
  const vips = new Array<number>(p).fill(0);
  for (let j = 0; j < p; j++) {
    let num = 0;
    for (let a = 0; a < k; a++) num += ssy[a] * W[a][j] * W[a][j];
    vips[j] = totalSsy > 1e-15 ? Math.sqrt((p * num) / totalSsy) : 0;
  }

  const r2X = Math.min(1, Math.max(0, explainedX / tssX));
  const r2Y = Math.min(1, Math.max(0, explainedY / tssY));
  return { betas, intercept, vips, r2X, r2Y, actualComp: k };
}

export function fitPlsRegression(input: {
  xMatrix: number[][];
  y: number[];
  varNames?: string[];
  nComp?: number;
}): PlsResult {
  const { xMatrix, y, nComp = 2 } = input;
  if (!Array.isArray(xMatrix) || xMatrix.length < 5 || !Array.isArray(y) || y.length !== xMatrix.length) {
    return { ok: false, error: "PLS regression requires at least 5 aligned (X, y) observations." };
  }
  const n = xMatrix.length;
  const p = xMatrix[0]?.length ?? 0;
  if (p < 2) {
    return { ok: false, error: "At least 2 predictor variables are required." };
  }
  const maxComp = Math.min(p, n - 2);
  if (!Number.isInteger(nComp) || nComp < 1 || nComp > maxComp) {
    return { ok: false, error: `Components must be an integer between 1 and ${maxComp}.` };
  }
  for (let i = 0; i < n; i++) {
    if (!Array.isArray(xMatrix[i]) || xMatrix[i].length !== p || xMatrix[i].some((v) => !Number.isFinite(v)) || !Number.isFinite(y[i])) {
      return { ok: false, error: `Row ${i + 1} contains invalid or non-finite values.` };
    }
  }
  const varNames =
    input.varNames && input.varNames.length === p
      ? input.varNames
      : Array.from({ length: p }, (_, j) => `X${j + 1}`);

  const full = runNipals(xMatrix, y, nComp);
  if (!full) {
    return { ok: false, error: "Predictors or response have zero variance; cannot fit PLS." };
  }

  // Exact leave-one-out cross-validated Q²
  const yMean = y.reduce((a, b) => a + b, 0) / n;
  const tss = y.reduce((a, v) => a + (v - yMean) ** 2, 0);
  let press = 0;
  for (let i = 0; i < n; i++) {
    const xSub = xMatrix.filter((_, idx) => idx !== i);
    const ySub = y.filter((_, idx) => idx !== i);
    const loo = runNipals(xSub, ySub, full.actualComp);
    if (!loo) {
      return { ok: false, error: "Degenerate leave-one-out fold (constant column after omitting a row)." };
    }
    let pred = loo.intercept;
    for (let j = 0; j < p; j++) pred += loo.betas[j] * xMatrix[i][j];
    press += (y[i] - pred) ** 2;
  }
  const q2Loo = tss > 1e-15 ? 1 - press / tss : 1;

  const tableData: TableData = {
    columns: ["Variable", "Coef (β)", "VIP Score", "Importance"],
    rows: [
      ...varNames.map((name, j) => [
        name,
        full.betas[j].toFixed(4),
        full.vips[j].toFixed(4),
        full.vips[j] >= 1 ? "High (VIP ≥ 1)" : full.vips[j] >= 0.8 ? "Moderate" : "Low",
      ]),
      ["Intercept", full.intercept.toFixed(4), "—", `${full.actualComp} comp`],
      ["Model Summary", `R²Y = ${(full.r2Y * 100).toFixed(1)}%`, `Q²_LOO = ${(q2Loo * 100).toFixed(1)}%`, `R²X = ${(full.r2X * 100).toFixed(1)}%`],
    ],
  };

  return {
    ok: true,
    n,
    p,
    nComp: full.actualComp,
    varNames,
    r2X: full.r2X,
    r2Y: full.r2Y,
    q2Loo,
    betas: full.betas,
    intercept: full.intercept,
    vips: full.vips,
    tableData,
  };
}
