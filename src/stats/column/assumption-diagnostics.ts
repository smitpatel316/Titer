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
  // A5: signed cube root (Math.cbrt handles negatives). Clamping to +/-6 when
  // denom <= 0 understated K2 by orders of magnitude for platykurtic data.
  const zKurt =
    denom === 0
      ? -Math.sign(x) * 1e6
      : (1 - 2 / (9 * A) - Math.cbrt(term / denom)) / Math.sqrt(2 / (9 * A));

  const k2 = zSkew * zSkew + zKurt * zKurt;
  const p = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(k2, 2)));
  return { k2, p };
}

function oneWayFTest(transformedGroupsIn: readonly (readonly number[])[], alpha: number, name: string): HomogeneityTestResult {
  // A4: F is invariant to a common rescale; normalize to avoid ss overflow.
  const maxAbs = Math.max(0, ...transformedGroupsIn.flat().map((v) => Math.abs(v)));
  const transformedGroups =
    maxAbs > 0 ? transformedGroupsIn.map((g) => g.map((v) => v / maxAbs)) : transformedGroupsIn;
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
  // A11: no fabricated 1e9 sentinel; F is genuinely +Infinity here.
  const fStat = msWithin > 0 ? msBetween / msWithin : ssBetween === 0 ? 0 : Infinity;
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
  const logSampleVars: number[] = [];
  const sampleNs: number[] = [];
  // Per-group scaled copies for scale-safe Levene/Brown-Forsythe (A4).
  const scaledGroups: { scaled: number[]; scale: number; meanScaled: number; medianScaled: number }[] = [];
  let anyConstant = false;

  for (const g of groups) {
    if (g.values.length < 3) {
      return { error: `Group "${g.name}" requires at least 3 finite values.` };
    }
    if (g.values.some((v) => !Number.isFinite(v))) {
      return { error: `Group "${g.name}" contains non-finite values.` };
    }
    const n = g.values.length;
    // A4: moments/tests are scale-invariant. Rescale by max |value| first so
    // ~1e200 values do not overflow m2 and ~1e-200 values do not underflow it
    // (and the mean of ~1e308 values does not overflow the sum).
    const scale = Math.max(...g.values.map((v) => Math.abs(v)));
    const scaled = scale > 0 ? g.values.map((v) => v / scale) : g.values.map(() => 0);
    const meanScaled = meanOf(scaled);
    const medianScaled = medianOf(scaled);
    const mean = meanScaled * scale;
    const median = medianScaled * scale;
    scaledGroups.push({ scaled, scale, meanScaled, medianScaled });
    const devs = scaled.map((v) => v - meanScaled);
    const maxDev = Math.max(...devs.map((v) => Math.abs(v)));
    const isConstant = maxDev === 0;
    if (isConstant) anyConstant = true;
    // Second rescale by max |deviation| for the standardized moments.
    const nd = isConstant ? devs : devs.map((v) => v / maxDev);
    const m2 = nd.reduce((acc, v) => acc + v ** 2, 0) / n;
    const m3 = nd.reduce((acc, v) => acc + v ** 3, 0) / n;
    const m4 = nd.reduce((acc, v) => acc + v ** 4, 0) / n;
    const varScaled = (devs.reduce((acc, v) => acc + v ** 2, 0) / n) * (n / (n - 1));
    const sd = Math.sqrt(varScaled) * scale;
    // Log-variance keeps Bartlett finite at extreme magnitudes (A4).
    logSampleVars.push(varScaled > 0 ? Math.log(varScaled) + 2 * Math.log(scale) : -Infinity);
    sampleNs.push(n);

    const skewness = m2 > 0 ? m3 / m2 ** 1.5 : 0;
    const kurtTotal = m2 > 0 ? m4 / (m2 * m2) : 3;
    const excessKurtosis = kurtTotal - 3;

    const jarqueBeraStat = (n / 6) * (skewness * skewness + (excessKurtosis * excessKurtosis) / 4);
    const jarqueBeraP = Math.max(0, Math.min(1, 1 - centralChiSquareCdf(jarqueBeraStat, 2)));

    const dag = dagostinoOmnibus(n, skewness, kurtTotal);
    // A3: a constant group (sd=0) is not "normal": pooled t/ANOVA variance is
    // undefined. Hard-flag it so it can never recommend parametric-pooled.
    const normalPassed = !isConstant && (dag ? dag.p : jarqueBeraP) >= alpha;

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

  // Common-scale absolute deviations (per-group scale relative to the largest)
  // so F matches the unscaled computation without overflow (A4).
  const globalScale = Math.max(0, ...scaledGroups.map((s) => s.scale));
  const absDevMean = scaledGroups.map((s) =>
    s.scaled.map((v) => Math.abs(v - s.meanScaled) * (globalScale > 0 ? s.scale / globalScale : 0)),
  );
  const absDevMedian = scaledGroups.map((s) =>
    s.scaled.map((v) => Math.abs(v - s.medianScaled) * (globalScale > 0 ? s.scale / globalScale : 0)),
  );
  const levene = oneWayFTest(absDevMean, alpha, "Levene (mean)");
  const brownForsythe = oneWayFTest(absDevMedian, alpha, "Brown-Forsythe (median)");

  // Bartlett's test for homogeneity of variance (requires all group variances > 0)
  let bartlett: HomogeneityTestResult | null = null;
  if (logSampleVars.every((v) => Number.isFinite(v))) {
    const k = groups.length;
    const totalDf = sampleNs.reduce((acc, n) => acc + (n - 1), 0);
    // Log-sum-exp pooled log-variance (A4).
    const maxLog = Math.max(...logSampleVars);
    const logPooledVar =
      maxLog +
      Math.log(
        sampleNs.reduce((acc, n, i) => acc + (n - 1) * Math.exp(logSampleVars[i]! - maxLog), 0) /
          totalDf,
      );
    const num =
      totalDf * logPooledVar -
      sampleNs.reduce((acc, n, i) => acc + (n - 1) * logSampleVars[i]!, 0);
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

  const summary = anyConstant
    ? "One or more groups are constant (zero variance): normality is flagged and pooled-variance tests (Student t / ordinary ANOVA) are undefined; consider nonparametric tests or check the data."
    : recommendation === "parametric-pooled"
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
