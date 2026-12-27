// Exact Deming Method-Comparison Regression with Linnet (1990) Jackknife CIs (Roadmap S2-62).
import { centralTQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface DemingPair {
  x: number;
  y: number;
}

export interface DemingInput {
  pairs: DemingPair[];
  errorRatioLambda?: number;
  alpha?: number;
}

export interface DemingSuccess {
  ok: true;
  n: number;
  errorRatioLambda: number;
  alpha: number;
  slope: number;
  intercept: number;
  seSlope: number;
  seIntercept: number;
  slopeCi: [number, number];
  interceptCi: [number, number];
  orthogonalRmse: number;
  olsSlope: number;
  olsIntercept: number;
  pearsonR: number;
  proportionalBiasDetected: boolean;
  constantBiasDetected: boolean;
  tableData: TableData;
}

export interface DemingError {
  ok: false;
  error: string;
}

export type DemingResult = DemingSuccess | DemingError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseDemingPairs(
  text: string,
): { ok: true; pairs: DemingPair[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 4) {
    return { ok: false, error: "Enter at least 4 XY pairs (one x,y pair per line)." };
  }
  const pairs: DemingPair[] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i].split(/[,\t;\s]+/);
    if (tokens.length !== 2) {
      return { ok: false, error: `Row ${i + 1} must contain exactly 2 numbers (x, y).` };
    }
    const x = parseStrictFinite(tokens[0]);
    const y = parseStrictFinite(tokens[1]);
    if (x === null || y === null) {
      return { ok: false, error: `Row ${i + 1} contains an invalid numeric value.` };
    }
    pairs.push({ x, y });
  }
  return { ok: true, pairs };
}

interface CoreFit {
  slope: number;
  intercept: number;
  meanX: number;
  meanY: number;
  sxx: number;
  syy: number;
  sxy: number;
}

function solveDemingCore(pairs: DemingPair[], lambda: number): CoreFit | null {
  const n = pairs.length;
  if (n < 3) return null;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += pairs[i].x;
    sumY += pairs[i].y;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = pairs[i].x - meanX;
    const dy = pairs[i].y - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const denom = n - 1;
  sxx /= denom;
  syy /= denom;
  sxy /= denom;

  if (sxx <= 0 || syy <= 0 || sxy === 0) {
    return null;
  }

  // Exact Deming slope: always + sqrt so negative sxy yields exact negative slope.
  const diff = syy - lambda * sxx;
  const slope = (diff + Math.sqrt(diff * diff + 4 * lambda * sxy * sxy)) / (2 * sxy);
  const intercept = meanY - slope * meanX;
  return { slope, intercept, meanX, meanY, sxx, syy, sxy };
}

export function computeDemingRegression(input: DemingInput): DemingResult {
  const { pairs, errorRatioLambda = 1, alpha = 0.05 } = input;
  if (!Array.isArray(pairs) || pairs.length < 4) {
    return { ok: false, error: "Deming regression requires at least 4 XY pairs." };
  }
  if (!Number.isFinite(errorRatioLambda) || errorRatioLambda <= 0) {
    return { ok: false, error: "Error variance ratio λ must be a finite number > 0." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }
  for (let i = 0; i < pairs.length; i++) {
    if (!Number.isFinite(pairs[i].x) || !Number.isFinite(pairs[i].y)) {
      return { ok: false, error: `Pair ${i + 1} contains a non-finite coordinate.` };
    }
  }

  const full = solveDemingCore(pairs, errorRatioLambda);
  if (!full) {
    return {
      ok: false,
      error: "Degenerate dataset: X variance, Y variance, and covariance must be non-zero.",
    };
  }

  const n = pairs.length;
  const { slope, intercept, meanX, meanY, sxx, syy, sxy } = full;

  // Orthogonal residual sum of squares
  let qSum = 0;
  const scale = errorRatioLambda / (slope * slope + errorRatioLambda);
  for (let i = 0; i < n; i++) {
    const res = pairs[i].y - (intercept + slope * pairs[i].x);
    qSum += scale * res * res;
  }
  const orthogonalRmse = Math.sqrt(qSum / (n - 2));

  // Linnet (1990) leave-one-out jackknife pseudovalues
  const pseudoSlope: number[] = [];
  const pseudoIntercept: number[] = [];
  for (let i = 0; i < n; i++) {
    const sub = pairs.filter((_, idx) => idx !== i);
    const subFit = solveDemingCore(sub, errorRatioLambda);
    if (!subFit) {
      return {
        ok: false,
        error: "Jackknife subsample became degenerate (check for duplicate or constant values).",
      };
    }
    pseudoSlope.push(n * slope - (n - 1) * subFit.slope);
    pseudoIntercept.push(n * intercept - (n - 1) * subFit.intercept);
  }

  const jackSe = (vals: number[]): number => {
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const ss = vals.reduce((acc, v) => acc + (v - mean) * (v - mean), 0);
    return Math.sqrt(ss / (vals.length * (vals.length - 1)));
  };

  const seSlope = jackSe(pseudoSlope);
  const seIntercept = jackSe(pseudoIntercept);
  const tCrit = centralTQuantile(1 - alpha / 2, n - 1); // jackknife pseudovalues: t_{n-1}
  const slopeCi: [number, number] = [slope - tCrit * seSlope, slope + tCrit * seSlope];
  const interceptCi: [number, number] = [
    intercept - tCrit * seIntercept,
    intercept + tCrit * seIntercept,
  ];

  const proportionalBiasDetected = slopeCi[0] > 1 || slopeCi[1] < 1;
  const constantBiasDetected = interceptCi[0] > 0 || interceptCi[1] < 0;

  const olsSlope = sxy / sxx;
  const olsIntercept = meanY - olsSlope * meanX;
  const pearsonR = sxy / Math.sqrt(sxx * syy);

  const tableData: TableData = {
    columns: ["Parameter", "Estimate", "Jackknife SE", "CI Low", "CI High", "Verdict"],
    rows: [
      [
        "Deming Slope",
        slope.toFixed(4),
        seSlope.toFixed(4),
        slopeCi[0].toFixed(4),
        slopeCi[1].toFixed(4),
        proportionalBiasDetected ? "Proportional bias" : "No proportional bias",
      ],
      [
        "Deming Intercept",
        intercept.toFixed(4),
        seIntercept.toFixed(4),
        interceptCi[0].toFixed(4),
        interceptCi[1].toFixed(4),
        constantBiasDetected ? "Constant bias" : "No constant bias",
      ],
      ["Orthogonal RMSE", orthogonalRmse.toFixed(4), "—", "—", "—", `λ = ${errorRatioLambda}`],
      ["OLS Slope (ref)", olsSlope.toFixed(4), "—", "—", "—", `r = ${pearsonR.toFixed(4)}`],
      ["OLS Intercept (ref)", olsIntercept.toFixed(4), "—", "—", "—", `n = ${n}`],
    ],
  };

  return {
    ok: true,
    n,
    errorRatioLambda,
    alpha,
    slope,
    intercept,
    seSlope,
    seIntercept,
    slopeCi,
    interceptCi,
    orthogonalRmse,
    olsSlope,
    olsIntercept,
    pearsonR,
    proportionalBiasDetected,
    constantBiasDetected,
    tableData,
  };
}
