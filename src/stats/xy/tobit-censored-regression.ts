// Left-Censored Type-I Tobit Regression via EM Algorithm (Roadmap S2-117).
import { normalCdf, normalPdf } from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const val = Number(trimmed);
  return Number.isFinite(val) ? val : null;
}

export function parseXyText(
  text: string,
): { ok: true; xs: number[]; ys: number[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[,\s;\t]+/).filter((s) => s.length > 0);
    if (parts.length !== 2) {
      return { ok: false, error: `Line ${i + 1} must have exactly 2 numeric values (x, y).` };
    }
    const x = parseStrictFinite(parts[0]);
    const y = parseStrictFinite(parts[1]);
    if (x === null || y === null) {
      if (i === 0 && /[a-zA-Z]/.test(lines[i])) continue;
      return { ok: false, error: `Line ${i + 1} contains non-finite or invalid numbers.` };
    }
    xs.push(x);
    ys.push(y);
  }
  if (xs.length === 0) {
    return { ok: false, error: "No valid (x, y) rows found." };
  }
  return { ok: true, xs, ys };
}

function fitOls(xs: number[], ys: number[]): { b0: number; b1: number; sigma: number } | null {
  const n = xs.length;
  if (n < 2) return null;
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    sxx += dx * dx;
    sxy += dx * (ys[i] - my);
  }
  if (!(sxx > 0)) return null;
  const b1 = sxy / sxx;
  const b0 = my - b1 * mx;
  let rss = 0;
  for (let i = 0; i < n; i++) {
    const r = ys[i] - (b0 + b1 * xs[i]);
    rss += r * r;
  }
  // Floor relative to the y scale: an absolute 1e-6 floor swamps data at
  // y ~ 1e-9 and destroys the EM conditional expectations.
  const yScale = Math.max(...ys.map((v) => Math.abs(v)), Number.MIN_VALUE);
  const sigma = Math.max(Math.sqrt(rss / n), 1e-12 * yScale);
  return { b0, b1, sigma };
}

// Inverse Mills ratio phi(z) / Phi(z) with asymptotic guard for z < -8
function invMillsLeft(z: number): number {
  if (z < -8) {
    return -z - 1 / z;
  }
  const cdf = normalCdf(z);
  if (cdf <= 1e-300) return Math.max(0, -z - 1 / z);
  return normalPdf(z, 0, 1) / cdf;
}

export type TobitResult =
  | {
      ok: true;
      n: number;
      censoredCount: number;
      censoredPct: number;
      threshold: number;
      intercept: number;
      slope: number;
      sigma: number;
      logLik: number;
      olsIntercept: number;
      olsSlope: number;
      iterations: number;
      tableData: TableData;
    }
  | { ok: false; error: string };

export function fitTobitLeftCensored(
  xs: number[],
  ys: number[],
  threshold: number,
  maxIter = 500,
  tol = 1e-9,
): TobitResult {
  const n = xs.length;
  if (n !== ys.length) {
    return { ok: false, error: "x and y arrays must have equal length." };
  }
  if (!Number.isFinite(threshold)) {
    return { ok: false, error: "Censoring threshold L must be a finite number." };
  }
  if (n < 5) {
    return { ok: false, error: "At least 5 observations are required for Tobit regression." };
  }
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) {
      return { ok: false, error: "All x and y values must be finite numbers." };
    }
  }

  const uncensX: number[] = [];
  const uncensY: number[] = [];
  const isCensored: boolean[] = [];
  let censoredCount = 0;
  for (let i = 0; i < n; i++) {
    if (ys[i] <= threshold) {
      isCensored.push(true);
      censoredCount++;
    } else {
      isCensored.push(false);
      uncensX.push(xs[i]);
      uncensY.push(ys[i]);
    }
  }
  if (uncensX.length < 3) {
    return { ok: false, error: "At least 3 uncensored observations (y > L) are required." };
  }

  const naiveOls = fitOls(xs, ys);
  if (!naiveOls) {
    return { ok: false, error: "Predictor x must have positive variance." };
  }
  const init = fitOls(uncensX, uncensY) ?? naiveOls;
  let b0 = init.b0;
  let b1 = init.b1;
  let sigma = init.sigma;

  const yScale = Math.max(...ys.map((v) => Math.abs(v)), Math.abs(threshold), Number.MIN_VALUE);
  let iterations = 0;
  const yStar = new Array<number>(n);
  const eSq = new Array<number>(n);

  for (let iter = 1; iter <= maxIter; iter++) {
    iterations = iter;
    for (let i = 0; i < n; i++) {
      const mu = b0 + b1 * xs[i];
      if (!isCensored[i]) {
        yStar[i] = ys[i];
        eSq[i] = (ys[i] - mu) * (ys[i] - mu);
      } else {
        const z = (threshold - mu) / sigma;
        const lam = invMillsLeft(z);
        yStar[i] = mu - sigma * lam;
        const factor = Math.max(1 - z * lam, 0);
        eSq[i] = sigma * sigma * factor;
      }
    }

    const updated = fitOls(xs, yStar);
    if (!updated) break;
    const newB0 = updated.b0;
    const newB1 = updated.b1;
    let sumESq = 0;
    for (let i = 0; i < n; i++) {
      const muNew = newB0 + newB1 * xs[i];
      if (!isCensored[i]) {
        const d = ys[i] - muNew;
        sumESq += d * d;
      } else {
        const d = yStar[i] - muNew;
        const muOld = b0 + b1 * xs[i];
        const z = (threshold - muOld) / sigma;
        const lam = invMillsLeft(z);
        const condVar = sigma * sigma * Math.max(1 - z * lam - lam * lam, 0);
        sumESq += d * d + condVar;
      }
    }
    const newSigma = Math.max(Math.sqrt(sumESq / n), 1e-12 * yScale);

    const delta = Math.max(
      Math.abs(newB0 - b0),
      Math.abs(newB1 - b1),
      Math.abs(newSigma - sigma),
    );
    b0 = newB0;
    b1 = newB1;
    sigma = newSigma;
    if (delta < tol * Math.min(1, yScale)) break;
  }

  let logLik = 0;
  for (let i = 0; i < n; i++) {
    const mu = b0 + b1 * xs[i];
    if (!isCensored[i]) {
      const z = (ys[i] - mu) / sigma;
      logLik += -Math.log(sigma) - 0.5 * Math.log(2 * Math.PI) - 0.5 * z * z;
    } else {
      const z = (threshold - mu) / sigma;
      const p = Math.max(normalCdf(z), 1e-300);
      logLik += Math.log(p);
    }
  }
  const censoredPct = (100 * censoredCount) / n;

  return {
    ok: true,
    n,
    censoredCount,
    censoredPct,
    threshold,
    intercept: b0,
    slope: b1,
    sigma,
    logLik,
    olsIntercept: naiveOls.b0,
    olsSlope: naiveOls.b1,
    iterations,
    tableData: {
      columns: ["Parameter", "Tobit MLE", "Naive OLS"],
      rows: [
        ["Intercept (β0)", b0.toFixed(4), naiveOls.b0.toFixed(4)],
        ["Slope (β1)", b1.toFixed(4), naiveOls.b1.toFixed(4)],
        ["Scale (σ)", sigma.toFixed(4), naiveOls.sigma.toFixed(4)],
        ["Log-likelihood", logLik.toFixed(2), "—"],
        ["Censored (≤ L)", `${censoredCount} (${censoredPct.toFixed(1)}%)`, "—"],
      ],
    },
  };
}
