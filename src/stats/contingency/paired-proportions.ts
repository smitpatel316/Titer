// Pure Paired Proportions & Repeated Categorical Tests (Roadmap S2-27).
// Includes McNemar (asymptotic, Edwards continuity-corrected, exact binomial, mid-p) and Cochran's Q.
import { binomialPmf, centralChiSquareCdf, normalQuantile } from "../distributions";

export interface McNemarCounts {
  bothPos: number; // a
  posToNeg: number; // b
  negToPos: number; // c
  bothNeg: number; // d
}

export interface McNemarResult {
  counts: McNemarCounts;
  total: number;
  discordant: number;
  chi2Uncorrected: number;
  pUncorrected: number;
  chi2Edwards: number;
  pEdwards: number;
  pExact: number;
  pMid: number;
  pairedOddsRatio: number | null;
  riskDiff: number;
  riskDiffSe: number;
  riskDiffCiLow: number;
  riskDiffCiHigh: number;
  alpha: number;
  significantExact: boolean;
  significantMidP: boolean;
  summary: string;
}

export interface CochransQConditionSummary {
  name: string;
  positives: number;
  total: number;
  proportion: number;
}

export interface CochransQResult {
  nSubjects: number;
  nConditions: number;
  qStatistic: number;
  df: number;
  pValue: number;
  alpha: number;
  significant: boolean;
  conditions: CochransQConditionSummary[];
  summary: string;
}

function isNonNegInt(v: number): boolean {
  return Number.isFinite(v) && Number.isInteger(v) && v >= 0;
}

export function runMcNemarTest(
  counts: McNemarCounts,
  alpha = 0.05,
): McNemarResult | { error: string } {
  const { bothPos: a, posToNeg: b, negToPos: c, bothNeg: d } = counts;
  if (!isNonNegInt(a) || !isNonNegInt(b) || !isNonNegInt(c) || !isNonNegInt(d)) {
    return { error: "All 2×2 counts must be non-negative integers." };
  }
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  const total = a + b + c + d;
  if (total < 1) {
    return { error: "Total paired count must be at least 1." };
  }

  const discordant = b + c;
  let chi2Uncorrected = 0;
  let pUncorrected = 1;
  let chi2Edwards = 0;
  let pEdwards = 1;
  let pExact = 1;
  let pMid = 1;

  if (discordant > 0) {
    const diff = b - c;
    chi2Uncorrected = (diff * diff) / discordant;
    pUncorrected = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(chi2Uncorrected, 1)));

    const absDiff = Math.abs(diff);
    chi2Edwards = absDiff > 1 ? ((absDiff - 1) ** 2) / discordant : 0;
    pEdwards =
      chi2Edwards > 0
        ? Math.max(0, Math.min(1, 1 - centralChiSquareCdf(chi2Edwards, 1)))
        : 1;

    const m = Math.min(b, c);
    let tail = 0;
    for (let k = 0; k <= m; k++) {
      tail += binomialPmf(k, discordant, 0.5);
    }
    const pm = binomialPmf(m, discordant, 0.5);
    if (b === c) {
      pExact = 1;
      pMid = 1;
    } else {
      pExact = Math.max(0, Math.min(1, 2 * tail));
      pMid = Math.max(0, Math.min(1, 2 * (tail - 0.5 * pm)));
    }
  }

  const pairedOddsRatio = b > 0 && c > 0 ? b / c : null;
  const riskDiff = (b - c) / total;
  const varTerm = Math.max(0, discordant - ((b - c) ** 2) / total);
  const riskDiffSe = Math.sqrt(varTerm) / total;
  const z = normalQuantile(1 - alpha / 2);
  const riskDiffCiLow = Math.max(-1, riskDiff - z * riskDiffSe);
  const riskDiffCiHigh = Math.min(1, riskDiff + z * riskDiffSe);

  const significantExact = pExact < alpha;
  const significantMidP = pMid < alpha;
  const summary =
    discordant === 0
      ? "No discordant pairs (b + c = 0); paired proportions are identical (exact p = 1.0000)."
      : significantExact
        ? `Significant paired shift (exact p = ${pExact.toFixed(4)}, mid-p = ${pMid.toFixed(4)}, Δ = ${(riskDiff * 100).toFixed(1)} pp).`
        : `No significant paired shift (exact p = ${pExact.toFixed(4)}, mid-p = ${pMid.toFixed(4)}, Δ = ${(riskDiff * 100).toFixed(1)} pp).`;

  return {
    counts,
    total,
    discordant,
    chi2Uncorrected,
    pUncorrected,
    chi2Edwards,
    pEdwards,
    pExact,
    pMid,
    pairedOddsRatio,
    riskDiff,
    riskDiffSe,
    riskDiffCiLow,
    riskDiffCiHigh,
    alpha,
    significantExact,
    significantMidP,
    summary,
  };
}

export function runCochransQ(
  matrix: readonly (readonly (0 | 1)[])[],
  conditionNames?: readonly string[],
  alpha = 0.05,
): CochransQResult | { error: string } {
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  const nSubjects = matrix.length;
  if (nSubjects < 2) {
    return { error: "Cochran's Q requires at least 2 subjects (rows)." };
  }
  const nConditions = matrix[0]?.length ?? 0;
  if (nConditions < 3) {
    return { error: "Cochran's Q requires at least 3 binary conditions (columns)." };
  }

  const colTotals = new Array<number>(nConditions).fill(0);
  const rowTotals = new Array<number>(nSubjects).fill(0);

  for (let i = 0; i < nSubjects; i++) {
    const row = matrix[i]!;
    if (row.length !== nConditions) {
      return {
        error: `Row ${i + 1} has ${row.length} columns; expected rectangular matrix of ${nConditions}.`,
      };
    }
    for (let j = 0; j < nConditions; j++) {
      const val = row[j]!;
      if (val !== 0 && val !== 1) {
        return { error: `Matrix entries must be strictly 0 or 1 (got ${String(val)} at row ${i + 1}, col ${j + 1}).` };
      }
      colTotals[j] = colTotals[j]! + val;
      rowTotals[i] = rowTotals[i]! + val;
    }
  }

  const T = colTotals.reduce((a, b) => a + b, 0);
  const sumColSq = colTotals.reduce((a, c) => a + c * c, 0);
  const sumRowSq = rowTotals.reduce((a, r) => a + r * r, 0);
  const denom = nConditions * T - sumRowSq;
  const df = nConditions - 1;
  const qStatistic =
    denom > 0 ? Math.max(0, (df * (nConditions * sumColSq - T * T)) / denom) : 0;
  const pValue =
    denom > 0 ? Math.max(0, Math.min(1, 1 - centralChiSquareCdf(qStatistic, df))) : 1;
  const significant = pValue < alpha;

  const conditions: CochransQConditionSummary[] = colTotals.map((pos, j) => ({
    name: conditionNames?.[j]?.trim() || `C${j + 1}`,
    positives: pos,
    total: nSubjects,
    proportion: pos / nSubjects,
  }));

  const summary =
    denom === 0
      ? "All subjects gave identical responses across every condition (Q = 0, p = 1.0000)."
      : significant
        ? `Proportions differ significantly across ${nConditions} conditions (Q = ${qStatistic.toFixed(3)}, df = ${df}, p = ${pValue.toFixed(4)}).`
        : `No significant difference across ${nConditions} conditions (Q = ${qStatistic.toFixed(3)}, df = ${df}, p = ${pValue.toFixed(4)}).`;

  return {
    nSubjects,
    nConditions,
    qStatistic,
    df,
    pValue,
    alpha,
    significant,
    conditions,
    summary,
  };
}
