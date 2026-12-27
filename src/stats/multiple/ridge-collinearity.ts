// Collinearity Diagnostics (VIF / Tolerance / Condition Index) & Ridge Regression with GCV (Roadmap S2-74).
import type { TableData } from "../../store/types";

export interface RidgeRow {
  feature: string;
  ridgeCoef: number;
  olsCoef: number;
  ridgeStdCoef: number;
  olsStdCoef: number;
  vif: number;
  tolerance: number;
}

export interface RidgeCollinearityInput {
  y: number[];
  x: number[][]; // n rows × p columns
  featureNames?: string[];
  lambda?: number; // optional manual override; defaults to GCV optimal
}

export interface RidgeCollinearitySuccess {
  ok: true;
  n: number;
  p: number;
  lambdaUsed: number;
  optimalLambdaGcv: number;
  isAutoLambda: boolean;
  intercept: number;
  olsIntercept: number;
  r2: number;
  olsR2: number;
  effectiveDf: number;
  gcv: number;
  conditionNumber: number;
  maxVif: number;
  eigenvalues: number[];
  features: RidgeRow[];
  tableData: TableData;
}

export interface RidgeCollinearityError {
  ok: false;
  error: string;
}

export type RidgeCollinearityResult =
  | RidgeCollinearitySuccess
  | RidgeCollinearityError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseMultipleRegressionTable(
  text: string,
): { ok: true; y: number[]; x: number[][]; featureNames: string[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 4) {
    return { ok: false, error: "Enter at least 4 data rows (y, x1, x2, ...)." };
  }

  let startRow = 0;
  const firstTokens = lines[0].split(/[,\t;\s]+/);
  let featureNames: string[] = [];
  if (firstTokens.every((t) => parseStrictFinite(t) === null)) {
    if (firstTokens.length < 3) {
      return { ok: false, error: "Header must include y and at least 2 predictors." };
    }
    featureNames = firstTokens.slice(1).map((h, i) => h || `X${i + 1}`);
    startRow = 1;
  }

  const dataLines = lines.slice(startRow);
  const y: number[] = [];
  const x: number[][] = [];
  let cols = -1;
  for (let r = 0; r < dataLines.length; r++) {
    const tokens = dataLines[r].split(/[,\t;\s]+/);
    if (cols < 0) cols = tokens.length;
    if (cols < 3) {
      return { ok: false, error: "Provide y plus at least 2 predictor columns (≥3 columns total)." };
    }
    if (tokens.length !== cols) {
      return { ok: false, error: `Row ${r + 1} expected ${cols} columns, got ${tokens.length}.` };
    }
    const vals: number[] = [];
    for (let c = 0; c < cols; c++) {
      const v = parseStrictFinite(tokens[c]);
      if (v === null) {
        return { ok: false, error: `Row ${r + 1}, col ${c + 1} is not a valid finite number.` };
      }
      vals.push(v);
    }
    y.push(vals[0]);
    x.push(vals.slice(1));
  }

  const p = cols - 1;
  if (startRow === 1 && featureNames.length !== p) {
    return { ok: false, error: `Header has ${featureNames.length + 1} columns but data rows have ${cols}.` };
  }
  if (featureNames.length !== p) {
    featureNames = Array.from({ length: p }, (_, i) => `X${i + 1}`);
  }
  return { ok: true, y, x, featureNames };
}

function invertMatrix(mat: number[][]): number[][] | null {
  const n = mat.length;
  const aug = mat.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let col = 0; col < n; col++) {
    let pivot = col;
    let best = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r][col]) > best) {
        best = Math.abs(aug[r][col]);
        pivot = r;
      }
    }
    if (best < 1e-12) return null;
    if (pivot !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivot];
      aug[pivot] = tmp;
    }
    const div = aug[col][col];
    for (let j = 0; j < 2 * n; j++) aug[col][j] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let j = 0; j < 2 * n; j++) {
        aug[r][j] -= factor * aug[col][j];
      }
    }
  }
  return aug.map((row) => row.slice(n));
}

function solveLinear(a: number[][], b: number[]): number[] | null {
  const n = a.length;
  const aug = a.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    let best = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r][col]) > best) {
        best = Math.abs(aug[r][col]);
        pivot = r;
      }
    }
    if (best < 1e-12) return null;
    if (pivot !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivot];
      aug[pivot] = tmp;
    }
    const div = aug[col][col];
    for (let j = col; j <= n; j++) aug[col][j] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let j = col; j <= n; j++) {
        aug[r][j] -= factor * aug[col][j];
      }
    }
  }
  return aug.map((row) => row[n]);
}

function symmetricEigenvalues(sym: number[][]): number[] {
  const n = sym.length;
  const a = sym.map((r) => [...r]);
  for (let sweep = 0; sweep < 200; sweep++) {
    let maxOff = 0;
    let p = 0;
    let q = 1;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const val = Math.abs(a[i][j]);
        if (val > maxOff) {
          maxOff = val;
          p = i;
          q = j;
        }
      }
    }
    if (maxOff < 1e-12) break;
    const app = a[p][p];
    const aqq = a[q][q];
    const apq = a[p][q];
    const phi = 0.5 * Math.atan2(2 * apq, aqq - app);
    const c = Math.cos(phi);
    const s = Math.sin(phi);

    for (let i = 0; i < n; i++) {
      if (i === p || i === q) continue;
      const aip = a[i][p];
      const aiq = a[i][q];
      a[i][p] = c * aip - s * aiq;
      a[p][i] = a[i][p];
      a[i][q] = s * aip + c * aiq;
      a[q][i] = a[i][q];
    }
    a[p][p] = c * c * app - 2 * s * c * apq + s * s * aqq;
    a[q][q] = s * s * app + 2 * s * c * apq + c * c * aqq;
    a[p][q] = 0;
    a[q][p] = 0;
  }
  return a.map((row, i) => Math.max(0, row[i])).sort((u, v) => v - u);
}

export function computeRidgeCollinearity(input: RidgeCollinearityInput): RidgeCollinearityResult {
  const { y, x, lambda } = input;
  if (!Array.isArray(y) || !Array.isArray(x) || y.length !== x.length) {
    return { ok: false, error: "Outcome vector y and predictor matrix x must have equal row counts." };
  }
  const n = y.length;
  const p = x[0]?.length ?? 0;
  if (p < 2 || p > 12) {
    return { ok: false, error: "Predictor count p must be between 2 and 12." };
  }
  if (n < p + 2) {
    return { ok: false, error: `Need at least ${p + 2} observations for ${p} predictors.` };
  }
  if (lambda !== undefined && (!Number.isFinite(lambda) || lambda < 0)) {
    return { ok: false, error: "Ridge penalty λ must be a finite number >= 0." };
  }
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(y[i]) || !Array.isArray(x[i]) || x[i].length !== p) {
      return { ok: false, error: `Invalid or ragged row ${i + 1}.` };
    }
    for (let j = 0; j < p; j++) {
      if (!Number.isFinite(x[i][j])) {
        return { ok: false, error: `Row ${i + 1}, predictor ${j + 1} is not finite.` };
      }
    }
  }

  const featureNames =
    input.featureNames && input.featureNames.length === p
      ? input.featureNames
      : Array.from({ length: p }, (_, i) => `X${i + 1}`);

  const meanY = y.reduce((a, b) => a + b, 0) / n;
  const yc = y.map((v) => v - meanY);
  const ssTotY = yc.reduce((a, v) => a + v * v, 0);
  if (ssTotY === 0) {
    return { ok: false, error: "Outcome y has zero variance." };
  }

  const meansX = new Array<number>(p).fill(0);
  const sdsX = new Array<number>(p).fill(0);
  for (let j = 0; j < p; j++) {
    const mean = x.reduce((a, row) => a + row[j], 0) / n;
    const ss = x.reduce((a, row) => a + (row[j] - mean) ** 2, 0);
    const sd = Math.sqrt(ss / (n - 1));
    if (sd === 0) {
      return { ok: false, error: `Predictor "${featureNames[j]}" has zero variance.` };
    }
    meansX[j] = mean;
    sdsX[j] = sd;
  }

  const z: number[][] = x.map((row) => row.map((v, j) => (v - meansX[j]) / sdsX[j]));
  const ztz: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const zty = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < p; j++) {
      zty[j] += z[i][j] * yc[i];
      for (let k = 0; k < p; k++) {
        ztz[j][k] += z[i][j] * z[i][k];
      }
    }
  }

  const corr: number[][] = ztz.map((row) => row.map((v) => v / (n - 1)));
  const corrInv = invertMatrix(corr);
  if (!corrInv) {
    return { ok: false, error: "Predictor correlation matrix is exactly singular (perfect collinearity)." };
  }
  const vifs = corrInv.map((row, j) => Math.max(1, row[j]));
  const maxVif = Math.max(...vifs);
  const eigenvalues = symmetricEigenvalues(corr);
  const eigMax = eigenvalues[0];
  const eigMin = eigenvalues[eigenvalues.length - 1];
  const conditionNumber = Math.sqrt(eigMax / Math.max(1e-15, eigMin));

  const solveAtLambda = (lam: number) => {
    const mat = ztz.map((row, i) => row.map((v, j) => (i === j ? v + lam : v)));
    const betaStd = solveLinear(mat, zty);
    if (!betaStd) return null;
    let rss = 0;
    for (let i = 0; i < n; i++) {
      let pred = 0;
      for (let j = 0; j < p; j++) pred += z[i][j] * betaStd[j];
      const err = yc[i] - pred;
      rss += err * err;
    }
    let effDf = 0;
    for (let m = 0; m < p; m++) {
      const dm = (n - 1) * eigenvalues[m];
      effDf += dm / (dm + lam);
    }
    const denom = Math.max(1e-6, 1 - (1 + effDf) / n);
    const gcv = rss / n / (denom * denom);
    return { betaStd, rss, effDf, gcv };
  };

  const olsFit = solveAtLambda(0);
  if (!olsFit) {
    return { ok: false, error: "OLS system could not be solved due to rank deficiency." };
  }

  // 41-point log-spaced GCV grid including 0. Z'Z entries scale with
  // (n - 1), so the grid must scale with n or large samples can never
  // reach the GCV-optimal penalty.
  const grid: number[] = [0];
  for (let i = 0; i < 40; i++) {
    grid.push((n - 1) * Math.pow(10, -3 + (6 * i) / 39));
  }
  let optimalLambdaGcv = 0;
  let bestGcv = olsFit.gcv;
  for (const cand of grid) {
    const fit = solveAtLambda(cand);
    if (fit && fit.gcv < bestGcv) {
      bestGcv = fit.gcv;
      optimalLambdaGcv = cand;
    }
  }

  const isAutoLambda = lambda === undefined;
  const lambdaUsed = isAutoLambda ? optimalLambdaGcv : lambda;
  const chosen = solveAtLambda(lambdaUsed);
  if (!chosen) {
    return { ok: false, error: "Ridge system could not be solved at the selected λ." };
  }

  const features: RidgeRow[] = featureNames.map((feature, j) => {
    const ridgeCoef = chosen.betaStd[j] / sdsX[j];
    const olsCoef = olsFit.betaStd[j] / sdsX[j];
    return {
      feature,
      ridgeCoef,
      olsCoef,
      ridgeStdCoef: chosen.betaStd[j],
      olsStdCoef: olsFit.betaStd[j],
      vif: vifs[j],
      tolerance: 1 / vifs[j],
    };
  });

  const intercept =
    meanY - features.reduce((acc, f, j) => acc + f.ridgeCoef * meansX[j], 0);
  const olsIntercept =
    meanY - features.reduce((acc, f, j) => acc + f.olsCoef * meansX[j], 0);
  const r2 = Math.max(0, Math.min(1, 1 - chosen.rss / ssTotY));
  const olsR2 = Math.max(0, Math.min(1, 1 - olsFit.rss / ssTotY));

  const tableData: TableData = {
    columns: ["Feature", "Ridge Coef", "OLS Coef", "VIF", "Tolerance"],
    rows: [
      ["(Intercept)", intercept.toFixed(4), olsIntercept.toFixed(4), "—", "—"],
      ...features.map((f): (string | null)[] => [
        f.feature,
        f.ridgeCoef.toFixed(4),
        f.olsCoef.toFixed(4),
        f.vif.toFixed(2),
        f.tolerance.toFixed(4),
      ]),
    ],
  };

  return {
    ok: true,
    n,
    p,
    lambdaUsed,
    optimalLambdaGcv,
    isAutoLambda,
    intercept,
    olsIntercept,
    r2,
    olsR2,
    effectiveDf: chosen.effDf,
    gcv: chosen.gcv,
    conditionNumber,
    maxVif,
    eigenvalues,
    features,
    tableData,
  };
}
