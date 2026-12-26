// Pure receptor-binding pharmacology engine: Cheng-Prusoff Ki/pKi & Schild pA2 regression (Roadmap S2-14).
import { centralTQuantile } from "../distributions";

export interface ChengPrusoffInput {
  ic50M: number;
  ligandConcM: number;
  kdM: number;
}

export interface ChengPrusoffResult {
  kiM: number;
  pKi: number;
  shiftFactor: number;
}

export function computeChengPrusoff(
  input: ChengPrusoffInput,
): ChengPrusoffResult | { error: string } {
  const { ic50M, ligandConcM, kdM } = input;
  if (!Number.isFinite(ic50M) || ic50M <= 0) {
    return { error: "IC50 must be strictly positive." };
  }
  if (!Number.isFinite(ligandConcM) || ligandConcM < 0) {
    return { error: "Radioligand concentration [L] must be >= 0." };
  }
  if (!Number.isFinite(kdM) || kdM <= 0) {
    return { error: "Equilibrium dissociation constant Kd must be strictly positive." };
  }
  const shiftFactor = 1 + ligandConcM / kdM;
  const kiM = ic50M / shiftFactor;
  const pKi = -Math.log10(kiM);
  return { kiM, pKi, shiftFactor };
}

export interface SchildPoint {
  antagonistConcM: number;
  doseRatio: number;
}

export interface SchildRegressionResult {
  n: number;
  slope: number;
  slopeCiLow: number;
  slopeCiHigh: number;
  yIntercept: number;
  pA2: number;
  kbM: number;
  rSquared: number;
  competitiveConsistent: boolean;
}

export function computeSchildRegression(
  points: readonly SchildPoint[],
  opts?: { alpha?: number },
): SchildRegressionResult | { error: string } {
  if (points.length < 3) {
    return { error: "At least 3 antagonist concentration / dose-ratio pairs are required." };
  }
  for (const p of points) {
    if (!Number.isFinite(p.antagonistConcM) || p.antagonistConcM <= 0) {
      return { error: "All antagonist concentrations [B] must be strictly positive." };
    }
    if (!Number.isFinite(p.doseRatio) || p.doseRatio <= 1) {
      return { error: "All dose ratios (DR) must be strictly greater than 1." };
    }
  }

  const alpha = opts?.alpha ?? 0.05;
  const xs = points.map((p) => Math.log10(p.antagonistConcM));
  const ys = points.map((p) => Math.log10(p.doseRatio - 1));
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i]! - mx;
    const dy = ys[i]! - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  if (sxx === 0) {
    return { error: "Antagonist concentrations must span at least 2 distinct values." };
  }

  const slope = sxy / sxx;
  if (slope === 0) {
    return { error: "Schild slope is zero; pA2 is undefined." };
  }
  const yIntercept = my - slope * mx;
  // At DR = 2, log10(DR-1) = 0 => x = -yIntercept / slope => pA2 = -x = yIntercept / slope
  const pA2 = yIntercept / slope;
  const kbM = Math.pow(10, -pA2);

  const sse = xs.reduce((acc, x, i) => acc + (ys[i]! - (yIntercept + slope * x)) ** 2, 0);
  const rSquared = syy > 0 ? Math.max(0, 1 - sse / syy) : 1;
  const mse = sse / (n - 2);
  const seSlope = Math.sqrt(Math.max(0, mse / sxx));
  const tCrit = centralTQuantile(1 - alpha / 2, n - 2);
  const slopeCiLow = slope - tCrit * seSlope;
  const slopeCiHigh = slope + tCrit * seSlope;
  const competitiveConsistent = slopeCiLow <= 1 && slopeCiHigh >= 1;

  return {
    n,
    slope,
    slopeCiLow,
    slopeCiHigh,
    yIntercept,
    pA2,
    kbM,
    rSquared,
    competitiveConsistent,
  };
}
