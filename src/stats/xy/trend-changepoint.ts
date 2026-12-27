// Mann-Kendall Trend, Theil-Sen Robust Slope & Pettitt Change-Point Suite (Roadmap S2-49).
import { normalCdf, normalQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface TrendPoint {
  x: number;
  y: number;
}

export interface TrendOptions {
  alpha?: number;
}

export interface TrendChangePointResult {
  n: number;
  alpha: number;
  mkS: number;
  kendallTau: number;
  varS: number;
  zMk: number;
  pMk: number;
  trendDirection: "Increasing" | "Decreasing" | "No significant trend";
  senSlope: number;
  senIntercept: number;
  senCiLow: number;
  senCiHigh: number;
  pettittK: number;
  changePointIndex: number;
  /** X of the last pre-change observation. */
  changePointX: number;
  /** X of the first post-change observation. */
  changePointNextX: number;
  pettittP: number;
  preMedian: number;
  postMedian: number;
  table: TableData;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m]! : 0.5 * (s[m - 1]! + s[m]!);
}

function tieGroupSizes(values: number[]): number[] {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.values()].filter((t) => t > 1);
}

/** Kendall Var(S) with tie corrections for both x (t) and y (u) groups. */
function kendallVarS(n: number, xTies: number[], yTies: number[]): number {
  const sum = (groups: number[], f: (t: number) => number) =>
    groups.reduce((acc, t) => acc + f(t), 0);
  const base =
    (n * (n - 1) * (2 * n + 5) -
      sum(xTies, (t) => t * (t - 1) * (2 * t + 5)) -
      sum(yTies, (t) => t * (t - 1) * (2 * t + 5))) /
    18;
  const cross =
    (sum(xTies, (t) => t * (t - 1) * (t - 2)) * sum(yTies, (t) => t * (t - 1) * (t - 2))) /
      (9 * n * (n - 1) * (n - 2)) +
    (sum(xTies, (t) => t * (t - 1)) * sum(yTies, (t) => t * (t - 1))) / (2 * n * (n - 1));
  return base + cross;
}

function sgn(d: number): number {
  return d > 0 ? 1 : d < 0 ? -1 : 0;
}

function fmtP(p: number): string {
  if (!Number.isFinite(p)) return "—";
  if (p > 0 && p < 0.0001) return p.toExponential(2);
  return p.toFixed(4);
}

export function runTrendChangePointSuite(
  input: TrendPoint[],
  opts: TrendOptions = {},
): TrendChangePointResult | { error: string } {
  const alpha = opts.alpha ?? 0.05;
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Alpha must be strictly between 0 and 1." };
  }
  if (Array.isArray(input) && input.length > 2000) {
    return { error: "Trend suite is capped at 2000 observations (pairwise O(n²) statistics)." };
  }
  if (!Array.isArray(input) || input.length < 4) {
    return { error: "Provide at least 4 (X, Y) observations for trend & change-point analysis." };
  }
  for (let i = 0; i < input.length; i++) {
    const p = input[i]!;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      return { error: `Observation ${i + 1} contains a non-finite value.` };
    }
  }

  const sorted = [...input].sort((a, b) => a.x - b.x);
  const n = sorted.length;
  const ys = sorted.map((p) => p.y);

  // Mann-Kendall statistic S and pairwise slopes for Theil-Sen
  let mkS = 0;
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = sorted[j]!.x - sorted[i]!.x;
      // Equal-x pairs have no time ordering: exclude from S (as slopes
      // already did) so results don't depend on input row order.
      if (dx > 0) {
        mkS += sgn(ys[j]! - ys[i]!);
        slopes.push((ys[j]! - ys[i]!) / dx);
      }
    }
  }

  if (slopes.length === 0) {
    return { error: "Need at least 2 distinct predictor (X) values for Theil-Sen slope." };
  }

  const totalPairs = (n * (n - 1)) / 2;
  const xTies = tieGroupSizes(sorted.map((p) => p.x));
  const yTies = tieGroupSizes(ys);
  const tiePairs = (groups: number[]) => groups.reduce((acc, t) => acc + (t * (t - 1)) / 2, 0);
  // Kendall tau-b (tie-adjusted), not tau-a.
  const tauDenom = Math.sqrt(
    Math.max(0, totalPairs - tiePairs(xTies)) * Math.max(0, totalPairs - tiePairs(yTies)),
  );
  const kendallTau = tauDenom > 0 ? mkS / tauDenom : 0;
  const varS = kendallVarS(n, xTies, yTies);
  const zMk =
    varS > 0 ? (mkS > 0 ? (mkS - 1) / Math.sqrt(varS) : mkS < 0 ? (mkS + 1) / Math.sqrt(varS) : 0) : 0;
  const pMk = varS > 0 ? Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(zMk))))) : 1;

  let trendDirection: TrendChangePointResult["trendDirection"];
  if (pMk < alpha) {
    trendDirection = mkS > 0 ? "Increasing" : "Decreasing";
  } else {
    trendDirection = "No significant trend";
  }

  // Theil-Sen slope, intercept & Gilbert (1987) CI (normal approximation
  // to the rank distribution via Cα = z·√Var(S), not exact)
  slopes.sort((a, b) => a - b);
  const senSlope = median(slopes);
  const intercepts = sorted.map((p) => p.y - senSlope * p.x);
  const senIntercept = median(intercepts);

  const M = slopes.length;
  const cAlpha = normalQuantile(1 - alpha / 2) * Math.sqrt(Math.max(0, varS));
  const m1 = Math.max(0, Math.floor((M - cAlpha) / 2) - 1);
  const m2 = Math.min(M - 1, Math.ceil((M + cAlpha) / 2));
  const senCiLow = slopes[m1]!;
  const senCiHigh = slopes[m2]!;

  // Pettitt (1979) single change-point test, O(n log n) via average ranks:
  // U_t = Σ_{i<t}Σ_{j≥t} sgn(y_i−y_j) = 2(R_pre − t(t+1)/2) − t(n−t).
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const ranks = new Array<number>(n).fill(0);
  for (let i = 0; i < n; ) {
    let j = i;
    while (j + 1 < n && order[j + 1]!.y === order[i]!.y) j++;
    const avgRank = (i + j) / 2 + 1;
    for (let m = i; m <= j; m++) ranks[order[m]!.i] = avgRank;
    i = j + 1;
  }
  let bestK = -1;
  let changePointIndex = 1;
  let rankPrefix = 0;
  for (let t = 1; t < n; t++) {
    rankPrefix += ranks[t - 1]!;
    const ut = 2 * (rankPrefix - (t * (t + 1)) / 2) - t * (n - t);
    const absU = Math.abs(ut);
    if (absU > bestK) {
      bestK = absU;
      changePointIndex = t;
    }
  }
  const pettittK = bestK;
  const changePointX = sorted[changePointIndex - 1]!.x;
  const changePointNextX = sorted[changePointIndex]!.x;
  const pettittP = Math.min(
    1,
    2 * Math.exp((-6 * pettittK * pettittK) / (n * n * n + n * n)),
  );
  const preMedian = median(ys.slice(0, changePointIndex));
  const postMedian = median(ys.slice(changePointIndex));

  const ciPct = Math.round((1 - alpha) * 100);
  const table: TableData = {
    columns: ["Metric", "Estimate", `${ciPct}% CI / Detail`, "p-value"],
    rows: [
      ["Mann-Kendall τ-b", kendallTau.toFixed(3), `S = ${mkS}, z = ${zMk.toFixed(2)}`, fmtP(pMk)],
      [
        "Theil-Sen Slope",
        senSlope.toFixed(4),
        `[${senCiLow.toFixed(4)}, ${senCiHigh.toFixed(4)}]`,
        fmtP(pMk),
      ],
      ["Theil-Sen Intercept", senIntercept.toFixed(4), trendDirection, "—"],
      [
        "Pettitt Change-Point",
        `after X = ${changePointX} (next X = ${changePointNextX})`,
        `Pre ${preMedian.toFixed(2)} → Post ${postMedian.toFixed(2)}`,
        fmtP(pettittP),
      ],
    ],
  };

  return {
    n,
    alpha,
    mkS,
    kendallTau,
    varS,
    zMk,
    pMk,
    trendDirection,
    senSlope,
    senIntercept,
    senCiLow,
    senCiHigh,
    pettittK,
    changePointIndex,
    changePointX,
    changePointNextX,
    pettittP,
    preMedian,
    postMedian,
    table,
  };
}
