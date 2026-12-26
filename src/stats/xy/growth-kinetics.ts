// Pure cell-proliferation doubling time & exponential growth/decay analyzer (Roadmap S2-15).
import { centralTQuantile } from "../distributions";

export interface GrowthPoint {
  time: number;
  value: number;
}

export interface GrowthKineticsResult {
  n: number;
  n0: number;
  rateK: number;
  rateKCiLow: number;
  rateKCiHigh: number;
  doublingTime: number | null;
  doublingTimeCiLow: number | null;
  doublingTimeCiHigh: number | null;
  halfLife: number | null;
  generations: number;
  rSquaredLog: number;
  direction: "growth" | "decay" | "flat";
}

export function analyzeExponentialGrowth(
  points: readonly GrowthPoint[],
  opts?: { alpha?: number },
): GrowthKineticsResult | { error: string } {
  if (points.length < 3) {
    return { error: "At least 3 (time, value) points are required." };
  }
  for (const p of points) {
    if (!Number.isFinite(p.time) || !Number.isFinite(p.value)) {
      return { error: "All time and value entries must be finite numbers." };
    }
    if (p.value <= 0) {
      return { error: "All count/OD values must be strictly positive (> 0) for log-exponential fitting." };
    }
  }

  const alpha = opts?.alpha ?? 0.05;
  const sorted = [...points].sort((a, b) => a.time - b.time);
  const n = sorted.length;
  const ts = sorted.map((p) => p.time);
  const ys = sorted.map((p) => Math.log(p.value));

  const mt = ts.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;

  let stt = 0;
  let syy = 0;
  let sty = 0;
  for (let i = 0; i < n; i++) {
    const dt = ts[i]! - mt;
    const dy = ys[i]! - my;
    stt += dt * dt;
    syy += dy * dy;
    sty += dt * dy;
  }
  if (stt === 0) {
    return { error: "Time points must contain at least 2 distinct time values." };
  }

  const rateK = sty / stt;
  const intercept = my - rateK * mt;
  const n0 = Math.exp(intercept);
  const sse = ts.reduce((acc, t, i) => acc + (ys[i]! - (intercept + rateK * t)) ** 2, 0);
  const rSquaredLog = syy > 0 ? Math.max(0, 1 - sse / syy) : 1;

  const mse = sse / (n - 2);
  const seK = Math.sqrt(Math.max(0, mse / stt));
  const tCrit = centralTQuantile(1 - alpha / 2, n - 2);
  const rateKCiLow = rateK - tCrit * seK;
  const rateKCiHigh = rateK + tCrit * seK;

  const LN2 = Math.LN2;
  let direction: "growth" | "decay" | "flat" = "flat";
  let doublingTime: number | null = null;
  let doublingTimeCiLow: number | null = null;
  let doublingTimeCiHigh: number | null = null;
  let halfLife: number | null = null;

  if (rateK > 1e-12) {
    direction = "growth";
    doublingTime = LN2 / rateK;
    if (rateKCiLow > 0) {
      doublingTimeCiLow = LN2 / rateKCiHigh;
      doublingTimeCiHigh = LN2 / rateKCiLow;
    }
  } else if (rateK < -1e-12) {
    direction = "decay";
    halfLife = LN2 / -rateK;
  }

  const generations = Math.log2(sorted[n - 1]!.value / sorted[0]!.value);

  return {
    n,
    n0,
    rateK,
    rateKCiLow,
    rateKCiHigh,
    doublingTime,
    doublingTimeCiLow,
    doublingTimeCiHigh,
    halfLife,
    generations,
    rSquaredLog,
    direction,
  };
}
