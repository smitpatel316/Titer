// Elastic Net / Lasso / Ridge Regularized Regression via Coordinate Descent (Roadmap S2-118).
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseDesignMatrix(
  text: string,
): { ok: true; X: number[][]; y: number[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const X: number[][] = [];
  const y: number[] = [];
  let expectedCols = -1;
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\s;\t]+/).filter((s) => s.length > 0);
    if (parts.length < 2) {
      return { ok: false, error: `Line ${i + 1} must contain at least 1 feature and 1 target (y).` };
    }
    const nums = parts.map(parseStrictFinite);
    if (nums.some((v) => v === null)) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1} contains non-finite or invalid numbers.` };
    }
    const row = nums as number[];
    if (expectedCols === -1) {
      expectedCols = row.length;
    } else if (row.length !== expectedCols) {
      return { ok: false, error: `Line ${i + 1} has ${row.length} columns; expected ${expectedCols}.` };
    }
    X.push(row.slice(0, row.length - 1));
    y.push(row[row.length - 1]);
  }
  if (X.length === 0) {
    return { ok: false, error: "No valid numeric rows found." };
  }
  return { ok: true, X, y };
}

function softThreshold(z: number, gamma: number): number {
  if (z > gamma) return z - gamma;
  if (z < -gamma) return z + gamma;
  return 0;
}

function fitCore(
  X: number[][],
  y: number[],
  lambda: number,
  alpha: number,
  maxIter = 800,
  tol = 1e-10,
): { intercept: number; coefficients: number[] } {
  const n = X.length;
  const p = X[0].length;
  const yMean = y.reduce((s, v) => s + v, 0) / n;
  const yc = y.map((v) => v - yMean);

  const xMean = new Array<number>(p).fill(0);
  const xSd = new Array<number>(p).fill(0);
  for (let j = 0; j < p; j++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += X[i][j];
    xMean[j] = s / n;
    let ss = 0;
    for (let i = 0; i < n; i++) {
      const d = X[i][j] - xMean[j];
      ss += d * d;
    }
    xSd[j] = Math.sqrt(ss / n);
  }

  const Xs: number[][] = X.map((row) =>
    row.map((v, j) => (xSd[j] > 1e-12 ? (v - xMean[j]) / xSd[j] : 0)),
  );

  const beta = new Array<number>(p).fill(0);
  const resid = yc.slice();
  const l1 = lambda * alpha;
  const denom = 1 + lambda * (1 - alpha);

  for (let iter = 0; iter < maxIter; iter++) {
    let maxChange = 0;
    for (let j = 0; j < p; j++) {
      if (xSd[j] <= 1e-12) continue;
      let rho = 0;
      for (let i = 0; i < n; i++) {
        rho += Xs[i][j] * (resid[i] + Xs[i][j] * beta[j]);
      }
      rho /= n;
      const newBj = softThreshold(rho, l1) / denom;
      const diff = newBj - beta[j];
      if (diff !== 0) {
        for (let i = 0; i < n; i++) {
          resid[i] -= Xs[i][j] * diff;
        }
        beta[j] = newBj;
        if (Math.abs(diff) > maxChange) maxChange = Math.abs(diff);
      }
    }
    if (maxChange < tol) break;
  }

  const coefficients = beta.map((b, j) => (xSd[j] > 1e-12 ? b / xSd[j] : 0));
  let intercept = yMean;
  for (let j = 0; j < p; j++) {
    intercept -= coefficients[j] * xMean[j];
  }
  return { intercept, coefficients };
}

export type ElasticNetResult =
  | {
      ok: true;
      n: number;
      p: number;
      lambda: number;
      alpha: number;
      intercept: number;
      coefficients: number[];
      nonZeroCount: number;
      r2: number;
      rmse: number;
      cvRmse: number | null;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitElasticNet(
  X: number[][],
  y: number[],
  lambda: number,
  alpha: number,
): ElasticNetResult {
  if (!Number.isFinite(lambda) || lambda < 0) {
    return { ok: false, error: "Penalty λ must be a finite number ≥ 0." };
  }
  if (!Number.isFinite(alpha) || alpha < 0 || alpha > 1) {
    return { ok: false, error: "Mixing parameter α must be in [0, 1]." };
  }
  const n = X.length;
  if (n < 3 || n !== y.length) {
    return { ok: false, error: "At least 3 rows matching y length are required." };
  }
  const p = X[0].length;
  if (p < 1) {
    return { ok: false, error: "At least 1 predictor column is required." };
  }
  for (let i = 0; i < n; i++) {
    if (X[i].length !== p) {
      return { ok: false, error: "All rows must have the same number of predictor columns." };
    }
    if (!Number.isFinite(y[i]) || X[i].some((v) => !Number.isFinite(v))) {
      return { ok: false, error: "All predictor and target values must be finite numbers." };
    }
  }

  const { intercept, coefficients } = fitCore(X, y, lambda, alpha);
  const yMean = y.reduce((s, v) => s + v, 0) / n;
  let rss = 0;
  let tss = 0;
  for (let i = 0; i < n; i++) {
    let pred = intercept;
    for (let j = 0; j < p; j++) pred += X[i][j] * coefficients[j];
    const e = y[i] - pred;
    rss += e * e;
    const dy = y[i] - yMean;
    tss += dy * dy;
  }
  const rmse = Math.sqrt(rss / n);
  const r2 = tss > 0 ? 1 - rss / tss : 0;
  const nonZeroCount = coefficients.filter((c) => Math.abs(c) > 1e-10).length;

  let cvRmse: number | null = null;
  if (n >= 5) {
    const folds = 5;
    let cvSse = 0;
    for (let f = 0; f < folds; f++) {
      const trX: number[][] = [];
      const trY: number[] = [];
      const vaX: number[][] = [];
      const vaY: number[] = [];
      for (let i = 0; i < n; i++) {
        if (i % folds === f) {
          vaX.push(X[i]);
          vaY.push(y[i]);
        } else {
          trX.push(X[i]);
          trY.push(y[i]);
        }
      }
      const m = fitCore(trX, trY, lambda, alpha);
      for (let i = 0; i < vaX.length; i++) {
        let pred = m.intercept;
        for (let j = 0; j < p; j++) pred += vaX[i][j] * m.coefficients[j];
        const e = vaY[i] - pred;
        cvSse += e * e;
      }
    }
    cvRmse = Math.sqrt(cvSse / n);
  }

  const rows: string[][] = [
    ["Intercept", intercept.toFixed(4), "unstandardized"],
    ...coefficients.map((c, j) => [`X${j + 1}`, c.toFixed(4), Math.abs(c) > 1e-10 ? "active" : "zeroed"]),
    ["R²", r2.toFixed(4), `RMSE = ${rmse.toFixed(4)}`],
    ["5-fold CV RMSE", cvRmse !== null ? cvRmse.toFixed(4) : "—", `λ=${lambda}, α=${alpha}`],
  ];

  return {
    ok: true,
    n,
    p,
    lambda,
    alpha,
    intercept,
    coefficients,
    nonZeroCount,
    r2,
    rmse,
    cvRmse,
    tableData: {
      columns: ["Term", "Coefficient", "Notes"],
      rows,
    },
  };
}
