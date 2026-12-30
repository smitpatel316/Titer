// CLSI EP25 reagent shelf-life stability OLS drift & CI (Roadmap S2-283).
import type { TableData } from "../../store/types";
import { centralTQuantile } from "../distributions";
import { finiteOk } from "../../lib/finite-result";

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface StabilityPoint {
  time: number;
  response: number;
}

export interface ClsiEp25Result {
  n: number;
  intercept: number;
  slope: number;
  seSlope: number;
  ciLowSlope: number;
  ciHighSlope: number;
  tTarget: number;
  predictedDrift: number;
  driftLimit: number;
  estimatedShelfLife: number | null;
  withinLimit: boolean;
  tableData: TableData;
}

export function parseStabilityPairsText(raw: string): Result<{ points: StabilityPoint[] }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 4) {
    return { ok: false, error: "Enter at least 4 rows: time, response." };
  }
  const points: StabilityPoint[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i].split(/[\t,;]+|\s+/).filter(Boolean);
    if (parts.length !== 2) {
      return { ok: false, error: `Row ${i + 1}: expected exactly 2 finite numbers (time response).` };
    }
    const time = Number(parts[0]);
    const response = Number(parts[1]);
    if (!Number.isFinite(time) || !Number.isFinite(response)) {
      return { ok: false, error: `Row ${i + 1}: time and response must be finite numbers.` };
    }
    points.push({ time, response });
  }
  return finiteOk({ ok: true, points });
}

export function computeClsiEp25ReagentStability(input: {
  points: StabilityPoint[];
  driftLimit: number;
  tTarget: number;
  alpha?: number;
}): Result<ClsiEp25Result> {
  const points = input?.points;
  const driftLimit = input?.driftLimit;
  const tTarget = input?.tTarget;
  const alpha = input?.alpha ?? 0.05;
  if (!Array.isArray(points) || points.length < 4) {
    return { ok: false, error: "Provide at least 4 (time, response) observations." };
  }
  if (!Number.isFinite(driftLimit) || driftLimit <= 0 || !Number.isFinite(tTarget) || tTarget <= 0) {
    return { ok: false, error: "Drift limit and target time must be finite and > 0." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Significance level α must lie strictly in (0, 1)." };
  }
  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    if (!pt || !Number.isFinite(pt.time) || !Number.isFinite(pt.response)) {
      return { ok: false, error: `Row ${i + 1}: time and response must be finite numbers.` };
    }
  }
  const n = points.length;
  const meanT = points.reduce((s, p) => s + p.time, 0) / n;
  const meanY = points.reduce((s, p) => s + p.response, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (const p of points) {
    const dt = p.time - meanT;
    sxx += dt * dt;
    sxy += dt * (p.response - meanY);
  }
  if (sxx <= 1e-15) {
    return { ok: false, error: "Time points must not be constant (Sxx = 0)." };
  }
  const slope = sxy / sxx;
  const intercept = meanY - slope * meanT;
  let sse = 0;
  for (const p of points) {
    const resid = p.response - (intercept + slope * p.time);
    sse += resid * resid;
  }
  const df = n - 2;
  const seSlope = Math.sqrt(sse / (df * sxx));
  const tCrit = centralTQuantile(1 - alpha / 2, df);
  const ciLowSlope = slope - tCrit * seSlope;
  const ciHighSlope = slope + tCrit * seSlope;
  const predictedDrift = Math.abs(slope * tTarget);
  const withinLimit = predictedDrift <= driftLimit;
  // Only an exactly-zero slope has no finite shelf-life; an absolute
  // 1e-12 slope cutoff fabricated "no drift" at small response scales
  // (e.g. slope 5e-13 vs drift limit 1e-15 => shelf-life 0.002).
  const estimatedShelfLife = slope === 0 ? null : driftLimit / Math.abs(slope);
  if (![intercept, slope, seSlope, tCrit, ciLowSlope, ciHighSlope, predictedDrift].every(Number.isFinite) ||
      (estimatedShelfLife !== null && !Number.isFinite(estimatedShelfLife))) {
    return { ok: false, error: "Stability fit overflowed or alpha is too extreme to represent." };
  }
  const ciPctLabel = parseFloat(((1 - alpha) * 100).toPrecision(6)).toString();

  const tableData: TableData = {
    columns: ["CLSI EP25 Stability Metric", "Value", "Verdict / Note"],
    rows: [
      ["Slope (unit / time)", slope.toFixed(5), `SE = ${seSlope.toFixed(5)}`],
      [`${ciPctLabel}% CI for Slope`, `[${ciLowSlope.toFixed(5)}, ${ciHighSlope.toFixed(5)}]`, `df = ${df}`],
      [`Predicted |Drift| at t=${tTarget}`, predictedDrift.toFixed(4), withinLimit ? `PASS (≤ ${driftLimit})` : `FAIL (> ${driftLimit})`],
      ["Estimated Shelf-Life", estimatedShelfLife === null ? "Zero slope (no drift)" : `${estimatedShelfLife.toFixed(2)} time units`, "Drift limit / |slope|"],
    ],
  };

  return finiteOk({
    ok: true,
    n,
    intercept,
    slope,
    seSlope,
    ciLowSlope,
    ciHighSlope,
    tTarget,
    predictedDrift,
    driftLimit,
    estimatedShelfLife,
    withinLimit,
    tableData,
  });
}
