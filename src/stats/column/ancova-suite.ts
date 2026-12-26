// One-Way ANCOVA, Adjusted Means (EMMs) & Homogeneity-of-Slopes Suite (Roadmap S2-45).
import { centralFCdf, centralTCdf, centralTQuantile } from "../distributions";
import type { TableData } from "../../store/types";

export interface AncovaPoint {
  x: number;
  y: number;
}

export interface AncovaGroupInput {
  name: string;
  points: AncovaPoint[];
}

export type AncovaAdjustment = "bonferroni" | "holm";

export interface AncovaOptions {
  alpha?: number;
  adjustment?: AncovaAdjustment;
}

export interface AncovaGroupSummary {
  name: string;
  n: number;
  meanX: number;
  meanY: number;
  withinSlope: number | null;
  adjustedMean: number;
  adjustedSe: number;
  ciLow: number;
  ciHigh: number;
}

export interface AncovaPairwiseRow {
  groupA: string;
  groupB: string;
  diff: number;
  se: number;
  t: number;
  rawP: number;
  adjustedP: number;
  significant: boolean;
}

export interface AncovaResult {
  alpha: number;
  adjustment: AncovaAdjustment;
  totalN: number;
  kGroups: number;
  grandMeanX: number;
  grandMeanY: number;
  commonSlope: number;
  slopeSe: number;
  ssGroup: number;
  dfGroup: number;
  fGroup: number;
  pGroup: number;
  partialEtaSqGroup: number;
  ssCovariate: number;
  dfCovariate: number;
  fCovariate: number;
  pCovariate: number;
  partialEtaSqCovariate: number;
  errorSs: number;
  errorDf: number;
  errorMs: number;
  ssSlopes: number;
  dfSlopes: number;
  fSlopes: number;
  pSlopes: number;
  slopesHomogeneous: boolean;
  groups: AncovaGroupSummary[];
  pairwise: AncovaPairwiseRow[];
  table: TableData;
}

function fmt(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return "—";
  return v.toFixed(digits);
}

export function runAncovaSuite(
  input: AncovaGroupInput[],
  opts: AncovaOptions = {},
): AncovaResult | { error: string } {
  const alpha = opts.alpha ?? 0.05;
  const adjustment = opts.adjustment ?? "holm";

  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 1) {
    return { error: "Significance level alpha must be strictly between 0 and 1." };
  }
  if (!Array.isArray(input) || input.length < 2) {
    return { error: "Provide at least 2 groups for ANCOVA." };
  }

  const seenNames = new Set<string>();
  let totalN = 0;
  let totalSumX = 0;
  let totalSumY = 0;

  const parsed: {
    name: string;
    n: number;
    meanX: number;
    meanY: number;
    sxx: number;
    sxy: number;
    syy: number;
    withinSlope: number | null;
  }[] = [];

  for (let i = 0; i < input.length; i++) {
    const g = input[i]!;
    const name = g.name.trim();
    if (!name) return { error: `Group ${i + 1} is missing a name.` };
    if (seenNames.has(name)) return { error: `Duplicate group name "${name}".` };
    seenNames.add(name);

    if (!Array.isArray(g.points) || g.points.length < 2) {
      return { error: `Group "${name}" must have at least 2 (X, Y) observations.` };
    }
    let sx = 0;
    let sy = 0;
    for (let j = 0; j < g.points.length; j++) {
      const pt = g.points[j]!;
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) {
        return { error: `Group "${name}" observation ${j + 1} contains a non-finite value.` };
      }
      sx += pt.x;
      sy += pt.y;
    }
    const n = g.points.length;
    const meanX = sx / n;
    const meanY = sy / n;
    let sxx = 0;
    let sxy = 0;
    let syy = 0;
    for (const pt of g.points) {
      const dx = pt.x - meanX;
      const dy = pt.y - meanY;
      sxx += dx * dx;
      sxy += dx * dy;
      syy += dy * dy;
    }
    const withinSlope = sxx > 1e-12 ? sxy / sxx : null;
    parsed.push({ name, n, meanX, meanY, sxx, sxy, syy, withinSlope });
    totalN += n;
    totalSumX += sx;
    totalSumY += sy;
  }

  const k = parsed.length;
  const dfSep = totalN - 2 * k;
  if (dfSep < 1) {
    return { error: "Need at least N - 2k >= 1 residual df for the homogeneity-of-slopes test." };
  }

  const grandMeanX = totalSumX / totalN;
  const grandMeanY = totalSumY / totalN;

  let sxxW = 0;
  let sxyW = 0;
  let syyW = 0;
  let sseSep = 0;
  for (const g of parsed) {
    sxxW += g.sxx;
    sxyW += g.sxy;
    syyW += g.syy;
    sseSep += Math.max(0, g.syy - (g.sxx > 1e-12 ? (g.sxy * g.sxy) / g.sxx : 0));
  }

  if (sxxW <= 1e-12) {
    return { error: "Pooled within-group covariate variance (Sxx_W) is zero; ANCOVA cannot estimate a slope." };
  }

  // Total sums of squares across all observations
  let sxxT = 0;
  let sxyT = 0;
  let syyT = 0;
  for (let i = 0; i < input.length; i++) {
    for (const pt of input[i]!.points) {
      const dx = pt.x - grandMeanX;
      const dy = pt.y - grandMeanY;
      sxxT += dx * dx;
      sxyT += dx * dy;
      syyT += dy * dy;
    }
  }

  const commonSlope = sxyW / sxxW;
  const errorSs = Math.max(0, syyW - commonSlope * commonSlope * sxxW);
  const errorDf = totalN - k - 1;
  const errorMs = errorSs / errorDf;
  const slopeSe = Math.sqrt(errorMs / sxxW);

  // Homogeneity-of-slopes test
  const ssSlopes = Math.max(0, errorSs - sseSep);
  const dfSlopes = k - 1;
  const msSep = sseSep / dfSep;
  const fSlopes = msSep > 0 ? (ssSlopes / dfSlopes) / msSep : ssSlopes > 0 ? Infinity : 0;
  const pSlopes = Number.isFinite(fSlopes)
    ? Math.max(0, Math.min(1, 1 - centralFCdf(fSlopes, dfSlopes, dfSep)))
    : 0;
  const slopesHomogeneous = pSlopes >= alpha;

  // Type III Adjusted Group Effect: reduced covariate-only vs full ANCOVA
  const sseRed = Math.max(0, syyT - (sxxT > 1e-12 ? (sxyT * sxyT) / sxxT : 0));
  const ssGroup = Math.max(0, sseRed - errorSs);
  const dfGroup = k - 1;
  const fGroup = errorMs > 0 ? (ssGroup / dfGroup) / errorMs : ssGroup > 0 ? Infinity : 0;
  const pGroup = Number.isFinite(fGroup)
    ? Math.max(0, Math.min(1, 1 - centralFCdf(fGroup, dfGroup, errorDf)))
    : 0;
  const partialEtaSqGroup = ssGroup + errorSs > 0 ? ssGroup / (ssGroup + errorSs) : 0;

  // Type III Covariate Effect
  const ssCovariate = Math.max(0, syyW - errorSs);
  const dfCovariate = 1;
  const fCovariate = errorMs > 0 ? ssCovariate / errorMs : ssCovariate > 0 ? Infinity : 0;
  const pCovariate = Number.isFinite(fCovariate)
    ? Math.max(0, Math.min(1, 1 - centralFCdf(fCovariate, dfCovariate, errorDf)))
    : 0;
  const partialEtaSqCovariate =
    ssCovariate + errorSs > 0 ? ssCovariate / (ssCovariate + errorSs) : 0;

  const tCrit = centralTQuantile(1 - alpha / 2, errorDf);
  const groups: AncovaGroupSummary[] = parsed.map((g) => {
    const adjustedMean = g.meanY - commonSlope * (g.meanX - grandMeanX);
    const dx = g.meanX - grandMeanX;
    const adjustedSe = Math.sqrt(Math.max(0, errorMs * (1 / g.n + (dx * dx) / sxxW)));
    return {
      name: g.name,
      n: g.n,
      meanX: g.meanX,
      meanY: g.meanY,
      withinSlope: g.withinSlope,
      adjustedMean,
      adjustedSe,
      ciLow: adjustedMean - tCrit * adjustedSe,
      ciHigh: adjustedMean + tCrit * adjustedSe,
    };
  });

  // Pairwise comparisons of adjusted means
  const rawPairs: Omit<AncovaPairwiseRow, "adjustedP" | "significant">[] = [];
  for (let i = 0; i < k; i++) {
    for (let j = i + 1; j < k; j++) {
      const a = groups[i]!;
      const b = groups[j]!;
      const diff = a.adjustedMean - b.adjustedMean;
      const dx = a.meanX - b.meanX;
      const se = Math.sqrt(Math.max(0, errorMs * (1 / a.n + 1 / b.n + (dx * dx) / sxxW)));
      const t = se > 0 ? diff / se : diff === 0 ? 0 : Infinity;
      const rawP = Number.isFinite(t)
        ? Math.max(0, Math.min(1, 2 * (1 - centralTCdf(Math.abs(t), errorDf))))
        : 0;
      rawPairs.push({ groupA: a.name, groupB: b.name, diff, se, t, rawP });
    }
  }

  const m = rawPairs.length;
  const pairwise: AncovaPairwiseRow[] = rawPairs.map((p) => ({
    ...p,
    adjustedP: Math.min(1, p.rawP * m),
    significant: false,
  }));

  if (adjustment === "holm") {
    const order = rawPairs.map((_, idx) => idx).sort((a, b) => rawPairs[a]!.rawP - rawPairs[b]!.rawP);
    let runningMax = 0;
    for (let rank = 0; rank < m; rank++) {
      const idx = order[rank]!;
      const adj = Math.min(1, rawPairs[idx]!.rawP * (m - rank));
      runningMax = Math.max(runningMax, adj);
      pairwise[idx]!.adjustedP = runningMax;
    }
  }
  for (const p of pairwise) {
    p.significant = p.adjustedP < alpha;
  }

  const ciPct = Math.round((1 - alpha) * 100);
  const table: TableData = {
    columns: [
      "Group",
      "n",
      "Raw Mean Y",
      "Mean X",
      "Adjusted Mean",
      "Adj SE",
      `${ciPct}% CI Low`,
      `${ciPct}% CI High`,
    ],
    rows: groups.map((g) => [
      g.name,
      String(g.n),
      fmt(g.meanY),
      fmt(g.meanX),
      fmt(g.adjustedMean),
      fmt(g.adjustedSe, 3),
      fmt(g.ciLow),
      fmt(g.ciHigh),
    ]),
  };

  return {
    alpha,
    adjustment,
    totalN,
    kGroups: k,
    grandMeanX,
    grandMeanY,
    commonSlope,
    slopeSe,
    ssGroup,
    dfGroup,
    fGroup,
    pGroup,
    partialEtaSqGroup,
    ssCovariate,
    dfCovariate,
    fCovariate,
    pCovariate,
    partialEtaSqCovariate,
    errorSs,
    errorDf,
    errorMs,
    ssSlopes,
    dfSlopes,
    fSlopes,
    pSlopes,
    slopesHomogeneous,
    groups,
    pairwise,
    table,
  };
}
