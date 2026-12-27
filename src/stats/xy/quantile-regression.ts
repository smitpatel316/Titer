// Quantile Regression: 1D Check-Loss Minimization (grid + golden-section) + Pairs Bootstrap (Roadmap S2-82).
import { normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface QuantilePoint {
  x: number;
  y: number;
}

export interface QuantileRegressionSuccess {
  ok: true;
  n: number;
  tau: number;
  intercept: number;
  slope: number;
  seIntercept: number;
  seSlope: number;
  ciSlopeLow: number;
  ciSlopeHigh: number;
  pSlope: number;
  pseudoR1: number;
  checkLoss: number;
  olsIntercept: number;
  olsSlope: number;
  bootValid: number;
  tableData: TableData;
}

export interface QuantileRegressionError {
  ok: false;
  error: string;
}

export type QuantileRegressionResult = QuantileRegressionSuccess | QuantileRegressionError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function quantileSorted(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  if (sorted.length === 1) return sorted[0];
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  const frac = pos - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

function optimalIntercept(vals: number[], tau: number): number {
  const s = [...vals].sort((a, b) => a - b);
  const n = s.length;
  const tn = tau * n;
  const k = Math.round(tn);
  if (Math.abs(tn - k) < 1e-12 && k >= 1 && k <= n - 1) {
    return 0.5 * (s[k - 1] + s[k]);
  }
  const idx = Math.min(n - 1, Math.max(0, Math.floor(tn)));
  return s[idx];
}

function checkLossSum(residuals: number[], tau: number): number {
  let sum = 0;
  for (let i = 0; i < residuals.length; i++) {
    const r = residuals[i];
    sum += r >= 0 ? tau * r : (tau - 1) * r;
  }
  return sum;
}

function fitOls(pts: QuantilePoint[], idxs?: number[]) {
  const n = idxs ? idxs.length : pts.length;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[idxs ? idxs[i] : i];
    sx += p.x;
    sy += p.y;
  }
  const mx = sx / n;
  const my = sy / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[idxs ? idxs[i] : i];
    const dx = p.x - mx;
    const dy = p.y - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx <= 0) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const sse = Math.max(0, syy - slope * sxy);
  const seSlope = n > 2 ? Math.sqrt(sse / (n - 2) / sxx) : Math.abs(slope) + 1;
  return { slope, intercept, seSlope };
}

function solveQuantileLine(pts: QuantilePoint[], tau: number, idxs?: number[]) {
  const ols = fitOls(pts, idxs);
  if (!ols) return null;
  const n = idxs ? idxs.length : pts.length;
  const resBuf = new Array<number>(n);

  const evalSlope = (b1: number) => {
    for (let i = 0; i < n; i++) {
      const p = pts[idxs ? idxs[i] : i];
      resBuf[i] = p.y - b1 * p.x;
    }
    const b0 = optimalIntercept(resBuf, tau);
    let loss = 0;
    for (let i = 0; i < n; i++) {
      const r = resBuf[i] - b0;
      loss += r >= 0 ? tau * r : (tau - 1) * r;
    }
    return { b0, loss };
  };

  let w = 5 * ols.seSlope + Math.abs(ols.slope);
  let lo = ols.slope - w;
  let hi = ols.slope + w;
  let flo = evalSlope(lo).loss;
  let fhi = evalSlope(hi).loss;
  const fmid = evalSlope(ols.slope).loss;

  for (let step = 0; step < 30; step++) {
    const nextLo = lo - w;
    const fnLo = evalSlope(nextLo).loss;
    if (fnLo < flo || fnLo <= fmid) {
      lo = nextLo;
      flo = fnLo;
      w *= 2;
    } else {
      break;
    }
  }
  w = 5 * ols.seSlope + Math.abs(ols.slope);
  for (let step = 0; step < 30; step++) {
    const nextHi = hi + w;
    const fnHi = evalSlope(nextHi).loss;
    if (fnHi < fhi || fnHi <= fmid) {
      hi = nextHi;
      fhi = fnHi;
      w *= 2;
    } else {
      break;
    }
  }

  const phi = (Math.sqrt(5) - 1) / 2;
  let c = hi - phi * (hi - lo);
  let d = lo + phi * (hi - lo);
  let fc = evalSlope(c).loss;
  let fd = evalSlope(d).loss;
  for (let iter = 0; iter < 80; iter++) {
    if (fc <= fd) {
      hi = d;
      d = c;
      fd = fc;
      c = hi - phi * (hi - lo);
      fc = evalSlope(c).loss;
    } else {
      lo = c;
      c = d;
      fc = fd;
      d = lo + phi * (hi - lo);
      fd = evalSlope(d).loss;
    }
  }
  const slope = 0.5 * (lo + hi);
  const { b0: intercept, loss } = evalSlope(slope);
  return { slope, intercept, loss, ols };
}

export function parseQuantilePoints(
  text: string,
): { ok: true; points: QuantilePoint[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 5) {
    return { ok: false, error: "Enter at least 5 (X, Y) observations." };
  }

  let start = 0;
  const first = lines[0].split(/[,\t;\s]+/);
  if (first.every((t) => parseStrictFinite(t) === null)) {
    if (first.length !== 2) {
      return { ok: false, error: "Header must have 2 columns (X, Y)." };
    }
    start = 1;
  }

  const dataLines = lines.slice(start);
  if (dataLines.length < 5) {
    return { ok: false, error: "Enter at least 5 numeric (X, Y) data rows." };
  }

  const points: QuantilePoint[] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const tokens = dataLines[i].split(/[,\t;\s]+/);
    if (tokens.length !== 2) {
      return { ok: false, error: `Row ${i + 1} expected 2 columns (X, Y), got ${tokens.length}.` };
    }
    const x = parseStrictFinite(tokens[0]);
    const y = parseStrictFinite(tokens[1]);
    if (x === null || y === null) {
      return { ok: false, error: `Row ${i + 1} contains an invalid numeric value.` };
    }
    points.push({ x, y });
  }
  return { ok: true, points };
}

export function fitQuantileRegression(input: {
  points: QuantilePoint[];
  tau?: number;
  nBoot?: number;
  seed?: number;
  alpha?: number;
}): QuantileRegressionResult {
  const { points, tau = 0.5, nBoot = 400, seed = 42, alpha = 0.05 } = input;
  if (!Array.isArray(points) || points.length < 5) {
    return { ok: false, error: "Quantile regression requires at least 5 points." };
  }
  if (!Number.isFinite(tau) || tau < 0.05 || tau > 0.95) {
    return { ok: false, error: "Quantile τ must be between 0.05 and 0.95." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Number.isInteger(nBoot) || nBoot < 100 || nBoot > 2000) {
    return { ok: false, error: "Bootstrap resamples must be an integer between 100 and 2,000." };
  }
  if (!Number.isInteger(seed)) {
    return { ok: false, error: "Seed must be an integer." };
  }
  for (let i = 0; i < points.length; i++) {
    if (!Number.isFinite(points[i].x) || !Number.isFinite(points[i].y)) {
      return { ok: false, error: `Point ${i + 1} contains non-finite values.` };
    }
  }

  const fit = solveQuantileLine(points, tau);
  if (!fit) {
    return { ok: false, error: "X values are constant; cannot fit regression slope." };
  }

  const { slope, intercept, loss: checkLoss, ols } = fit;
  const ys = points.map((p) => p.y);
  const yNull = optimalIntercept(ys, tau);
  const nullLoss = checkLossSum(
    ys.map((y) => y - yNull),
    tau,
  );
  const pseudoR1 = nullLoss > 0 ? Math.min(1, Math.max(0, 1 - checkLoss / nullLoss)) : 1;

  // Deterministic pairs bootstrap
  const n = points.length;
  const rng = mulberry32(seed);
  const bootSlopes: number[] = [];
  const bootIntercepts: number[] = [];
  const idxs = new Array<number>(n);

  for (let b = 0; b < nBoot; b++) {
    for (let i = 0; i < n; i++) idxs[i] = Math.floor(rng() * n);
    const bf = solveQuantileLine(points, tau, idxs);
    if (bf) {
      bootSlopes.push(bf.slope);
      bootIntercepts.push(bf.intercept);
    }
  }
  if (bootSlopes.length < 0.8 * nBoot) {
    return { ok: false, error: "Too many degenerate bootstrap resamples (insufficient X spread)." };
  }

  const meanS = bootSlopes.reduce((a, v) => a + v, 0) / bootSlopes.length;
  const meanI = bootIntercepts.reduce((a, v) => a + v, 0) / bootIntercepts.length;
  const seSlope = Math.sqrt(
    bootSlopes.reduce((a, v) => a + (v - meanS) ** 2, 0) / Math.max(1, bootSlopes.length - 1),
  );
  const seIntercept = Math.sqrt(
    bootIntercepts.reduce((a, v) => a + (v - meanI) ** 2, 0) / Math.max(1, bootIntercepts.length - 1),
  );

  bootSlopes.sort((a, b) => a - b);
  const ciSlopeLow = quantileSorted(bootSlopes, alpha / 2);
  const ciSlopeHigh = quantileSorted(bootSlopes, 1 - alpha / 2);
  const pSlope =
    seSlope > 0
      ? Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(slope / seSlope)))))
      : slope !== 0
        ? 0
        : 1;

  const fmtP = pSlope < 1e-4 && pSlope > 0 ? pSlope.toExponential(2) : pSlope.toFixed(4);
  const tableData: TableData = {
    columns: ["Metric", "Quantile Fit", "OLS Reference", "Notes"],
    rows: [
      ["Quantile (τ)", tau.toFixed(2), "Mean", `n = ${n}, B = ${bootSlopes.length}`],
      ["Intercept", intercept.toFixed(4), ols.intercept.toFixed(4), `Boot SE = ${seIntercept.toFixed(4)}`],
      ["Slope", slope.toFixed(4), ols.slope.toFixed(4), `Boot SE = ${seSlope.toFixed(4)}`],
      ["Slope CI", `[${ciSlopeLow.toFixed(4)}, ${ciSlopeHigh.toFixed(4)}]`, "—", `${((1 - alpha) * 100).toFixed(0)}% pairs bootstrap`],
      ["Slope p-value", fmtP, "—", "Two-sided Wald z-test (bootstrap SE); may disagree with percentile CI at small n"],
      ["Koenker–Machado R¹", pseudoR1.toFixed(4), "—", `Check loss = ${checkLoss.toFixed(3)}`],
    ],
  };

  return {
    ok: true,
    n,
    tau,
    intercept,
    slope,
    seIntercept,
    seSlope,
    ciSlopeLow,
    ciSlopeHigh,
    pSlope,
    pseudoR1,
    checkLoss,
    olsIntercept: ols.intercept,
    olsSlope: ols.slope,
    bootValid: bootSlopes.length,
    tableData,
  };
}
