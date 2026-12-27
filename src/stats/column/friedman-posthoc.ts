// Pure Repeated-Measures Nonparametric Suite: Friedman χ², Iman-Davenport F, Kendall's W & Dunn-style z Post-Hoc (Roadmap S2-39).
// NOTE (sweep 179 B5): pairwise z with Holm/Bonferroni/BH is Dunn-style, NOT
// Nemenyi (which uses the studentized-range q / critical difference); it was
// previously mislabelled Nemenyi in the header, panel and whats-new.
import { centralChiSquareCdf, centralFCdf, normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export type FriedmanAdjustment = "holm" | "bonferroni" | "bh";

export interface FriedmanPairResult {
  condA: string;
  condB: string;
  meanRankDiff: number;
  se: number;
  z: number;
  rawP: number;
  adjustedP: number;
  significant: boolean;
}

export interface FriedmanPostHocResult {
  nSubjects: number;
  kConditions: number;
  chi2: number;
  df: number;
  pValue: number;
  kendallsW: number;
  imanDavenportF: number | null;
  imanDavenportDf2: number;
  imanDavenportP: number | null;
  alpha: number;
  adjustment: FriedmanAdjustment;
  significant: boolean;
  conditionMeanRanks: { name: string; meanRank: number }[];
  pairwise: FriedmanPairResult[];
  summary: string;
  table: TableData;
}

function rankRowAverage(values: readonly number[]): { ranks: number[]; tieSum: number } {
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(values.length);
  let tieSum = 0;
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j < indexed.length && indexed[j]!.v === indexed[i]!.v) j++;
    const t = j - i;
    if (t > 1) tieSum += t * t * t - t;
    const avg = 0.5 * (i + 1 + j);
    for (let m = i; m < j; m++) ranks[indexed[m]!.i] = avg;
    i = j;
  }
  return { ranks, tieSum };
}

function adjustP(raw: readonly number[], method: FriedmanAdjustment): number[] {
  const m = raw.length;
  if (method === "bonferroni") return raw.map((p) => Math.min(1, p * m));
  const indexed = raw.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const out = new Array<number>(m);
  if (method === "holm") {
    let runningMax = 0;
    for (let r = 0; r < m; r++) {
      runningMax = Math.max(runningMax, Math.min(1, indexed[r]!.p * (m - r)));
      out[indexed[r]!.i] = runningMax;
    }
    return out;
  }
  let runningMin = 1;
  for (let r = m - 1; r >= 0; r--) {
    runningMin = Math.min(runningMin, Math.min(1, (indexed[r]!.p * m) / (r + 1)));
    out[indexed[r]!.i] = runningMin;
  }
  return out;
}

export function runFriedmanPostHoc(
  matrix: readonly (readonly number[])[],
  opts?: {
    conditionNames?: readonly string[];
    adjustment?: FriedmanAdjustment;
    alpha?: number;
  },
): FriedmanPostHocResult | { error: string } {
  const adjustment = opts?.adjustment ?? "holm";
  const alpha = opts?.alpha ?? 0.05;
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  const n = matrix.length;
  if (n < 2) {
    return { error: "Friedman test requires at least 2 subjects (rows)." };
  }
  const k = matrix[0]?.length ?? 0;
  if (k < 3) {
    return { error: "Friedman test requires at least 3 conditions (columns)." };
  }
  for (let i = 0; i < n; i++) {
    if (matrix[i]!.length !== k) {
      return { error: `Row ${i + 1} has ${matrix[i]!.length} conditions; expected ${k}.` };
    }
    if (matrix[i]!.some((v) => !Number.isFinite(v))) {
      return { error: `Row ${i + 1} contains non-finite values.` };
    }
  }

  const colRankSums = new Array<number>(k).fill(0);
  let totalTieSum = 0;
  for (let i = 0; i < n; i++) {
    const { ranks, tieSum } = rankRowAverage(matrix[i]!);
    totalTieSum += tieSum;
    for (let j = 0; j < k; j++) {
      colRankSums[j] = colRankSums[j]! + ranks[j]!;
    }
  }

  const expectedRankSum = (n * (k + 1)) / 2;
  const ssRanks = colRankSums.reduce((acc, r) => acc + (r - expectedRankSum) ** 2, 0);
  const denom = (n * k * (k + 1)) / 12 - totalTieSum / (12 * (k - 1));
  const chi2 = denom > 0 ? Math.max(0, ssRanks / denom) : 0;
  const df = k - 1;
  const pValue = denom > 0 ? Math.max(0, Math.min(1, 1 - centralChiSquareCdf(chi2, df))) : 1;
  const kendallsW = Math.max(0, Math.min(1, chi2 / (n * (k - 1))));

  const imanDavenportDf2 = (k - 1) * (n - 1);
  let imanDavenportF: number | null = null;
  let imanDavenportP: number | null = null;
  if (denom > 0 && chi2 >= n * (k - 1) - 1e-9) {
    // Perfect concordance: F is +Infinity with p = 0, not missing (B6).
    imanDavenportF = Number.POSITIVE_INFINITY;
    imanDavenportP = 0;
  } else if (denom > 0) {
    imanDavenportF = ((n - 1) * chi2) / (n * (k - 1) - chi2);
    imanDavenportP = Math.max(0, Math.min(1, 1 - centralFCdf(imanDavenportF, df, imanDavenportDf2)));
  }

  const conditionMeanRanks = colRankSums.map((r, j) => ({
    name: opts?.conditionNames?.[j]?.trim() || `C${j + 1}`,
    meanRank: r / n,
  }));

  // Tie-adjusted SE of a mean-rank difference (B5): within-row ties shrink
  // the rank variance, matching the tie-corrected omnibus chi2.
  const se = Math.sqrt(
    Math.max(0, (k * (k + 1) - totalTieSum / (n * (k - 1))) / (6 * n)),
  );
  const rawPairs: { condA: string; condB: string; meanRankDiff: number; se: number; z: number; rawP: number }[] = [];
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const a = conditionMeanRanks[i]!;
      const b = conditionMeanRanks[j]!;
      const diff = a.meanRank - b.meanRank;
      const z = se > 0 ? diff / se : 0;
      const rawP = se > 0 ? Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(z))))) : 1;
      rawPairs.push({ condA: a.name, condB: b.name, meanRankDiff: diff, se, z, rawP });
    }
  }

  const adj = adjustP(
    rawPairs.map((p) => p.rawP),
    adjustment,
  );
  const pairwise: FriedmanPairResult[] = rawPairs.map((p, idx) => ({
    ...p,
    adjustedP: adj[idx]!,
    significant: adj[idx]! < alpha,
  }));

  const significant = pValue < alpha;
  const summary =
    denom === 0
      ? "All within-subject ranks are tied (χ² = 0, p = 1.0000)."
      : `${significant ? "Significant" : "No significant"} repeated-measures difference (χ² = ${chi2.toFixed(3)}, df = ${df}, p = ${pValue.toFixed(4)}, W = ${kendallsW.toFixed(3)}).`;

  const table: TableData = {
    columns: ["Pair", "Mean Rank Diff", "z", "Raw p", `Adj p (${adjustment})`, "Significant"],
    rows: pairwise.map((p) => [
      `${p.condA} vs ${p.condB}`,
      p.meanRankDiff.toFixed(3),
      p.z.toFixed(3),
      p.rawP.toFixed(4),
      p.adjustedP.toFixed(4),
      p.significant ? "Yes" : "No",
    ]),
  };

  return {
    nSubjects: n,
    kConditions: k,
    chi2,
    df,
    pValue,
    kendallsW,
    imanDavenportF,
    imanDavenportDf2,
    imanDavenportP,
    alpha,
    adjustment,
    significant,
    conditionMeanRanks,
    pairwise,
    summary,
    table,
  };
}
