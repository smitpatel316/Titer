// Pure Nonparametric Two-Group & Paired Rank Suite (Roadmap S2-30).
// Mann-Whitney U + Hodges-Lehmann shift & CI, and Wilcoxon Signed-Rank + Walsh-average pseudomedian & CI.
import { normalCdf, normalQuantile } from "../distributions";

export interface MannWhitneyResult {
  nA: number;
  nB: number;
  uA: number;
  uB: number;
  uStat: number;
  z: number;
  pValue: number;
  /** D2: "exact" = permutation p (small n); "asymptotic" = normal approx. */
  pValueMethod: "exact" | "asymptotic";
  a12: number;
  rankBiserial: number;
  hlShift: number;
  hlCiLow: number;
  hlCiHigh: number;
  alpha: number;
  significant: boolean;
  summary: string;
}

export interface WilcoxonSignedRankResult {
  nTotal: number;
  nNonZero: number;
  wPlus: number;
  wMinus: number;
  wStat: number;
  z: number;
  pValue: number;
  /** D2: "exact" = sign-flip p (small n); "asymptotic" = normal approx. */
  pValueMethod: "exact" | "asymptotic";
  rankBiserial: number;
  pseudomedian: number;
  ciLow: number;
  ciHigh: number;
  alpha: number;
  significant: boolean;
  summary: string;
}

function medianSorted(sorted: readonly number[]): number {
  const n = sorted.length;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[mid]! : 0.5 * sorted[mid - 1]! + 0.5 * sorted[mid]!;
}

function assignAverageRanks(values: readonly number[]): { ranks: number[]; tieSum: number } {
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(values.length);
  let tieSum = 0;
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j < indexed.length && indexed[j]!.v === indexed[i]!.v) j++;
    const t = j - i;
    if (t > 1) tieSum += t * t * t - t;
    const avgRank = 0.5 * (i + 1 + j);
    for (let k = i; k < j; k++) ranks[indexed[k]!.i] = avgRank;
    i = j;
  }
  return { ranks, tieSum };
}

// D2: exact two-sided permutation p for Mann-Whitney, conditional on the
// observed (average) ranks so ties are handled. Enumerates all C(N, nA)
// assignments; only called for N <= 20 (<= 184756 assignments).
function exactMannWhitneyP(ranks: readonly number[], nA: number, uA: number): number {
  const N = ranks.length;
  const mu = (nA * (N - nA)) / 2;
  const observed = Math.abs(uA - mu);
  const idx = Array.from({ length: nA }, (_, i) => i);
  let extreme = 0;
  let total = 0;
  for (;;) {
    let rankSum = 0;
    for (const i of idx) rankSum += ranks[i]!;
    const u = rankSum - (nA * (nA + 1)) / 2;
    if (Math.abs(u - mu) >= observed - 1e-9) extreme++;
    total++;
    let i = nA - 1;
    while (i >= 0 && idx[i] === N - nA + i) i--;
    if (i < 0) break;
    idx[i] = idx[i]! + 1;
    for (let j = i + 1; j < nA; j++) idx[j] = idx[j - 1]! + 1;
  }
  return extreme / total;
}

// D2: exact two-sided sign-flip p for Wilcoxon signed-rank over the observed
// (average) ranks. Only called for nNonZero <= 20 (<= 1048576 sign patterns).
function exactWilcoxonP(ranks: readonly number[], wPlus: number): number {
  const n = ranks.length;
  const totalRank = ranks.reduce((a, b) => a + b, 0);
  const mu = totalRank / 2;
  const observed = Math.abs(wPlus - mu);
  let extreme = 0;
  const patterns = 2 ** n;
  for (let mask = 0; mask < patterns; mask++) {
    let w = 0;
    for (let i = 0; i < n; i++) if (mask & (1 << i)) w += ranks[i]!;
    if (Math.abs(w - mu) >= observed - 1e-9) extreme++;
  }
  return extreme / patterns;
}

export function runMannWhitneySuite(
  groupA: readonly number[],
  groupB: readonly number[],
  alpha = 0.05,
): MannWhitneyResult | { error: string } {
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  if (groupA.length < 2 || groupB.length < 2) {
    return { error: "Both groups require at least 2 observations." };
  }
  if (groupA.some((v) => !Number.isFinite(v)) || groupB.some((v) => !Number.isFinite(v))) {
    return { error: "All observations must be finite numbers." };
  }

  const nA = groupA.length;
  const nB = groupB.length;
  // D5: Hodges-Lehmann materializes nA*nB pairwise differences; cap it.
  if (nA * nB > 1_000_000) {
    return {
      error: `Groups too large (${nA} x ${nB}): pairwise-difference limit is 1,000,000; subsample or split the data.`,
    };
  }
  const N = nA + nB;
  const pooled = [...groupA, ...groupB];
  const { ranks, tieSum } = assignAverageRanks(pooled);

  let rankSumA = 0;
  for (let i = 0; i < nA; i++) rankSumA += ranks[i]!;
  const uA = rankSumA - (nA * (nA + 1)) / 2;
  const uB = nA * nB - uA;
  const uStat = Math.min(uA, uB);

  const mu = (nA * nB) / 2;
  const tieTerm = tieSum / (N * (N - 1));
  const variance = ((nA * nB) / 12) * Math.max(0, N + 1 - tieTerm);
  let z = 0;
  let pValue = 1;
  if (variance > 0) {
    const sd = Math.sqrt(variance);
    const diff = uA - mu;
    const cc = diff > 0 ? Math.max(0, diff - 0.5) : diff < 0 ? Math.min(0, diff + 0.5) : 0;
    z = cc / sd;
    pValue = Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(z)))));
  }
  // D2: exact permutation p at small n (asymptotic crosses alpha vs exact).
  const pValueMethod: "exact" | "asymptotic" = N <= 20 ? "exact" : "asymptotic";
  if (pValueMethod === "exact") pValue = exactMannWhitneyP(ranks, nA, uA);

  const a12 = uA / (nA * nB);
  const rankBiserial = 2 * a12 - 1;

  // Hodges-Lehmann median shift (A - B) + asymptotic 95% CI
  const diffs: number[] = [];
  for (const a of groupA) {
    for (const b of groupB) {
      const d = a - b;
      if (!Number.isFinite(d)) {
        return { error: "Pairwise differences overflow; observation magnitudes are too large." };
      }
      diffs.push(d);
    }
  }
  diffs.sort((x, y) => x - y);
  const hlShift = medianSorted(diffs);
  const zCrit = normalQuantile(1 - alpha / 2);
  const mTotal = diffs.length;
  const sdUnadjusted = Math.sqrt((nA * nB * (nA + nB + 1)) / 12);
  const kLow = Math.max(0, Math.min(mTotal - 1, Math.floor(mTotal / 2 - zCrit * sdUnadjusted)));
  const kHigh = Math.max(0, Math.min(mTotal - 1, mTotal - 1 - kLow));
  const hlCiLow = diffs[kLow]!;
  const hlCiHigh = diffs[kHigh]!;
  if (![uA, uB, z, pValue, hlShift, hlCiLow, hlCiHigh].every(Number.isFinite)) {
    return { error: "Derived rank statistics overflowed; check observation magnitudes." };
  }
  const significant = pValue < alpha;

  const summary =
    variance === 0
      ? "All observations are tied (U = " + uStat.toFixed(1) + ", p = 1.0000)."
      : `${significant ? "Significant" : "No significant"} rank shift (U = ${uStat.toFixed(1)}, p = ${pValue.toFixed(4)}, HL = ${hlShift.toFixed(3)}, A12 = ${a12.toFixed(3)}).`;

  return {
    nA,
    nB,
    uA,
    uB,
    uStat,
    z,
    pValue,
    pValueMethod,
    a12,
    rankBiserial,
    hlShift,
    hlCiLow,
    hlCiHigh,
    alpha,
    significant,
    summary,
  };
}

export function runWilcoxonSignedRank(
  before: readonly number[],
  after: readonly number[],
  alpha = 0.05,
): WilcoxonSignedRankResult | { error: string } {
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  if (before.length !== after.length) {
    return { error: `Paired series must have equal length (before=${before.length}, after=${after.length}).` };
  }
  if (before.length < 2) {
    return { error: "At least 2 paired observations are required." };
  }
  if (before.some((v) => !Number.isFinite(v)) || after.some((v) => !Number.isFinite(v))) {
    return { error: "All paired observations must be finite numbers." };
  }

  const diffs = after.map((v, i) => v - before[i]!);
  if (diffs.some((d) => !Number.isFinite(d))) {
    return { error: "Paired differences overflow; observation magnitudes are too large." };
  }
  const nonZero = diffs.filter((d) => Math.abs(d) > 0);
  const nTotal = before.length;
  const nNonZero = nonZero.length;

  if (nNonZero === 0) {
    return {
      nTotal,
      nNonZero: 0,
      wPlus: 0,
      wMinus: 0,
      wStat: 0,
      z: 0,
      pValue: 1,
      pValueMethod: "exact",
      rankBiserial: 0,
      pseudomedian: 0,
      ciLow: 0,
      ciHigh: 0,
      alpha,
      significant: false,
      summary: "All paired differences are zero (W = 0, p = 1.0000).",
    };
  }

  // D5: Walsh averages materialize n(n+1)/2 values; cap n accordingly.
  if (nNonZero > 1400) {
    return {
      error: `Too many non-zero pairs (${nNonZero}): Walsh-average limit is 1400 pairs; subsample or split the data.`,
    };
  }
  const absVals = nonZero.map((d) => Math.abs(d));
  const { ranks, tieSum } = assignAverageRanks(absVals);
  let wPlus = 0;
  let wMinus = 0;
  for (let i = 0; i < nNonZero; i++) {
    if (nonZero[i]! > 0) wPlus += ranks[i]!;
    else wMinus += ranks[i]!;
  }
  const wStat = Math.min(wPlus, wMinus);
  const totalRank = wPlus + wMinus;
  const rankBiserial = totalRank > 0 ? (wPlus - wMinus) / totalRank : 0;

  const mu = (nNonZero * (nNonZero + 1)) / 4;
  const variance = Math.max(0, (nNonZero * (nNonZero + 1) * (2 * nNonZero + 1)) / 24 - tieSum / 48);
  let z = 0;
  let pValue = 1;
  if (variance > 0) {
    const sd = Math.sqrt(variance);
    const diff = wPlus - mu;
    const cc = diff > 0 ? Math.max(0, diff - 0.5) : diff < 0 ? Math.min(0, diff + 0.5) : 0;
    z = cc / sd;
    pValue = Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(z)))));
  }
  // D2: exact sign-flip p at small n (asymptotic crosses alpha vs exact,
  // e.g. 5 tied positive diffs: asymptotic 0.037 vs exact 0.0625).
  const pValueMethod: "exact" | "asymptotic" = nNonZero <= 20 ? "exact" : "asymptotic";
  if (pValueMethod === "exact") pValue = exactWilcoxonP(ranks, wPlus);

  // Walsh averages for Hodges-Lehmann pseudomedian & 95% CI
  const walsh: number[] = [];
  for (let i = 0; i < nNonZero; i++) {
    for (let j = i; j < nNonZero; j++) {
      walsh.push(0.5 * nonZero[i]! + 0.5 * nonZero[j]!); // overflow-safe average
    }
  }
  walsh.sort((a, b) => a - b);
  const pseudomedian = medianSorted(walsh);
  const zCrit = normalQuantile(1 - alpha / 2);
  const sdUnadj = Math.sqrt((nNonZero * (nNonZero + 1) * (2 * nNonZero + 1)) / 24);
  const mWalsh = walsh.length;
  const kLow = Math.max(0, Math.min(mWalsh - 1, Math.floor(mWalsh / 2 - zCrit * sdUnadj)));
  const kHigh = Math.max(0, Math.min(mWalsh - 1, mWalsh - 1 - kLow));
  const ciLow = walsh[kLow]!;
  const ciHigh = walsh[kHigh]!;
  if (![wPlus, wMinus, z, pValue, pseudomedian, ciLow, ciHigh].every(Number.isFinite)) {
    return { error: "Derived rank statistics overflowed; check observation magnitudes." };
  }
  const significant = pValue < alpha;

  const summary = `${significant ? "Significant" : "No significant"} paired shift (W = ${wStat.toFixed(1)}, p = ${pValue.toFixed(4)}, pseudomedian = ${pseudomedian.toFixed(3)}).`;

  return {
    nTotal,
    nNonZero,
    wPlus,
    wMinus,
    wStat,
    z,
    pValue,
    pValueMethod,
    rankBiserial,
    pseudomedian,
    ciLow,
    ciHigh,
    alpha,
    significant,
    summary,
  };
}
