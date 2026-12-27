// Pure One-Way Ordinary & Welch ANOVA with Pairwise Welch-t Post-Hoc Suite (Roadmap S2-36).
import { centralFCdf, centralTCdf, centralTQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export type AnovaAdjustment = "holm" | "bonferroni" | "bh";

export interface AnovaGroupInput {
  name: string;
  values: readonly number[];
}

export interface OrdinaryAnovaSummary {
  fStat: number;
  df1: number;
  df2: number;
  pValue: number;
  ssBetween: number;
  ssWithin: number;
  ssTotal: number;
  msBetween: number;
  msWithin: number;
  etaSquared: number;
  omegaSquared: number;
  cohensF: number | null;
  significant: boolean;
}

export interface WelchAnovaSummary {
  fStat: number;
  df1: number;
  df2: number;
  pValue: number;
  significant: boolean;
}

export interface WelchPostHocPair {
  groupA: string;
  groupB: string;
  meanDiff: number;
  se: number;
  df: number;
  tStat: number;
  rawP: number;
  adjustedP: number;
  ciLow: number;
  ciHigh: number;
  /** Pairwise CIs are per-pair unadjusted; `significant` uses the adjusted
   *  p-value, so a CI can exclude 0 while significant is false (B11). */
  ciAdjusted: false;
  significant: boolean;
}

export interface WelchAnovaSuiteResult {
  k: number;
  totalN: number;
  alpha: number;
  adjustment: AnovaAdjustment;
  ordinary: OrdinaryAnovaSummary;
  welch: WelchAnovaSummary | null;
  pairwise: WelchPostHocPair[];
  summary: string;
  table: TableData;
}

function meanAndVar(values: readonly number[]): { mean: number; variance: number } {
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const ss = values.reduce((acc, v) => acc + (v - mean) ** 2, 0);
  return { mean, variance: ss / (n - 1) };
}

function adjustPValues(raw: readonly number[], method: AnovaAdjustment): number[] {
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

export function runWelchAnovaSuite(
  groups: readonly AnovaGroupInput[],
  opts?: { adjustment?: AnovaAdjustment; alpha?: number },
): WelchAnovaSuiteResult | { error: string } {
  const adjustment = opts?.adjustment ?? "holm";
  const alpha = opts?.alpha ?? 0.05;
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  if (groups.length < 3) {
    return { error: "One-way ANOVA suite requires at least 3 groups." };
  }
  for (const g of groups) {
    if (g.values.length < 2) {
      return { error: `Group "${g.name}" requires at least 2 observations.` };
    }
    if (g.values.some((v) => !Number.isFinite(v))) {
      return { error: `Group "${g.name}" contains non-finite values.` };
    }
  }

  const k = groups.length;
  const stats = groups.map((g) => ({
    name: g.name,
    n: g.values.length,
    ...meanAndVar(g.values),
  }));
  if (stats.some((s) => !Number.isFinite(s.mean) || !Number.isFinite(s.variance))) {
    return { error: "Group values are too large in magnitude (mean/variance overflow); rescale the units." };
  }
  const totalN = stats.reduce((acc, s) => acc + s.n, 0);
  const grandMean = stats.reduce((acc, s) => acc + s.n * s.mean, 0) / totalN;

  const ssBetween = stats.reduce((acc, s) => acc + s.n * (s.mean - grandMean) ** 2, 0);
  const ssWithin = stats.reduce((acc, s) => acc + (s.n - 1) * s.variance, 0);
  if (!Number.isFinite(ssBetween) || !Number.isFinite(ssWithin)) {
    return { error: "Group values are too large in magnitude (sums of squares overflow); rescale the units." };
  }
  const ssTotal = ssBetween + ssWithin;
  const df1 = k - 1;
  const df2 = totalN - k;
  const msBetween = ssBetween / df1;
  const msWithin = ssWithin / df2;
  const fStat = msWithin > 0 ? msBetween / msWithin : ssBetween === 0 ? 0 : Number.POSITIVE_INFINITY;
  const pValue =
    msWithin > 0
      ? Math.max(0, Math.min(1, 1 - centralFCdf(fStat, df1, df2)))
      : ssBetween === 0
        ? 1
        : 0;
  const etaSquared = ssTotal > 0 ? ssBetween / ssTotal : 0;
  const omegaSquared =
    ssTotal + msWithin > 0
      ? Math.max(0, (ssBetween - df1 * msWithin) / (ssTotal + msWithin))
      : 0;
  const cohensF = etaSquared < 1 ? Math.sqrt(etaSquared / (1 - etaSquared)) : null;

  const ordinary: OrdinaryAnovaSummary = {
    fStat,
    df1,
    df2,
    pValue,
    ssBetween,
    ssWithin,
    ssTotal,
    msBetween,
    msWithin,
    etaSquared,
    omegaSquared,
    cohensF,
    significant: pValue < alpha,
  };

  // Welch's one-way ANOVA (requires strictly positive variance in every group)
  let welch: WelchAnovaSummary | null = null;
  if (stats.every((s) => s.variance > 0)) {
    const ws = stats.map((s) => s.n / s.variance);
    const W = ws.reduce((a, b) => a + b, 0);
    const xW = stats.reduce((acc, s, i) => acc + ws[i]! * s.mean, 0) / W;
    const lambda = stats.reduce(
      (acc, s, i) => acc + ((1 - ws[i]! / W) ** 2) / (s.n - 1),
      0,
    );
    const num = stats.reduce((acc, s, i) => acc + ws[i]! * (s.mean - xW) ** 2, 0) / (k - 1);
    const denom = 1 + ((2 * (k - 2)) / (k * k - 1)) * lambda;
    const fW = num / denom;
    const df2W = lambda > 0 ? (k * k - 1) / (3 * lambda) : df2;
    const pW = Math.max(0, Math.min(1, 1 - centralFCdf(fW, k - 1, df2W)));
    welch = {
      fStat: fW,
      df1: k - 1,
      df2: df2W,
      pValue: pW,
      significant: pW < alpha,
    };
  }

  // Pairwise Welch-t post-hoc
  const rawPairs: {
    groupA: string;
    groupB: string;
    meanDiff: number;
    se: number;
    df: number;
    tStat: number;
    rawP: number;
    ciLow: number;
    ciHigh: number;
  }[] = [];

  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const a = stats[i]!;
      const b = stats[j]!;
      const diff = a.mean - b.mean;
      const va = a.variance / a.n;
      const vb = b.variance / b.n;
      const se = Math.sqrt(va + vb);
      const denomDf = (va * va) / (a.n - 1) + (vb * vb) / (b.n - 1);
      const dfPair = denomDf > 0 ? ((va + vb) ** 2) / denomDf : a.n + b.n - 2;
      const tPair = se > 0 ? diff / se : diff === 0 ? 0 : Math.sign(diff) * Number.POSITIVE_INFINITY;
      const rawP =
        se > 0
          ? Math.max(0, Math.min(1, 2 * (1 - centralTCdf(Math.abs(tPair), dfPair))))
          : diff === 0
            ? 1
            : 0;
      const tCrit = centralTQuantile(1 - alpha / 2, dfPair);
      rawPairs.push({
        groupA: a.name,
        groupB: b.name,
        meanDiff: diff,
        se,
        df: dfPair,
        tStat: tPair,
        rawP,
        ciLow: diff - tCrit * se,
        ciHigh: diff + tCrit * se,
      });
    }
  }

  const adjusted = adjustPValues(
    rawPairs.map((p) => p.rawP),
    adjustment,
  );
  const pairwise: WelchPostHocPair[] = rawPairs.map((p, idx) => ({
    ...p,
    ciAdjusted: false as const,
    adjustedP: adjusted[idx]!,
    significant: adjusted[idx]! < alpha,
  }));

  const primaryP = welch ? welch.pValue : ordinary.pValue;
  const summary = welch
    ? `Welch F(${welch.df1}, ${welch.df2.toFixed(1)}) = ${welch.fStat.toFixed(2)}, p = ${primaryP.toFixed(4)} | Ordinary F(${ordinary.df1}, ${ordinary.df2}) = ${Number.isFinite(ordinary.fStat) ? ordinary.fStat.toFixed(2) : "∞"}, η² = ${ordinary.etaSquared.toFixed(3)}.`
    : `Ordinary F(${ordinary.df1}, ${ordinary.df2}) = ${Number.isFinite(ordinary.fStat) ? ordinary.fStat.toFixed(2) : "∞"}, p = ${ordinary.pValue.toFixed(4)}, η² = ${ordinary.etaSquared.toFixed(3)}.`;

  const ciPct = Math.round((1 - alpha) * 100);
  const table: TableData = {
    columns: ["Pair", "Mean Diff", "SE", "df", "t", "Raw p", `Adj p (${adjustment})`, `Unadjusted ${ciPct}% CI`, "Significant"],
    rows: pairwise.map((p) => [
      `${p.groupA} vs ${p.groupB}`,
      p.meanDiff.toFixed(3),
      p.se.toFixed(3),
      p.df.toFixed(1),
      Number.isFinite(p.tStat) ? p.tStat.toFixed(3) : "Inf",
      p.rawP.toFixed(4),
      p.adjustedP.toFixed(4),
      `[${p.ciLow.toFixed(3)}, ${p.ciHigh.toFixed(3)}]`,
      p.significant ? "Yes" : "No",
    ]),
  };

  return {
    k,
    totalN,
    alpha,
    adjustment,
    ordinary,
    welch,
    pairwise,
    summary,
    table,
  };
}
