// Pure Proportion Exact/Score CIs & Cochran-Armitage Trend Test (Roadmap S2-35).
import { binomialPmf, centralFQuantile, normalCdf, normalQuantile } from "../distributions";

export interface ProportionCiResult {
  successes: number;
  trials: number;
  pHat: number;
  alpha: number;
  wilsonLow: number;
  wilsonHigh: number;
  agrestiCoullLow: number;
  agrestiCoullHigh: number;
  clopperPearsonLow: number;
  clopperPearsonHigh: number;
  nullP: number | null;
  exactBinomialP: number | null;
  /** True when n was too large for the exact sum and a continuity-corrected
   *  normal approximation was used instead (B13). */
  exactBinomialApprox: boolean;
}

export interface TrendGroupInput {
  label: string;
  score: number;
  events: number;
  total: number;
}

export interface CochranArmitageResult {
  groups: (TrendGroupInput & { proportion: number })[];
  totalEvents: number;
  totalN: number;
  pooledProp: number;
  zStat: number;
  chi2: number;
  pValue: number;
  direction: "increasing" | "decreasing" | "none";
  significant: boolean;
  alpha: number;
  summary: string;
}

export function computeProportionCis(input: {
  successes: number;
  trials: number;
  nullP?: number;
  alpha?: number;
}): ProportionCiResult | { error: string } {
  const { successes: k, trials: n } = input;
  const alpha = input.alpha ?? 0.05;
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  if (!Number.isInteger(n) || n < 1) {
    return { error: "Trials (n) must be a positive integer." };
  }
  if (!Number.isInteger(k) || k < 0 || k > n) {
    return { error: `Successes (k) must be an integer between 0 and ${n}.` };
  }
  if (input.nullP !== undefined && (!(input.nullP > 0 && input.nullP < 1) || !Number.isFinite(input.nullP))) {
    return { error: "Null proportion (p0) must be strictly between 0 and 1." };
  }

  const pHat = k / n;
  const z = normalQuantile(1 - alpha / 2);
  const z2 = z * z;

  // Wilson score CI
  const wDenom = 1 + z2 / n;
  const wCenter = (pHat + z2 / (2 * n)) / wDenom;
  const wHalf = (z * Math.sqrt((pHat * (1 - pHat)) / n + z2 / (4 * n * n))) / wDenom;
  const wilsonLow = Math.max(0, wCenter - wHalf);
  const wilsonHigh = Math.min(1, wCenter + wHalf);

  // Agresti-Coull CI
  const nTilde = n + z2;
  const pTilde = (k + z2 / 2) / nTilde;
  const acHalf = z * Math.sqrt((pTilde * (1 - pTilde)) / nTilde);
  const agrestiCoullLow = Math.max(0, pTilde - acHalf);
  const agrestiCoullHigh = Math.min(1, pTilde + acHalf);

  // Exact Clopper-Pearson CI via F-distribution identity
  const clopperPearsonLow =
    k === 0
      ? 0
      : k / (k + (n - k + 1) * centralFQuantile(1 - alpha / 2, 2 * (n - k + 1), 2 * k));
  const clopperPearsonHigh =
    k === n
      ? 1
      : ((k + 1) * centralFQuantile(1 - alpha / 2, 2 * (k + 1), 2 * (n - k))) /
        (n - k + (k + 1) * centralFQuantile(1 - alpha / 2, 2 * (k + 1), 2 * (n - k)));

  let exactBinomialP: number | null = null;
  let exactBinomialApprox = false;
  if (input.nullP !== undefined) {
    const p0 = input.nullP;
    if (n > 10_000) {
      // Exact probability-ordering sum is O(n) per keystroke (B13); above
      // this threshold the continuity-corrected normal approximation is
      // indistinguishable and O(1).
      exactBinomialApprox = true;
      const mean = n * p0;
      const sd = Math.sqrt(n * p0 * (1 - p0));
      const z = sd > 0 ? Math.max(0, Math.abs(k - mean) - 0.5) / sd : 0;
      exactBinomialP = Math.max(0, Math.min(1, 2 * (1 - normalCdf(z))));
    } else {
      const pObs = binomialPmf(k, n, p0);
      let sum = 0;
      for (let i = 0; i <= n; i++) {
        const pi = binomialPmf(i, n, p0);
        if (pi <= pObs * (1 + 1e-9)) sum += pi;
      }
      exactBinomialP = Math.max(0, Math.min(1, sum));
    }
  }

  return {
    successes: k,
    trials: n,
    pHat,
    alpha,
    wilsonLow,
    wilsonHigh,
    agrestiCoullLow,
    agrestiCoullHigh,
    clopperPearsonLow,
    clopperPearsonHigh,
    nullP: input.nullP ?? null,
    exactBinomialP,
    exactBinomialApprox,
  };
}

export function runCochranArmitageTrend(
  groups: readonly TrendGroupInput[],
  alpha = 0.05,
): CochranArmitageResult | { error: string } {
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  if (groups.length < 2) {
    // Valid for 2 ordered groups too (B17); 3+ is the usual trend design.
    return { error: "Cochran-Armitage trend test requires at least 2 ordered groups." };
  }
  const scores = new Set<number>();
  let totalEvents = 0;
  let totalN = 0;
  for (const g of groups) {
    if (!Number.isFinite(g.score)) {
      return { error: `Group "${g.label}" score must be finite.` };
    }
    scores.add(g.score);
    if (!Number.isInteger(g.total) || g.total < 1) {
      return { error: `Group "${g.label}" total must be a positive integer.` };
    }
    if (!Number.isInteger(g.events) || g.events < 0 || g.events > g.total) {
      return { error: `Group "${g.label}" events must be an integer between 0 and ${g.total}.` };
    }
    totalEvents += g.events;
    totalN += g.total;
  }
  if (scores.size < 2) {
    return { error: "Group scores must include at least 2 distinct values." };
  }

  if (!Number.isFinite(totalN) || !Number.isFinite(totalEvents)) {
    return { error: "Group totals are too large in magnitude (overflow)." };
  }
  const pooledProp = totalEvents / totalN;
  // Shift/scale scores to [0,1] (z is affine-invariant) so huge scores do
  // not overflow the squared terms (B17).
  const scoreMin = Math.min(...groups.map((g) => g.score));
  const scoreRange = Math.max(...groups.map((g) => g.score)) - scoreMin;
  const scaled = groups.map((g) => ({ ...g, score: (g.score - scoreMin) / scoreRange }));
  const xBar = scaled.reduce((acc, g) => acc + g.total * g.score, 0) / totalN;
  const num = scaled.reduce((acc, g) => acc + g.events * (g.score - xBar), 0);
  const sumNdx2 = scaled.reduce((acc, g) => acc + g.total * (g.score - xBar) ** 2, 0);
  const variance = pooledProp * (1 - pooledProp) * sumNdx2;

  const zStat = variance > 0 ? num / Math.sqrt(variance) : 0;
  const chi2 = zStat * zStat;
  const pValue = variance > 0 ? Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(zStat))))) : 1;
  const significant = pValue < alpha;
  const direction: CochranArmitageResult["direction"] =
    Math.abs(zStat) < 1e-12 ? "none" : zStat > 0 ? "increasing" : "decreasing";

  const summary =
    variance === 0
      ? "No event variation across groups (z = 0, p = 1.0000)."
      : `${significant ? "Significant" : "No significant"} ${direction} trend (z = ${zStat.toFixed(3)}, p = ${pValue.toFixed(4)}).`;

  return {
    groups: groups.map((g) => ({ ...g, proportion: g.events / g.total })),
    totalEvents,
    totalN,
    pooledProp,
    zStat,
    chi2,
    pValue,
    direction,
    significant,
    alpha,
    summary,
  };
}
