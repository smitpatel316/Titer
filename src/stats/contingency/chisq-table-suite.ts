// Pure R×C Chi-Square Contingency, G-Test, Cramér's V, Adjusted Residuals & Goodness-of-Fit Suite (Roadmap S2-40).
import { centralChiSquareCdf } from "../distributions";
import type { TableData } from "../../store/types";

export interface ContingencyResult {
  nRows: number;
  nCols: number;
  totalN: number;
  chi2: number;
  df: number;
  pValue: number;
  gStat: number;
  gPValue: number;
  cramersV: number;
  cramersVCorrected: number;
  expected: number[][];
  adjustedResiduals: number[][];
  lowExpectedCount: number;
  warnings: string[];
  significant: boolean;
  alpha: number;
  summary: string;
  table: TableData;
}

export interface GoodnessOfFitResult {
  totalN: number;
  df: number;
  chi2: number;
  pValue: number;
  gStat: number;
  gPValue: number;
  expected: number[];
  pearsonResiduals: number[];
  significant: boolean;
  alpha: number;
  summary: string;
}

function isNonNegInt(v: number): boolean {
  return Number.isFinite(v) && Number.isInteger(v) && v >= 0;
}

export function analyzeContingencyTable(
  observed: readonly (readonly number[])[],
  opts?: {
    rowNames?: readonly string[];
    colNames?: readonly string[];
    alpha?: number;
  },
): ContingencyResult | { error: string } {
  const alpha = opts?.alpha ?? 0.05;
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  const R = observed.length;
  if (R < 2) return { error: "Contingency table requires at least 2 rows." };
  const C = observed[0]?.length ?? 0;
  if (C < 2) return { error: "Contingency table requires at least 2 columns." };

  const rowSums = new Array<number>(R).fill(0);
  const colSums = new Array<number>(C).fill(0);
  let totalN = 0;

  for (let i = 0; i < R; i++) {
    if (observed[i]!.length !== C) {
      return { error: `Row ${i + 1} has ${observed[i]!.length} columns; expected ${C}.` };
    }
    for (let j = 0; j < C; j++) {
      const o = observed[i]![j]!;
      if (!isNonNegInt(o)) {
        return { error: `All counts must be non-negative integers (row ${i + 1}, col ${j + 1}).` };
      }
      rowSums[i] = rowSums[i]! + o;
      colSums[j] = colSums[j]! + o;
      totalN += o;
    }
  }
  if (rowSums.some((s) => s === 0) || colSums.some((s) => s === 0)) {
    return { error: "Every row and column must have a total count > 0." };
  }

  let chi2 = 0;
  let gStat = 0;
  let lowExpectedCount = 0;
  let anyBelowOne = false;
  const expected: number[][] = Array.from({ length: R }, () => new Array<number>(C));
  const adjustedResiduals: number[][] = Array.from({ length: R }, () => new Array<number>(C));

  for (let i = 0; i < R; i++) {
    for (let j = 0; j < C; j++) {
      const o = observed[i]![j]!;
      const e = (rowSums[i]! * colSums[j]!) / totalN;
      expected[i]![j] = e;
      if (e < 5) lowExpectedCount++;
      if (e < 1) anyBelowOne = true;
      chi2 += ((o - e) ** 2) / e;
      if (o > 0) gStat += 2 * o * Math.log(o / e);
      const denom = Math.sqrt(e * (1 - rowSums[i]! / totalN) * (1 - colSums[j]! / totalN));
      adjustedResiduals[i]![j] = denom > 0 ? (o - e) / denom : 0;
    }
  }

  const df = (R - 1) * (C - 1);
  const pValue = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(chi2, df)));
  const gPValue = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(gStat, df)));
  const kMin = Math.min(R - 1, C - 1);
  const cramersV = Math.sqrt(chi2 / (totalN * kMin));

  // Bergsma (2013) bias-corrected Cramér's V
  const phi2 = chi2 / totalN;
  const phi2Tilde = Math.max(0, phi2 - ((R - 1) * (C - 1)) / (totalN - 1));
  const rTilde = R - ((R - 1) ** 2) / (totalN - 1);
  const cTilde = C - ((C - 1) ** 2) / (totalN - 1);
  const denomTilde = Math.min(rTilde - 1, cTilde - 1);
  const cramersVCorrected = denomTilde > 0 ? Math.sqrt(phi2Tilde / denomTilde) : 0;

  const warnings: string[] = [];
  if (anyBelowOne || lowExpectedCount > 0.2 * R * C) {
    warnings.push(
      `Sparse table: ${lowExpectedCount}/${R * C} cells have expected count < 5; prefer exact tests or G-test.`,
    );
  }

  const rowNames = opts?.rowNames ?? Array.from({ length: R }, (_, i) => `R${i + 1}`);
  const colNames = opts?.colNames ?? Array.from({ length: C }, (_, j) => `C${j + 1}`);
  const table: TableData = {
    columns: ["Row", ...colNames.map((n) => `${n} (Adj Res)`)],
    rows: rowNames.map((rn, i) => [rn, ...adjustedResiduals[i]!.map((v) => v.toFixed(2))]),
  };

  const significant = pValue < alpha;
  const summary = `${significant ? "Significant" : "No significant"} association (χ² = ${chi2.toFixed(3)}, df = ${df}, p = ${pValue.toFixed(4)}, Cramér's V = ${cramersV.toFixed(3)}).`;

  return {
    nRows: R,
    nCols: C,
    totalN,
    chi2,
    df,
    pValue,
    gStat,
    gPValue,
    cramersV,
    cramersVCorrected,
    expected,
    adjustedResiduals,
    lowExpectedCount,
    warnings,
    significant,
    alpha,
    summary,
    table,
  };
}

export function runGoodnessOfFit(
  observed: readonly number[],
  expectedWeights: readonly number[],
  alpha = 0.05,
): GoodnessOfFitResult | { error: string } {
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  if (observed.length < 2) {
    return { error: "Goodness-of-fit requires at least 2 categories." };
  }
  if (observed.length !== expectedWeights.length) {
    return { error: "Observed counts and expected weights must have equal length." };
  }
  if (observed.some((o) => !isNonNegInt(o))) {
    return { error: "Observed counts must be non-negative integers." };
  }
  if (expectedWeights.some((w) => !Number.isFinite(w) || w <= 0)) {
    return { error: "Expected weights must be positive finite numbers." };
  }
  const totalN = observed.reduce((a, b) => a + b, 0);
  if (totalN === 0) return { error: "Total observed count must be > 0." };

  const sumW = expectedWeights.reduce((a, b) => a + b, 0);
  const expected = expectedWeights.map((w) => (totalN * w) / sumW);
  let chi2 = 0;
  let gStat = 0;
  const pearsonResiduals = observed.map((o, i) => {
    const e = expected[i]!;
    chi2 += ((o - e) ** 2) / e;
    if (o > 0) gStat += 2 * o * Math.log(o / e);
    return (o - e) / Math.sqrt(e);
  });
  const df = observed.length - 1;
  const pValue = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(chi2, df)));
  const gPValue = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(gStat, df)));
  const significant = pValue < alpha;
  const summary = `${significant ? "Rejects" : "Consistent with"} expected distribution (χ² = ${chi2.toFixed(3)}, df = ${df}, p = ${pValue.toFixed(4)}).`;

  return {
    totalN,
    df,
    chi2,
    pValue,
    gStat,
    gPValue,
    expected,
    pearsonResiduals,
    significant,
    alpha,
    summary,
  };
}
