// Pure Internal Consistency & Inter-Rater Reliability Suite (Roadmap S2-32).
// Cronbach's alpha (+ Feldt 1965 CI & item-deletion stats) and Fleiss' kappa (+ Landis-Koch tier).
import { centralFQuantile, normalCdf, normalQuantile } from "../distributions";

export interface CronbachItemStat {
  name: string;
  mean: number;
  sd: number;
  correctedItemTotalR: number | null;
  alphaIfDeleted: number | null;
}

export interface CronbachAlphaResult {
  nSubjects: number;
  nItems: number;
  rawAlpha: number;
  standardizedAlpha: number;
  meanInterItemR: number;
  ciLow: number;
  ciHigh: number;
  alpha: number;
  items: CronbachItemStat[];
  summary: string;
}

export type LandisKochTier =
  | "Poor"
  | "Slight"
  | "Fair"
  | "Moderate"
  | "Substantial"
  | "Almost Perfect";

export interface FleissKappaResult {
  nSubjects: number;
  nCategories: number;
  nRatersPerSubject: number;
  pObserved: number;
  pExpected: number;
  kappa: number;
  se: number;
  z: number;
  pValue: number;
  ciLow: number;
  ciHigh: number;
  tier: LandisKochTier;
  alpha: number;
  summary: string;
}

function meanOf(xs: readonly number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function sampleVar(xs: readonly number[]): number {
  const m = meanOf(xs);
  return xs.reduce((acc, v) => acc + (v - m) ** 2, 0) / (xs.length - 1);
}

function pearsonR(x: readonly number[], y: readonly number[]): number | null {
  const mx = meanOf(x);
  const my = meanOf(y);
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < x.length; i++) {
    const dx = x[i]! - mx;
    const dy = y[i]! - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  if (sxx <= 0 || syy <= 0) return null;
  return sxy / Math.sqrt(sxx * syy);
}

function rawAlphaForColumns(cols: readonly (readonly number[])[]): number | null {
  const k = cols.length;
  if (k < 2) return null;
  const n = cols[0]!.length;
  const totals = new Array<number>(n).fill(0);
  let sumItemVar = 0;
  for (const col of cols) {
    sumItemVar += sampleVar(col);
    for (let i = 0; i < n; i++) totals[i] = totals[i]! + col[i]!;
  }
  const totalVar = sampleVar(totals);
  if (totalVar <= 0) return null;
  return (k / (k - 1)) * (1 - sumItemVar / totalVar);
}

export function computeCronbachAlpha(
  matrix: readonly (readonly number[])[],
  itemNames?: readonly string[],
  alpha = 0.05,
): CronbachAlphaResult | { error: string } {
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  const n = matrix.length;
  if (n < 3) {
    return { error: "Cronbach's α requires at least 3 subjects (rows)." };
  }
  const k = matrix[0]?.length ?? 0;
  if (k < 2) {
    return { error: "Cronbach's α requires at least 2 items (columns)." };
  }
  for (let i = 0; i < n; i++) {
    if (matrix[i]!.length !== k) {
      return { error: `Row ${i + 1} has ${matrix[i]!.length} items; expected rectangular matrix of ${k}.` };
    }
    if (matrix[i]!.some((v) => !Number.isFinite(v))) {
      return { error: `Row ${i + 1} contains non-finite values.` };
    }
  }

  const cols: number[][] = Array.from({ length: k }, (_, j) =>
    matrix.map((row) => row[j]!),
  );
  const rawAlpha = rawAlphaForColumns(cols);
  if (rawAlpha === null) {
    return { error: "Total score variance is zero; Cronbach's α is undefined." };
  }

  const totals = matrix.map((row) => row.reduce((a, b) => a + b, 0));
  let rSum = 0;
  let rCount = 0;
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const r = pearsonR(cols[i]!, cols[j]!);
      if (r !== null) {
        rSum += r;
        rCount++;
      }
    }
  }
  const meanInterItemR = rCount > 0 ? rSum / rCount : 0;
  const stdDenom = 1 + (k - 1) * meanInterItemR;
  const standardizedAlpha = stdDenom > 0 ? (k * meanInterItemR) / stdDenom : 0;

  // Feldt (1965) confidence interval for Cronbach's alpha
  const df1 = n - 1;
  const df2 = (n - 1) * (k - 1);
  const fHigh = centralFQuantile(1 - alpha / 2, df1, df2);
  const fLow = centralFQuantile(alpha / 2, df1, df2);
  const ciLow = 1 - (1 - rawAlpha) * fHigh;
  const ciHigh = 1 - (1 - rawAlpha) * fLow;

  const items: CronbachItemStat[] = cols.map((col, j) => {
    const rest = totals.map((t, i) => t - col[i]!);
    const correctedItemTotalR = pearsonR(col, rest);
    const alphaIfDeleted =
      k >= 3 ? rawAlphaForColumns(cols.filter((_, idx) => idx !== j)) : null;
    return {
      name: itemNames?.[j]?.trim() || `Item ${j + 1}`,
      mean: meanOf(col),
      sd: Math.sqrt(sampleVar(col)),
      correctedItemTotalR,
      alphaIfDeleted,
    };
  });

  const summary = `Cronbach's α = ${rawAlpha.toFixed(3)} (${Math.round((1 - alpha) * 100)}% Feldt CI [${ciLow.toFixed(3)}, ${ciHigh.toFixed(3)}]), standardized α = ${standardizedAlpha.toFixed(3)}.`;

  return {
    nSubjects: n,
    nItems: k,
    rawAlpha,
    standardizedAlpha,
    meanInterItemR,
    ciLow,
    ciHigh,
    alpha,
    items,
    summary,
  };
}

function landisKochTier(k: number): LandisKochTier {
  if (k < 0) return "Poor";
  if (k <= 0.2) return "Slight";
  if (k <= 0.4) return "Fair";
  if (k <= 0.6) return "Moderate";
  if (k <= 0.8) return "Substantial";
  return "Almost Perfect";
}

export function computeFleissKappa(
  countsMatrix: readonly (readonly number[])[],
  alpha = 0.05,
): FleissKappaResult | { error: string } {
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  const N = countsMatrix.length;
  if (N < 2) {
    return { error: "Fleiss' κ requires at least 2 subjects (rows)." };
  }
  const k = countsMatrix[0]?.length ?? 0;
  if (k < 2) {
    return { error: "Fleiss' κ requires at least 2 categories (columns)." };
  }

  let raters = -1;
  const catSums = new Array<number>(k).fill(0);
  const piList: number[] = [];

  for (let i = 0; i < N; i++) {
    const row = countsMatrix[i]!;
    if (row.length !== k) {
      return { error: `Row ${i + 1} has ${row.length} categories; expected rectangular matrix of ${k}.` };
    }
    let rowSum = 0;
    let sumSq = 0;
    for (let j = 0; j < k; j++) {
      const c = row[j]!;
      if (!Number.isFinite(c) || !Number.isInteger(c) || c < 0) {
        return { error: `Counts must be non-negative integers (got ${String(c)} at row ${i + 1}, col ${j + 1}).` };
      }
      rowSum += c;
      sumSq += c * c;
      catSums[j] = catSums[j]! + c;
    }
    if (raters === -1) {
      if (rowSum < 2) return { error: "Each subject must be rated by at least 2 raters." };
      raters = rowSum;
    } else if (rowSum !== raters) {
      return { error: `Row ${i + 1} has ${rowSum} ratings; expected constant ${raters} raters per subject.` };
    }
    piList.push((sumSq - raters) / (raters * (raters - 1)));
  }

  const pObserved = meanOf(piList);
  const pjs = catSums.map((s) => s / (N * raters));
  const pExpected = pjs.reduce((acc, p) => acc + p * p, 0);
  const denom = 1 - pExpected;
  const kappa = denom > 0 ? (pObserved - pExpected) / denom : 1;

  let se = 0;
  let z = 0;
  let pValue = 1;
  if (denom > 0) {
    const sumPj3 = pjs.reduce((acc, p) => acc + p * p * p, 0);
    const numVar = 2 * (pExpected - sumPj3 * 2 + pExpected * pExpected);
    const varKappa = Math.max(0, numVar / (N * raters * (raters - 1) * denom * denom));
    se = Math.sqrt(varKappa);
    if (se > 0) {
      z = kappa / se;
      pValue = Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(z)))));
    }
  }
  const zCrit = normalQuantile(1 - alpha / 2);
  const ciLow = kappa - zCrit * se;
  const ciHigh = Math.min(1, kappa + zCrit * se);
  const tier = landisKochTier(kappa);
  const summary = `Fleiss' κ = ${kappa.toFixed(3)} (${tier} agreement, p = ${pValue.toFixed(4)}).`;

  return {
    nSubjects: N,
    nCategories: k,
    nRatersPerSubject: raters,
    pObserved,
    pExpected,
    kappa,
    se,
    z,
    pValue,
    ciLow,
    ciHigh,
    tier,
    alpha,
    summary,
  };
}
