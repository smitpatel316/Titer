// Pure Normality & Variance-Homogeneity Assumptions Diagnostics Suite (Roadmap S2-28).
// Jarque-Bera, D'Agostino-Pearson omnibus K² (n>=8), Levene, Brown-Forsythe, and Bartlett's test.
import { centralChiSquareCdf, centralFCdf } from "../distributions";

export interface AssumptionGroupInput {
  name: string;
  values: readonly number[];
}

export interface GroupNormalityReport {
  name: string;
  n: number;
  mean: number;
  median: number;
  sd: number;
  skewness: number;
  excessKurtosis: number;
  jarqueBeraStat: number;
  jarqueBeraP: number;
  dagostinoK2: number | null;
  dagostinoP: number | null;
  normalPassed: boolean;
}

export interface HomogeneityTestResult {
  name: string;
  statistic: number;
  df1: number;
  df2: number | null;
  pValue: number;
  equalVariancePassed: boolean;
}

export type DiagnosticsRecommendation =
  | "parametric-pooled"
  | "parametric-welch"
  | "nonparametric";

export interface AssumptionDiagnosticsResult {
  alpha: number;
  groups: GroupNormalityReport[];
  levene: HomogeneityTestResult;
  brownForsythe: HomogeneityTestResult;
  bartlett: HomogeneityTestResult | null;
  recommendation: DiagnosticsRecommendation;
  summary: string;
}

function meanOf(xs: readonly number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function medianOf(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : 0.5 * (s[mid - 1]! + s[mid]!);
}

/** D'Agostino (1970) skewness z-score + Anscombe-Glynn (1983) kurtosis z-score (n >= 8). */
function dagostinoOmnibus(n: number, g1: number, g2KurtTotal: number): { k2: number; p: number } | null {
  if (n < 8) return null;

  // Skewness transformation (D'Agostino 1970)
  const y = g1 * Math.sqrt(((n + 1) * (n + 3)) / (6 * (n - 2)));
  const beta2Skew =
    (3 * (n * n + 27 * n - 70) * (n + 1) * (n + 3)) /
    ((n - 2) * (n + 5) * (n + 7) * (n + 9));
  const w2 = -1 + Math.sqrt(Math.max(1, 2 * (beta2Skew - 1)));
  const delta = 1 / Math.sqrt(Math.log(Math.sqrt(w2)));
  const alphaSkew = Math.sqrt(2 / (w2 - 1));
  const zSkew = delta * Math.asinh(y / alphaSkew);

  // Kurtosis transformation (Anscombe & Glynn 1983)
  const eB2 = (3 * (n - 1)) / (n + 1);
  const varB2 = (24 * n * (n - 2) * (n - 3)) / ((n + 1) * (n + 1) * (n + 3) * (n + 5));
  const x = (g2KurtTotal - eB2) / Math.sqrt(varB2);
  const sqrtBeta1 =
    ((6 * (n * n - 5 * n + 2)) / ((n + 7) * (n + 9))) *
    Math.sqrt((6 * (n + 3) * (n + 5)) / (n * (n - 2) * (n - 3)));
  const A = 6 + (8 / sqrtBeta1) * (2 / sqrtBeta1 + Math.sqrt(1 + 4 / (sqrtBeta1 * sqrtBeta1)));
  const term = Math.max(1e-12, 1 - 2 / A);
  const denom = 1 + x * Math.sqrt(2 / (A - 4));
  let zKurt = 0;
  if (denom > 0) {
    const inner = term / denom;
    zKurt = (1 - 2 / (9 * A) - Math.cbrt(Math.max(1e-12, inner))) / Math.sqrt(2 / (9 * A));
  } else {
    zKurt = Math.sign(x) * 6;
  }

  const k2 = zSkew * zSkew + zKurt * zKurt;
  const p = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(k2, 2)));
  return { k2, p };
}

function oneWayFTest(transformedGroups: readonly (readonly number[])[], alpha: number, name: string): HomogeneityTestResult {
  const k = transformedGroups.length;
  const all = transformedGroups.flat();
  const N = all.length;
  const grandMean = meanOf(all);
  let ssBetween = 0;
  let ssWithin = 0;
  for (const g of transformedGroups) {
    const gm = meanOf(g);
    ssBetween += g.length * (gm - grandMean) ** 2;
    for (const v of g) ssWithin += (v - gm) ** 2;
  }
  const df1 = k - 1;
  const df2 = N - k;
  const msBetween = ssBetween / df1;
  const msWithin = ssWithin / df2;
  const fStat = msWithin > 0 ? msBetween / msWithin : ssBetween === 0 ? 0 : 1e9;
  const pValue =
    msWithin > 0
      ? Math.max(0, Math.min(1, 1 - centralFCdf(fStat, df1, df2)))
      : ssBetween === 0
        ? 1
        : 0;
  return {
    name,
    statistic: fStat,
    df1,
    df2,
    pValue,
    equalVariancePassed: pValue >= alpha,
  };
}

export function runAssumptionDiagnostics(
  groups: readonly AssumptionGroupInput[],
  opts?: { alpha?: number },
): AssumptionDiagnosticsResult | { error: string } {
  const alpha = opts?.alpha ?? 0.05;
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  if (groups.length < 2) {
    return { error: "At least 2 groups are required for assumption diagnostics." };
  }

  const groupReports: GroupNormalityReport[] = [];
  const sampleVars: number[] = [];
  const sampleNs: number[] = [];

  for (const g of groups) {
    if (g.values.length < 3) {
      return { error: `Group "${g.name}" requires at least 3 finite values.` };
    }
    if (g.values.some((v) => !Number.isFinite(v))) {
      return { error: `Group "${g.name}" contains non-finite values.` };
    }
    const n = g.values.length;
    const mean = meanOf(g.values);
    const median = medianOf(g.values);
    const m2 = g.values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / n;
    const m3 = g.values.reduce((acc, v) => acc + (v - mean) ** 3, 0) / n;
    const m4 = g.values.reduce((acc, v) => acc + (v - mean) ** 4, 0) / n;
    const sampleVar = (m2 * n) / (n - 1);
    const sd = Math.sqrt(sampleVar);
    sampleVars.push(sampleVar);
    sampleNs.push(n);

    const skewness = m2 > 0 ? m3 / m2 ** 1.5 : 0;
    const kurtTotal = m2 > 0 ? m4 / (m2 * m2) : 3;
    const excessKurtosis = kurtTotal - 3;

    const jarqueBeraStat = (n / 6) * (skewness * skewness + (excessKurtosis * excessKurtosis) / 4);
    const jarqueBeraP = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(jarqueBeraStat, 2)));

    const dag = dagostinoOmnibus(n, skewness, kurtTotal);
    const normalPassed = (dag ? dag.p : jarqueBeraP) >= alpha;

    groupReports.push({
      name: g.name,
      n,
      mean,
      median,
      sd,
      skewness,
      excessKurtosis,
      jarqueBeraStat,
      jarqueBeraP,
      dagostinoK2: dag ? dag.k2 : null,
      dagostinoP: dag ? dag.p : null,
      normalPassed,
    });
  }

  const absDevMean = groups.map((g, i) =>
    g.values.map((v) => Math.abs(v - groupReports[i]!.mean)),
  );
  const absDevMedian = groups.map((g, i) =>
    g.values.map((v) => Math.abs(v - groupReports[i]!.median)),
  );
  const levene = oneWayFTest(absDevMean, alpha, "Levene (mean)");
  const brownForsythe = oneWayFTest(absDevMedian, alpha, "Brown-Forsythe (median)");

  // Bartlett's test for homogeneity of variance (requires all group variances > 0)
  let bartlett: HomogeneityTestResult | null = null;
  if (sampleVars.every((v) => v > 0)) {
    const k = groups.length;
    const totalDf = sampleNs.reduce((acc, n) => acc + (n - 1), 0);
    const pooledVar =
      sampleNs.reduce((acc, n, i) => acc + (n - 1) * sampleVars[i]!, 0) / totalDf;
    const num =
      totalDf * Math.log(pooledVar) -
      sampleNs.reduce((acc, n, i) => acc + (n - 1) * Math.log(sampleVars[i]!), 0);
    const denom =
      1 +
      (1 / (3 * (k - 1))) *
        (sampleNs.reduce((acc, n) => acc + 1 / (n - 1), 0) - 1 / totalDf);
    const chi2 = Math.max(0, num / denom);
    const pValue = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(chi2, k - 1)));
    bartlett = {
      name: "Bartlett",
      statistic: chi2,
      df1: k - 1,
      df2: null,
      pValue,
      equalVariancePassed: pValue >= alpha,
    };
  }

  const allNormal = groupReports.every((g) => g.normalPassed);
  const equalVar = brownForsythe.equalVariancePassed;
  const recommendation: DiagnosticsRecommendation = !allNormal
    ? "nonparametric"
    : equalVar
      ? "parametric-pooled"
      : "parametric-welch";

  const summary =
    recommendation === "parametric-pooled"
      ? "Normality and equal-variance checks pass: standard parametric tests (Student t / ordinary ANOVA) are appropriate."
      : recommendation === "parametric-welch"
        ? "Normality passes but Brown-Forsythe indicates unequal variances: prefer Welch's t-test / Welch ANOVA."
        : "Normality check flagged in one or more groups: consider nonparametric tests (Mann-Whitney / Kruskal-Wallis) or transformation.";

  return {
    alpha,
    groups: groupReports,
    levene,
    brownForsythe,
    bartlett,
    recommendation,
    summary,
  };
}
