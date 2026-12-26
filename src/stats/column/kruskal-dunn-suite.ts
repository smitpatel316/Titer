// Pure Multi-Group Nonparametric Suite: Kruskal-Wallis H & Dunn's Post-Hoc (Roadmap S2-33).
import { centralChiSquareCdf, normalCdf } from "../distributions";
import type { TableData } from "../../store/types";

export type DunnAdjustment = "bonferroni" | "holm" | "bh";

export interface KruskalGroupInput {
  name: string;
  values: readonly number[];
}

export interface DunnPairResult {
  groupA: string;
  groupB: string;
  meanRankDiff: number;
  se: number;
  z: number;
  rawP: number;
  adjustedP: number;
  significant: boolean;
}

export interface KruskalDunnResult {
  k: number;
  totalN: number;
  hStat: number;
  df: number;
  pValue: number;
  epsilonSquared: number;
  etaSquaredH: number;
  adjustment: DunnAdjustment;
  alpha: number;
  significant: boolean;
  groupMeanRanks: { name: string; n: number; meanRank: number }[];
  pairwise: DunnPairResult[];
  summary: string;
  table: TableData;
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
    for (let m = i; m < j; m++) ranks[indexed[m]!.i] = avgRank;
    i = j;
  }
  return { ranks, tieSum };
}

function adjustP(raw: readonly number[], method: DunnAdjustment): number[] {
  const m = raw.length;
  if (method === "bonferroni") return raw.map((p) => Math.min(1, p * m));
  const indexed = raw.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  const out = new Array<number>(m);
  if (method === "holm") {
    let maxSoFar = 0;
    for (let r = 0; r < m; r++) {
      maxSoFar = Math.max(maxSoFar, Math.min(1, indexed[r]!.p * (m - r)));
      out[indexed[r]!.i] = maxSoFar;
    }
    return out;
  }
  let minSoFar = 1;
  for (let r = m - 1; r >= 0; r--) {
    minSoFar = Math.min(minSoFar, Math.min(1, (indexed[r]!.p * m) / (r + 1)));
    out[indexed[r]!.i] = minSoFar;
  }
  return out;
}

export function runKruskalDunn(
  groups: readonly KruskalGroupInput[],
  opts?: { adjustment?: DunnAdjustment; alpha?: number },
): KruskalDunnResult | { error: string } {
  const adjustment = opts?.adjustment ?? "holm";
  const alpha = opts?.alpha ?? 0.05;
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  if (groups.length < 3) {
    return { error: "Kruskal-Wallis with Dunn post-hoc requires at least 3 groups." };
  }
  for (const g of groups) {
    if (g.values.length < 2) {
      return { error: `Group "${g.name}" requires at least 2 observations.` };
    }
    if (g.values.some((v) => !Number.isFinite(v))) {
      return { error: `Group "${g.name}" contains non-finite values.` };
    }
  }

  const pooled: number[] = [];
  const offsets: number[] = [];
  for (const g of groups) {
    offsets.push(pooled.length);
    for (const v of g.values) pooled.push(v);
  }
  const N = pooled.length;
  const k = groups.length;
  const { ranks, tieSum } = assignAverageRanks(pooled);

  const groupMeanRanks = groups.map((g, idx) => {
    const start = offsets[idx]!;
    let sum = 0;
    for (let i = 0; i < g.values.length; i++) sum += ranks[start + i]!;
    return { name: g.name, n: g.values.length, meanRank: sum / g.values.length };
  });

  const hRaw =
    (12 / (N * (N + 1))) *
      groupMeanRanks.reduce((acc, g) => acc + g.n * g.meanRank * g.meanRank, 0) -
    3 * (N + 1);
  const denomTie = 1 - tieSum / (N * N * N - N);
  const hStat = denomTie > 0 ? Math.max(0, hRaw / denomTie) : 0;
  const df = k - 1;
  const pValue =
    denomTie > 0 ? Math.max(0, Math.min(1, 1 - centralChiSquareCdf(hStat, df))) : 1;
  const epsilonSquared = Math.max(0, Math.min(1, hStat / ((N * N - 1) / (N + 1))));
  const etaSquaredH = Math.max(0, (hStat - k + 1) / (N - k));

  const rankVarTerm = Math.max(0, (N * (N + 1)) / 12 - tieSum / (12 * (N - 1)));
  const rawPairs: { groupA: string; groupB: string; meanRankDiff: number; se: number; z: number; rawP: number }[] = [];
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const a = groupMeanRanks[i]!;
      const b = groupMeanRanks[j]!;
      const diff = a.meanRank - b.meanRank;
      const se = Math.sqrt(rankVarTerm * (1 / a.n + 1 / b.n));
      const z = se > 0 ? diff / se : 0;
      const rawP = se > 0 ? Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(z))))) : 1;
      rawPairs.push({ groupA: a.name, groupB: b.name, meanRankDiff: diff, se, z, rawP });
    }
  }

  const adjusted = adjustP(
    rawPairs.map((p) => p.rawP),
    adjustment,
  );
  const pairwise: DunnPairResult[] = rawPairs.map((p, idx) => ({
    ...p,
    adjustedP: adjusted[idx]!,
    significant: adjusted[idx]! < alpha,
  }));

  const significant = pValue < alpha;
  const summary =
    denomTie === 0
      ? "All observations across groups are tied (H = 0, p = 1.0000)."
      : `${significant ? "Significant" : "No significant"} group difference (H = ${hStat.toFixed(3)}, df = ${df}, p = ${pValue.toFixed(4)}, ε² = ${epsilonSquared.toFixed(3)}).`;

  const table: TableData = {
    columns: ["Pair", "Mean Rank Diff", "z", "Raw p", `Adj p (${adjustment})`, "Significant"],
    rows: pairwise.map((p) => [
      `${p.groupA} vs ${p.groupB}`,
      p.meanRankDiff.toFixed(2),
      p.z.toFixed(3),
      p.rawP.toFixed(4),
      p.adjustedP.toFixed(4),
      p.significant ? "Yes" : "No",
    ]),
  };

  return {
    k,
    totalN: N,
    hStat,
    df,
    pValue,
    epsilonSquared,
    etaSquaredH,
    adjustment,
    alpha,
    significant,
    groupMeanRanks,
    pairwise,
    summary,
    table,
  };
}
