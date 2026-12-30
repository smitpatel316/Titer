// CLSI EP14-A3 reference material commutability via OLS prediction interval (Roadmap S2-300).
import type { TableData } from "../../store/types";
import { centralTQuantile } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface Ep14Pair {
  x: number;
  y: number;
}

export function parseEp14PairsText(raw: string): Result<{ pairs: Ep14Pair[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 10) {
    return { ok: false, error: "Enter at least 10 clinical patient pairs (x, y)." };
  }
  const pairs: Ep14Pair[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 2) {
      return { ok: false, error: `Row ${i + 1}: expected exactly 2 finite numbers (methodX methodY).` };
    }
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return { ok: false, error: `Row ${i + 1}: values must be finite numbers.` };
    }
    pairs.push({ x, y });
  }
  return finiteOk({ ok: true, pairs });
}

export interface ClsiEp14Result {
  n: number;
  slope: number;
  intercept: number;
  syx: number;
  yPredicted: number;
  piLow: number;
  piHigh: number;
  commutable: boolean;
  logTransform: boolean;
  tableData: TableData;
}

export function computeClsiEp14Commutability(input: {
  pairs: Ep14Pair[];
  xRm: number;
  yRm: number;
  alpha?: number;
  logTransform?: boolean;
}): Result<ClsiEp14Result> {
  const pairs = input?.pairs;
  const alpha = input?.alpha ?? 0.05;
  const logTransform = input?.logTransform ?? false;
  if (!Array.isArray(pairs) || pairs.length < 10) {
    return { ok: false, error: "Provide at least 10 clinical patient sample pairs." };
  }
  if (!Number.isFinite(input?.xRm) || !Number.isFinite(input?.yRm)) {
    return { ok: false, error: "Reference material values (xRM, yRM) must be finite." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { ok: false, error: "Significance level α must lie in (0, 0.5)." };
  }
  const tx: number[] = [];
  const ty: number[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const p = pairs[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      return { ok: false, error: `Pair ${i + 1}: values must be finite.` };
    }
    if (logTransform && (p.x <= 0 || p.y <= 0)) {
      return { ok: false, error: `Pair ${i + 1}: log transform requires strictly positive values.` };
    }
    tx.push(logTransform ? Math.log(p.x) : p.x);
    ty.push(logTransform ? Math.log(p.y) : p.y);
  }
  if (logTransform && (input.xRm <= 0 || input.yRm <= 0)) {
    return { ok: false, error: "Log transform requires strictly positive xRM and yRM." };
  }
  const x0 = logTransform ? Math.log(input.xRm) : input.xRm;
  const y0 = logTransform ? Math.log(input.yRm) : input.yRm;

  const n = tx.length;
  // Fit in max-abs-scaled coordinates: unscaled sums of squares overflow
  // (NaN slope/verdict) at 1e200 scale and the old absolute sxx threshold
  // rejected valid small-scale (e.g. ng/L) data.
  const xScale = Math.max(...tx.map((v) => Math.abs(v)), Math.abs(x0)) || 1;
  const yScale = Math.max(...ty.map((v) => Math.abs(v)), Math.abs(y0)) || 1;
  const xs = tx.map((v) => v / xScale);
  const ys = ty.map((v) => v / yScale);
  const x0s = x0 / xScale;
  const y0s = y0 / yScale;
  const xBarS = xs.reduce((s, v) => s + v, 0) / n;
  const yBarS = ys.reduce((s, v) => s + v, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - xBarS;
    sxx += dx * dx;
    sxy += dx * (ys[i] - yBarS);
  }
  if (!(sxx > 0)) {
    return { ok: false, error: "Method X values have zero variance; cannot fit OLS." };
  }
  const slopeS = sxy / sxx;
  const slope = slopeS * (yScale / xScale);
  const xBar = xBarS * xScale;
  const yBar = yBarS * yScale;
  const intercept = yBar - slope * xBar;
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const err = ys[i] - (yBarS + slopeS * (xs[i] - xBarS));
    sse += err * err;
  }
  const syxS = Math.sqrt(sse / (n - 2));
  const syx = syxS * yScale;
  const tCrit = centralTQuantile(1 - alpha / 2, n - 2);
  const yHatS = yBarS + slopeS * (x0s - xBarS);
  const halfWidthS = tCrit * syxS * Math.sqrt(1 + 1 / n + ((x0s - xBarS) * (x0s - xBarS)) / sxx);
  const yHat = yHatS * yScale;
  const loT = (yHatS - halfWidthS) * yScale;
  const hiT = (yHatS + halfWidthS) * yScale;
  if (![slope, intercept, syx, yHat, loT, hiT].every(Number.isFinite)) {
    return { ok: false, error: "Values are too extreme to represent the OLS fit (overflow)." };
  }

  const yPredicted = logTransform ? Math.exp(yHat) : yHat;
  const piLow = logTransform ? Math.exp(loT) : loT;
  const piHigh = logTransform ? Math.exp(hiT) : hiT;
  const commutable = y0s >= yHatS - halfWidthS && y0s <= yHatS + halfWidthS;

  const tableData: TableData = {
    columns: ["CLSI EP14 Commutability", "Value", "Verdict"],
    rows: [
      ["Clinical Pairs (n)", String(n), logTransform ? "Log-OLS" : "Linear OLS"],
      ["Slope / Intercept", `${slope.toFixed(4)} / ${intercept.toFixed(4)}`, `Sy|x = ${syx.toFixed(4)}`],
      ["Predicted y at xRM", yPredicted.toFixed(4), `Observed yRM = ${input.yRm}`],
      [`${((1 - alpha) * 100).toFixed(1)}% Prediction Interval`, `[${piLow.toFixed(4)}, ${piHigh.toFixed(4)}]`, commutable ? "COMMUTABLE" : "NON-COMMUTABLE"],
    ],
  };

  return finiteOk({ ok: true, n, slope, intercept, syx, yPredicted, piLow, piHigh, commutable, logTransform, tableData });
}
