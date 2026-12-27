// Pure Poisson Incidence Rate, Exact Garwood CI & Two-Group IRR Suite (Roadmap S2-38).
import {
  binomialPmf,
  centralChiSquareQuantile,
  centralFQuantile,
  normalCdf,
  normalQuantile,
} from "../distributions";

export interface SinglePoissonRateResult {
  events: number;
  exposure: number;
  rate: number;
  ciLow: number;
  ciHigh: number;
  alpha: number;
}

export interface PoissonRateComparisonResult {
  eventsA: number;
  exposureA: number;
  rateA: number;
  eventsB: number;
  exposureB: number;
  rateB: number;
  rateDiff: number;
  rateDiffSe: number;
  /** Wald CI; null when both groups have zero events, where the Wald SE is
   *  0 and [0, 0] would be false precision (B13). */
  rateDiffCiLow: number | null;
  rateDiffCiHigh: number | null;
  irr: number | null;
  irrCiLow: number | null;
  irrCiHigh: number | null;
  pExact: number;
  /** True when total events exceeded the exact-sum cap and a normal
   *  approximation was used for pExact (B13). */
  pExactApprox: boolean;
  alpha: number;
  significant: boolean;
  summary: string;
}

function isNonNegInt(v: number): boolean {
  return Number.isFinite(v) && Number.isInteger(v) && v >= 0;
}

export function computeSinglePoissonRate(input: {
  events: number;
  exposure: number;
  alpha?: number;
}): SinglePoissonRateResult | { error: string } {
  const alpha = input.alpha ?? 0.05;
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  if (!isNonNegInt(input.events)) {
    return { error: "Event count must be a non-negative integer." };
  }
  if (!(input.exposure > 0) || !Number.isFinite(input.exposure)) {
    return { error: "Exposure time/area must be a positive finite number." };
  }
  const k = input.events;
  const T = input.exposure;
  const rate = k / T;
  const ciLow = k === 0 ? 0 : (0.5 * centralChiSquareQuantile(alpha / 2, 2 * k)) / T;
  const ciHigh = (0.5 * centralChiSquareQuantile(1 - alpha / 2, 2 * (k + 1))) / T;
  return { events: k, exposure: T, rate, ciLow, ciHigh, alpha };
}

export function comparePoissonRates(input: {
  eventsA: number;
  exposureA: number;
  eventsB: number;
  exposureB: number;
  alpha?: number;
}): PoissonRateComparisonResult | { error: string } {
  const alpha = input.alpha ?? 0.05;
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  const { eventsA: k1, exposureA: T1, eventsB: k2, exposureB: T2 } = input;
  if (!isNonNegInt(k1) || !isNonNegInt(k2)) {
    return { error: "Event counts must be non-negative integers." };
  }
  if (!(T1 > 0) || !Number.isFinite(T1) || !(T2 > 0) || !Number.isFinite(T2)) {
    return { error: "Exposures must be positive finite numbers." };
  }

  const rateA = k1 / T1;
  const rateB = k2 / T2;
  const rateDiff = rateA - rateB;
  const rateDiffSe = Math.sqrt(k1 / (T1 * T1) + k2 / (T2 * T2));
  const z = normalQuantile(1 - alpha / 2);
  const bothZero = k1 === 0 && k2 === 0;
  const rateDiffCiLow = bothZero ? null : rateDiff - z * rateDiffSe;
  const rateDiffCiHigh = bothZero ? null : rateDiff + z * rateDiffSe;

  const totalK = k1 + k2;
  let irr: number | null = null;
  let irrCiLow: number | null = null;
  let irrCiHigh: number | null = null;
  let pExact = 1;
  let pExactApprox = false;

  if (totalK > 0) {
    const p0 = T1 / (T1 + T2);
    if (totalK > 10_000) {
      // O(totalK) exact sum per keystroke froze the UI (B13); conditional
      // normal approximation with continuity correction above the cap.
      pExactApprox = true;
      const mean = totalK * p0;
      const sd = Math.sqrt(totalK * p0 * (1 - p0));
      const zz = sd > 0 ? Math.max(0, Math.abs(k1 - mean) - 0.5) / sd : 0;
      pExact = Math.max(0, Math.min(1, 2 * (1 - normalCdf(zz))));
    } else {
      const pObs = binomialPmf(k1, totalK, p0);
      let sum = 0;
      for (let i = 0; i <= totalK; i++) {
        const pi = binomialPmf(i, totalK, p0);
        if (pi <= pObs * (1 + 1e-9)) sum += pi;
      }
      pExact = Math.max(0, Math.min(1, sum));
    }

    const ratioExp = T2 / T1;
    irr = k2 > 0 ? rateA / rateB : null;

    const pLow =
      k1 === 0
        ? 0
        : k1 / (k1 + (k2 + 1) * centralFQuantile(1 - alpha / 2, 2 * (k2 + 1), 2 * k1));
    const pHigh =
      k2 === 0
        ? 1
        : ((k1 + 1) * centralFQuantile(1 - alpha / 2, 2 * (k1 + 1), 2 * k2)) /
          (k2 + (k1 + 1) * centralFQuantile(1 - alpha / 2, 2 * (k1 + 1), 2 * k2));
    irrCiLow = pLow > 0 ? (pLow / (1 - pLow)) * ratioExp : 0;
    irrCiHigh = pHigh < 1 ? (pHigh / (1 - pHigh)) * ratioExp : Number.POSITIVE_INFINITY;
  }

  const significant = pExact < alpha;
  const summary =
    totalK === 0
      ? "Zero events observed in both groups (exact p = 1.0000; Wald rate-difference CI undefined, not [0, 0])."
      : `${significant ? "Significant" : "No significant"} rate difference (IRR = ${irr !== null ? irr.toFixed(2) : "∞"}, exact p = ${pExact.toFixed(4)}).`;

  return {
    eventsA: k1,
    exposureA: T1,
    rateA,
    eventsB: k2,
    exposureB: T2,
    rateB,
    rateDiff,
    rateDiffSe,
    rateDiffCiLow,
    rateDiffCiHigh,
    irr,
    irrCiLow,
    irrCiHigh,
    pExact,
    pExactApprox,
    alpha,
    significant,
    summary,
  };
}
