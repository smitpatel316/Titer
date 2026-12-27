// Exact Binomial & Poisson Confidence Intervals (Roadmap S2-66).
import {
  centralChiSquareQuantile,
  centralFQuantile,
  normalQuantile,
  regularizedIncompleteBeta,
} from "../distributions";
import type { TableData } from "../../store/types";

export function parseStrictFinite(raw: string): number | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export interface ExactCiError {
  ok: false;
  error: string;
}

export interface IntervalPair {
  low: number;
  high: number;
}

function betaQuantile(p: number, a: number, b: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 64; i++) {
    const mid = 0.5 * (lo + hi);
    const cdf = regularizedIncompleteBeta(mid, a, b);
    if (cdf < p) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return 0.5 * (lo + hi);
}

export interface ProportionCiInput {
  successes: number;
  trials: number;
  alpha?: number;
}

export interface ProportionCiSuccess {
  ok: true;
  successes: number;
  trials: number;
  alpha: number;
  pHat: number;
  clopperPearson: IntervalPair;
  wilson: IntervalPair;
  agrestiCoull: IntervalPair;
  jeffreys: IntervalPair;
  ruleOfThreeUpper: number | null;
  tableData: TableData;
}

export type ProportionCiResult = ProportionCiSuccess | ExactCiError;

export function computeProportionCis(input: ProportionCiInput): ProportionCiResult {
  const { successes: k, trials: n, alpha = 0.05 } = input;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Number.isInteger(n) || n < 1) {
    return { ok: false, error: "Trials (n) must be an integer >= 1." };
  }
  if (!Number.isInteger(k) || k < 0 || k > n) {
    return { ok: false, error: "Successes (k) must be an integer between 0 and n." };
  }

  const pHat = k / n;
  const z = normalQuantile(1 - alpha / 2);
  const z2 = z * z;

  // Clopper-Pearson exact interval via F distribution
  const cpLow =
    k === 0
      ? 0
      : 1 / (1 + ((n - k + 1) / k) * centralFQuantile(1 - alpha / 2, 2 * (n - k + 1), 2 * k));
  const cpHigh =
    k === n
      ? 1
      : 1 / (1 + ((n - k) / (k + 1)) / centralFQuantile(1 - alpha / 2, 2 * (k + 1), 2 * (n - k)));

  // Wilson score interval
  const wDenom = 1 + z2 / n;
  const wCenter = (pHat + z2 / (2 * n)) / wDenom;
  const wHalf = (z / wDenom) * Math.sqrt((pHat * (1 - pHat)) / n + z2 / (4 * n * n));
  const wilson: IntervalPair = {
    low: Math.max(0, wCenter - wHalf),
    high: Math.min(1, wCenter + wHalf),
  };

  // Agresti-Coull interval
  const nTilde = n + z2;
  const pTilde = (k + z2 / 2) / nTilde;
  const acHalf = z * Math.sqrt((pTilde * (1 - pTilde)) / nTilde);
  const agrestiCoull: IntervalPair = {
    low: Math.max(0, pTilde - acHalf),
    high: Math.min(1, pTilde + acHalf),
  };

  // Jeffreys Bayesian interval (Beta(k + 0.5, n - k + 0.5))
  const jeffreys: IntervalPair = {
    low: k === 0 ? 0 : betaQuantile(alpha / 2, k + 0.5, n - k + 0.5),
    high: k === n ? 1 : betaQuantile(1 - alpha / 2, k + 0.5, n - k + 0.5),
  };

  const ruleOfThreeUpper = k === 0 ? Math.min(1, -Math.log(alpha) / n) : null;

  const row = (label: string, iv: IntervalPair): (string | null)[] => [
    label,
    pHat.toFixed(4),
    iv.low.toFixed(4),
    iv.high.toFixed(4),
    (iv.high - iv.low).toFixed(4),
  ];

  const rows: (string | null)[][] = [
    row("Clopper-Pearson (Exact)", { low: cpLow, high: cpHigh }),
    row("Wilson Score", wilson),
    row("Agresti-Coull", agrestiCoull),
    row("Jeffreys Bayesian", jeffreys),
  ];
  if (ruleOfThreeUpper !== null) {
    rows.push([`Rule of Three (${Math.round((1 - alpha) * 100)}% bound)`, "0.0000", "0.0000", ruleOfThreeUpper.toFixed(4), ruleOfThreeUpper.toFixed(4)]);
  }

  return {
    ok: true,
    successes: k,
    trials: n,
    alpha,
    pHat,
    clopperPearson: { low: cpLow, high: cpHigh },
    wilson,
    agrestiCoull,
    jeffreys,
    ruleOfThreeUpper,
    tableData: {
      columns: ["Method", "Estimate", "CI Low", "CI High", "Width"],
      rows,
    },
  };
}

export interface PoissonCiInput {
  events: number;
  exposure: number;
  multiplier?: number;
  alpha?: number;
}

export interface PoissonCiSuccess {
  ok: true;
  events: number;
  exposure: number;
  multiplier: number;
  alpha: number;
  rate: number;
  garwoodCount: IntervalPair;
  garwoodRate: IntervalPair;
  byarRate: IntervalPair | null;
  tableData: TableData;
}

export type PoissonCiResult = PoissonCiSuccess | ExactCiError;

export function computePoissonExactCi(input: PoissonCiInput): PoissonCiResult {
  const { events: k, exposure, multiplier = 1, alpha = 0.05 } = input;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { ok: false, error: "Alpha must be strictly between 0 and 1." };
  }
  if (!Number.isInteger(k) || k < 0) {
    return { ok: false, error: "Events (k) must be a non-negative integer." };
  }
  if (!Number.isFinite(exposure) || exposure <= 0) {
    return { ok: false, error: "Exposure must be a finite number > 0." };
  }
  if (!Number.isFinite(multiplier) || multiplier <= 0) {
    return { ok: false, error: "Rate multiplier must be a finite number > 0." };
  }

  const lowCount = k === 0 ? 0 : 0.5 * centralChiSquareQuantile(alpha / 2, 2 * k);
  const highCount = 0.5 * centralChiSquareQuantile(1 - alpha / 2, 2 * (k + 1));

  const scale = multiplier / exposure;
  const rate = k * scale;
  const garwoodRate: IntervalPair = { low: lowCount * scale, high: highCount * scale };

  let byarRate: IntervalPair | null = null;
  if (k > 0) {
    const z = normalQuantile(1 - alpha / 2);
    const lowByar =
      k * Math.pow(1 - 1 / (9 * k) - z / (3 * Math.sqrt(k)), 3);
    const highByar =
      (k + 1) * Math.pow(1 - 1 / (9 * (k + 1)) + z / (3 * Math.sqrt(k + 1)), 3);
    byarRate = { low: Math.max(0, lowByar * scale), high: highByar * scale };
  }

  const rows: (string | null)[][] = [
    [
      "Garwood Exact (Rate)",
      rate.toFixed(2),
      garwoodRate.low.toFixed(2),
      garwoodRate.high.toFixed(2),
      `Per ${multiplier} exposure`,
    ],
    [
      "Garwood Exact (Count)",
      String(k),
      lowCount.toFixed(3),
      highCount.toFixed(3),
      "Exact χ² bounds",
    ],
  ];
  if (byarRate) {
    rows.push([
      "Byar Approximation (Rate)",
      rate.toFixed(2),
      byarRate.low.toFixed(2),
      byarRate.high.toFixed(2),
      "Wilson-Hilferty approx",
    ]);
  }

  return {
    ok: true,
    events: k,
    exposure,
    multiplier,
    alpha,
    rate,
    garwoodCount: { low: lowCount, high: highCount },
    garwoodRate,
    byarRate,
    tableData: {
      columns: ["Method", "Rate", "CI Low", "CI High", "Notes"],
      rows,
    },
  };
}
