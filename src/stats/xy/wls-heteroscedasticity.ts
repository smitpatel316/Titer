// Weighted Least Squares (1/X, 1/X², 1/Y²), Breusch-Pagan & HC3 Robust SEs (Roadmap S2-68).
import { centralChiSquareCdf, centralTQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export type WlsWeighting = "ols" | "inv_x" | "inv_x2" | "inv_y2";

export interface WlsPair {
  x: number;
  y: number;
}

export interface WlsInput {
  pairs: WlsPair[];
  weighting?: WlsWeighting;
  alpha?: number;
}

export interface WlsSuccess {
  ok: true;
  n: number;
  weighting: WlsWeighting;
  alpha: number;
  slope: number;
  intercept: number;
  seSlope: number;
  seIntercept: number;
  slopeCi: [number, number];
  interceptCi: [number, number];
  r2Weighted: number;
  meanAbsPctError: number | null;
  maxAbsPctError: number | null;
  olsSlope: number;
  olsIntercept: number;
  seSlopeHc3: number;
  seInterceptHc3: number;
  bpStat: number;
  bpPValue: number;
  heteroscedastic: boolean;
  tableData: TableData;
}

export interface WlsError {
  ok: false;
  error: string;
}

export type WlsResult = WlsSuccess | WlsError;

function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function parseWlsPairs(
  text: string,
): { ok: true; pairs: WlsPair[] } | { ok: false; error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 4) {
    return { ok: false, error: "Enter at least 4 XY calibration pairs (x, y per line)." };
  }
  const pairs: WlsPair[] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i].split(/[,\t;\s]+/);
    if (tokens.length !== 2) {
      return { ok: false, error: `Row ${i + 1} must have exactly 2 numbers (x, y).` };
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

export function computeWlsRegression(input: WlsInput): WlsResult {
  const { pairs, weighting = "inv_x2", alpha = 0.05 } = input;
  if (!Array.isArray(pairs) || pairs.length < 4) {
    return { ok: false, error: "Provide at least 4 XY pairs for WLS regression." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }
  for (let i = 0; i < pairs.length; i++) {
    if (!Number.isFinite(pairs[i].x) || !Number.isFinite(pairs[i].y)) {
      return { ok: false, error: `Row ${i + 1} contains a non-finite value.` };
    }
  }

  const weights: number[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const { x, y } = pairs[i];
    if (weighting === "ols") {
      weights.push(1);
    } else if (weighting === "inv_x") {
      if (x <= 0) {
        return { ok: false, error: "1/X weighting requires all X values > 0." };
      }
      weights.push(1 / x);
    } else if (weighting === "inv_x2") {
      if (x === 0) {
        return { ok: false, error: "1/X² weighting requires all X values ≠ 0." };
      }
      weights.push(1 / (x * x));
    } else {
      if (y === 0) {
        return { ok: false, error: "1/Y² weighting requires all Y values ≠ 0." };
      }
      weights.push(1 / (y * y));
    }
  }

  const n = pairs.length;
  let sumW = 0;
  let sumWx = 0;
  let sumWy = 0;
  for (let i = 0; i < n; i++) {
    const w = weights[i];
    sumW += w;
    sumWx += w * pairs[i].x;
    sumWy += w * pairs[i].y;
  }
  const xBarW = sumWx / sumW;
  const yBarW = sumWy / sumW;

  let sxxW = 0;
  let sxyW = 0;
  let sstW = 0;
  for (let i = 0; i < n; i++) {
    const w = weights[i];
    const dx = pairs[i].x - xBarW;
    const dy = pairs[i].y - yBarW;
    sxxW += w * dx * dx;
    sxyW += w * dx * dy;
    sstW += w * dy * dy;
  }
  if (sxxW <= 0) {
    return { ok: false, error: "X values have zero variance; regression slope is undefined." };
  }

  const slope = sxyW / sxxW;
  const intercept = yBarW - slope * xBarW;

  let sseW = 0;
  let apeSum = 0;
  let apeCount = 0;
  let maxApe = 0;
  for (let i = 0; i < n; i++) {
    const yHat = intercept + slope * pairs[i].x;
    const res = pairs[i].y - yHat;
    sseW += weights[i] * res * res;
    if (pairs[i].y !== 0) {
      const ape = (Math.abs(res) / Math.abs(pairs[i].y)) * 100;
      apeSum += ape;
      apeCount++;
      if (ape > maxApe) maxApe = ape;
    }
  }

  const df = n - 2;
  const s2W = sseW / df;
  const seSlope = Math.sqrt(Math.max(0, s2W / sxxW));
  const seIntercept = Math.sqrt(Math.max(0, s2W * (1 / sumW + (xBarW * xBarW) / sxxW)));
  const tCrit = centralTQuantile(1 - alpha / 2, df);
  const slopeCi: [number, number] = [slope - tCrit * seSlope, slope + tCrit * seSlope];
  const interceptCi: [number, number] = [
    intercept - tCrit * seIntercept,
    intercept + tCrit * seIntercept,
  ];
  const r2Weighted = sstW > 0 ? Math.max(0, Math.min(1, 1 - sseW / sstW)) : 0; // undefined for constant Y; do not fabricate 1
  const meanAbsPctError = apeCount > 0 ? apeSum / apeCount : null;
  const maxAbsPctError = apeCount > 0 ? maxApe : null;

  // OLS fit for Breusch-Pagan (Koenker studentized) & HC3 robust SEs
  const meanX = pairs.reduce((a, p) => a + p.x, 0) / n;
  const meanY = pairs.reduce((a, p) => a + p.y, 0) / n;
  let sxxOls = 0;
  let sxyOls = 0;
  for (let i = 0; i < n; i++) {
    const dx = pairs[i].x - meanX;
    sxxOls += dx * dx;
    sxyOls += dx * (pairs[i].y - meanY);
  }
  const olsSlope = sxyOls / sxxOls;
  const olsIntercept = meanY - olsSlope * meanX;

  const residOls: number[] = [];
  const residSq: number[] = [];
  for (let i = 0; i < n; i++) {
    const e = pairs[i].y - (olsIntercept + olsSlope * pairs[i].x);
    residOls.push(e);
    residSq.push(e * e);
  }

  // Koenker BP: n * R^2 from regressing e^2 on x
  const meanE2 = residSq.reduce((a, b) => a + b, 0) / n;
  let ssE2 = 0;
  let spXE2 = 0;
  for (let i = 0; i < n; i++) {
    const dE = residSq[i] - meanE2;
    ssE2 += dE * dE;
    spXE2 += (pairs[i].x - meanX) * dE;
  }
  const r2Aux = ssE2 > 0 && sxxOls > 0 ? Math.min(1, Math.max(0, (spXE2 * spXE2) / (sxxOls * ssE2))) : 0;
  const bpStat = n * r2Aux;
  const bpPValue = Math.min(1, Math.max(0, 1 - centralChiSquareCdf(bpStat, 1)));
  const heteroscedastic = bpPValue < alpha;

  // MacKinnon-White HC3 sandwich covariance for simple OLS (intercept, slope)
  // (X'X)^-1 = [sumX2/(n*sxx), -meanX/sxx; -meanX/sxx, 1/sxx]
  const sumX2 = pairs.reduce((a, p) => a + p.x * p.x, 0);
  const inv00 = sumX2 / (n * sxxOls);
  const inv01 = -meanX / sxxOls;
  const inv11 = 1 / sxxOls;

  let m00 = 0;
  let m01 = 0;
  let m11 = 0;
  for (let i = 0; i < n; i++) {
    const dx = pairs[i].x - meanX;
    const h = 1 / n + (dx * dx) / sxxOls;
    const denomH = Math.max(1e-6, 1 - h);
    const omega = (residOls[i] / denomH) ** 2;
    m00 += omega;
    m01 += omega * pairs[i].x;
    m11 += omega * pairs[i].x * pairs[i].x;
  }
  // V = inv * M * inv
  const t00 = inv00 * m00 + inv01 * m01;
  const t01 = inv00 * m01 + inv01 * m11;
  const t10 = inv01 * m00 + inv11 * m01;
  const t11 = inv01 * m01 + inv11 * m11;
  const v00 = t00 * inv00 + t01 * inv01;
  const v11 = t10 * inv01 + t11 * inv11;
  const seInterceptHc3 = Math.sqrt(Math.max(0, v00));
  const seSlopeHc3 = Math.sqrt(Math.max(0, v11));

  const fmtP = bpPValue < 1e-4 && bpPValue > 0 ? bpPValue.toExponential(2) : bpPValue.toFixed(4);
  const tableData: TableData = {
    columns: ["Parameter", "Estimate", "SE", "CI Low", "CI High", "Notes"],
    rows: [
      [
        `WLS Slope (${weighting})`,
        slope.toFixed(4),
        seSlope.toFixed(4),
        slopeCi[0].toFixed(4),
        slopeCi[1].toFixed(4),
        `Weighted R² = ${r2Weighted.toFixed(5)}`,
      ],
      [
        `WLS Intercept (${weighting})`,
        intercept.toFixed(4),
        seIntercept.toFixed(4),
        interceptCi[0].toFixed(4),
        interceptCi[1].toFixed(4),
        meanAbsPctError !== null ? `MARE = ${meanAbsPctError.toFixed(2)}%` : "—",
      ],
      [
        "OLS Slope (HC3 SE)",
        olsSlope.toFixed(4),
        seSlopeHc3.toFixed(4),
        "—",
        "—",
        `HC3 Intercept SE = ${seInterceptHc3.toFixed(4)}`,
      ],
      [
        "Breusch-Pagan (Koenker)",
        bpStat.toFixed(3),
        "—",
        "—",
        "—",
        `p = ${fmtP} (${heteroscedastic ? "Heteroscedastic" : "No evidence of heteroscedasticity"})`,
      ],
    ],
  };

  return {
    ok: true,
    n,
    weighting,
    alpha,
    slope,
    intercept,
    seSlope,
    seIntercept,
    slopeCi,
    interceptCi,
    r2Weighted,
    meanAbsPctError,
    maxAbsPctError,
    olsSlope,
    olsIntercept,
    seSlopeHc3,
    seInterceptHc3,
    bpStat,
    bpPValue,
    heteroscedastic,
    tableData,
  };
}
