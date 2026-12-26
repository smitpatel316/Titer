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
  /** D4: null when undefined (constant item or singular mean-r), never fabricated. */
  standardizedAlpha: number | null;
  /** Null when no item pair has a defined correlation. */
  meanInterItemR: number | null;
  warnings: string[];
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
  // Divide before summing so huge-but-finite values do not overflow (D6).
  return xs.reduce((a, b) => a + b / xs.length, 0);
}

function sampleVar(xs: readonly number[]): number {
  const m = meanOf(xs);
  return xs.reduce((acc, v) => acc + (v - m) ** 2, 0) / (xs.length - 1);
}

function sampleSd(xs: readonly number[]): number {
  // Scale deviations before squaring: sd stays finite where var overflows.
  const m = meanOf(xs);
  const scale = xs.reduce((acc, v) => Math.max(acc, Math.abs(v - m)), 0);
  if (scale === 0) return 0;
  const ss = xs.reduce((acc, v) => acc + ((v - m) / scale) ** 2, 0);
  return scale * Math.sqrt(ss / (xs.length - 1));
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
  if (!Number.isFinite(sxx) || !Number.isFinite(syy) || !Number.isFinite(sxy)) {
    // D6: rescale deviations (r is scale-invariant) instead of returning NaN.
    const sx = Math.sqrt(x.reduce((acc, v) => Math.max(acc, Math.abs(v - mx)), 0));
    const sy = Math.sqrt(y.reduce((acc, v) => Math.max(acc, Math.abs(v - my)), 0));
    let txx = 0;
    let tyy = 0;
    let txy = 0;
    for (let i = 0; i < x.length; i++) {
      const dx = (x[i]! - mx) / (sx * sx);
      const dy = (y[i]! - my) / (sy * sy);
      txx += dx * dx;
      tyy += dy * dy;
      txy += dx * dy;
    }
    if (txx <= 0 || tyy <= 0) return null;
    const r = txy / Math.sqrt(txx * tyy);
    return Number.isFinite(r) ? Math.max(-1, Math.min(1, r)) : null;
  }
  const r = sxy / Math.sqrt(sxx * syy);
  return Number.isFinite(r) ? Math.max(-1, Math.min(1, r)) : null;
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
  if (!Number.isFinite(totalVar) || !Number.isFinite(sumItemVar) || totalVar <= 0) return null;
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
  // D6: alpha/correlations are invariant under a common scale; scale huge
  // magnitudes down so variances do not overflow to Infinity/NaN.
  const maxAbs = cols.reduce(
    (acc, col) => col.reduce((a, v) => Math.max(a, Math.abs(v)), acc),
    0,
  );
  const scaledCols =
    maxAbs > 1e100 ? cols.map((col) => col.map((v) => v / maxAbs)) : cols;
  const rawAlpha = rawAlphaForColumns(scaledCols);
  if (rawAlpha === null) {
    return { error: "Total score variance is zero; Cronbach's α is undefined." };
  }

  const totals = scaledCols[0]!.map((_, i) =>
    scaledCols.reduce((acc, col) => acc + col[i]!, 0),
  );
  let rSum = 0;
  let rCount = 0;
  let undefinedPairs = 0;
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const r = pearsonR(scaledCols[i]!, scaledCols[j]!);
      if (r !== null) {
        rSum += r;
        rCount++;
      } else {
        undefinedPairs++;
      }
    }
  }
  // D4: a constant item makes its correlations undefined. Do not silently
  // drop those pairs and report standardized alpha over the full k (that
  // inflated it to 1.000 in the lane example); report null + a warning.
  // Likewise stdDenom <= 0 (singular negative mean-r) is undefined, not 0.
  const warnings: string[] = [];
  const constantItems = cols
    .map((col, j) => (sampleSd(col) === 0 ? (itemNames?.[j]?.trim() || `Item ${j + 1}`) : null))
    .filter((name): name is string => name !== null);
  if (constantItems.length > 0) {
    warnings.push(
      `Constant item(s) with zero variance: ${constantItems.join(", ")}; standardized α is undefined.`,
    );
  }
  const meanInterItemR = rCount > 0 ? rSum / rCount : null;
  const stdDenom = meanInterItemR === null ? 0 : 1 + (k - 1) * meanInterItemR;
  let standardizedAlpha: number | null = null;
  if (undefinedPairs === 0 && meanInterItemR !== null && stdDenom > 0) {
    standardizedAlpha = (k * meanInterItemR) / stdDenom;
  } else if (undefinedPairs === 0 && meanInterItemR !== null) {
    warnings.push("Standardized α is undefined (singular mean inter-item correlation).");
  }

  // Feldt (1965) confidence interval for Cronbach's alpha
  const df1 = n - 1;
  const df2 = (n - 1) * (k - 1);
  const fHigh = centralFQuantile(1 - alpha / 2, df1, df2);
  const fLow = centralFQuantile(alpha / 2, df1, df2);
  const ciLow = 1 - (1 - rawAlpha) * fHigh;
  const ciHigh = 1 - (1 - rawAlpha) * fLow;

  const items: CronbachItemStat[] = cols.map((col, j) => {
    const scaledCol = scaledCols[j]!;
    const rest = totals.map((t, i) => t - scaledCol[i]!);
    const correctedItemTotalR = pearsonR(scaledCol, rest);
    const alphaIfDeleted =
      k >= 3 ? rawAlphaForColumns(scaledCols.filter((_, idx) => idx !== j)) : null;
    return {
      name: itemNames?.[j]?.trim() || `Item ${j + 1}`,
      mean: meanOf(col),
      sd: sampleSd(col),
      correctedItemTotalR,
      alphaIfDeleted,
    };
  });

  if (
    ![rawAlpha, ciLow, ciHigh].every(Number.isFinite) ||
    (standardizedAlpha !== null && !Number.isFinite(standardizedAlpha)) ||
    items.some((it) => !Number.isFinite(it.mean) || !Number.isFinite(it.sd))
  ) {
    return { error: "Derived reliability statistics overflowed; check value magnitudes." };
  }

  const summary = `Cronbach's α = ${rawAlpha.toFixed(3)} (${Math.round((1 - alpha) * 100)}% Feldt CI [${ciLow.toFixed(3)}, ${ciHigh.toFixed(3)}]), standardized α = ${standardizedAlpha === null ? "undefined" : standardizedAlpha.toFixed(3)}.`;

  return {
    nSubjects: n,
    nItems: k,
    rawAlpha,
    standardizedAlpha,
    meanInterItemR,
    warnings,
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
  // D3: Pe = 1 (every rating in one category) makes kappa 0/0-undefined;
  // error instead of fabricating kappa = 1 / "Almost Perfect" with p = 1.
  if (!(denom > 0) || !Number.isFinite(pObserved) || !Number.isFinite(pExpected)) {
    return {
      error:
        "Fleiss' κ is undefined: all ratings fall in a single category (expected agreement = 1), or counts overflowed.",
    };
  }
  const kappa = (pObserved - pExpected) / denom;

  const sumPj3 = pjs.reduce((acc, p) => acc + p * p * p, 0);
  const numVar = 2 * (pExpected - sumPj3 * 2 + pExpected * pExpected);
  const varKappa = Math.max(0, numVar / (N * raters * (raters - 1) * denom * denom));
  const se = Math.sqrt(varKappa);
  let z = 0;
  let pValue = 1;
  if (se > 0) {
    z = kappa / se;
    pValue = Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(z)))));
  }
  const zCrit = normalQuantile(1 - alpha / 2);
  // D3: clamp both ends to kappa's range (ciLow could reach -2.386).
  const ciLow = Math.max(-1, kappa - zCrit * se);
  const ciHigh = Math.min(1, kappa + zCrit * se);
  if (![kappa, se, z, pValue, ciLow, ciHigh].every(Number.isFinite)) {
    return { error: "Derived Fleiss' κ statistics overflowed; check count magnitudes." };
  }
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
