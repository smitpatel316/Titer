// Pure Bayesian t-Test: Rouder et al. (2009) JZS Cauchy Bayes Factor BF10 / BF01 (Roadmap S2-37).
import { centralTCdf } from "../distributions";

export type BayesTDesign = "one-sample" | "paired" | "two-sample";

export interface JzsBayesTInput {
  design: BayesTDesign;
  groupA: readonly number[];
  groupB?: readonly number[];
  nullMean?: number;
  /** Cauchy prior scale r (default 0.7071 = sqrt(2)/2, medium). */
  rScale?: number;
}

export type BayesEvidenceGrade =
  | "Extreme H1"
  | "Very Strong H1"
  | "Strong H1"
  | "Moderate H1"
  | "Anecdotal H1"
  | "No Evidence"
  | "Anecdotal H0"
  | "Moderate H0"
  | "Strong H0"
  | "Very Strong H0"
  | "Extreme H0";

export interface JzsBayesTResult {
  design: BayesTDesign;
  nEff: number;
  df: number;
  tStat: number;
  cohensD: number;
  frequentistP: number;
  rScale: number;
  bf10: number;
  bf01: number;
  logBf10: number;
  posteriorH1: number;
  grade: BayesEvidenceGrade;
  summary: string;
}

function meanAndVar(values: readonly number[]): { mean: number; variance: number } {
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const ss = values.reduce((acc, v) => acc + (v - mean) ** 2, 0);
  return { mean, variance: ss / (n - 1) };
}

function evidenceGrade(bf10: number): BayesEvidenceGrade {
  // NaN must never fall through to "Extreme H0" (B15); callers error first.
  if (!Number.isFinite(bf10)) return "No Evidence";
  if (bf10 > 100) return "Extreme H1";
  if (bf10 > 30) return "Very Strong H1";
  if (bf10 > 10) return "Strong H1";
  if (bf10 > 3) return "Moderate H1";
  if (bf10 > 1) return "Anecdotal H1";
  if (bf10 === 1) return "No Evidence";
  if (bf10 >= 1 / 3) return "Anecdotal H0";
  if (bf10 >= 1 / 10) return "Moderate H0";
  if (bf10 >= 1 / 30) return "Strong H0";
  if (bf10 >= 1 / 100) return "Very Strong H0";
  return "Extreme H0";
}

function integrateLogBf10(tStat: number, nEff: number, df: number, rScale: number): number {
  const steps = 400;
  const uMin = 1e-6;
  const uMax = 10;
  const du = (uMax - uMin) / steps;
  const t2 = tStat * tStat;
  const baseLog = 0.5 * Math.log(2 / Math.PI);
  const logDenom = Math.log1p(t2 / df);
  const r2 = rScale * rScale;

  const logVals = new Array<number>(steps);
  let maxLog = Number.NEGATIVE_INFINITY;

  for (let i = 0; i < steps; i++) {
    const u = uMin + (i + 0.5) * du;
    const g = r2 / (u * u);
    const ng = nEff * g;
    const logLik =
      -0.5 * Math.log1p(ng) -
      0.5 * (df + 1) * (Math.log1p(t2 / ((1 + ng) * df)) - logDenom);
    const lv = logLik - 0.5 * u * u + baseLog;
    logVals[i] = lv;
    if (lv > maxLog) maxLog = lv;
  }

  let sum = 0;
  for (let i = 0; i < steps; i++) {
    sum += Math.exp(logVals[i]! - maxLog);
  }
  return maxLog + Math.log(sum * du);
}

export function runJzsBayesTTest(input: JzsBayesTInput): JzsBayesTResult | { error: string } {
  const rScale = input.rScale ?? Math.SQRT1_2;
  if (!(rScale > 0) || !Number.isFinite(rScale)) {
    return { error: "Cauchy prior scale r must be a positive finite number." };
  }
  const a = input.groupA;
  if (a.length < 2) {
    return { error: "Group A requires at least 2 observations." };
  }
  if (a.some((v) => !Number.isFinite(v))) {
    return { error: "Group A contains non-finite values." };
  }

  let tStat = 0;
  let df = 0;
  let nEff = 0;
  let cohensD = 0;

  if (input.design === "one-sample") {
    const nullMean = input.nullMean ?? 0;
    if (!Number.isFinite(nullMean)) return { error: "Null mean must be finite." };
    const { mean, variance } = meanAndVar(a);
    const sd = Math.sqrt(variance);
    if (!Number.isFinite(sd)) return { error: "Values are too large in magnitude (variance overflow); rescale the units." };
    if (sd === 0) return { error: "Sample variance is zero; JZS Bayes factor is undefined." };
    nEff = a.length;
    df = a.length - 1;
    tStat = (mean - nullMean) / (sd / Math.sqrt(a.length));
    cohensD = (mean - nullMean) / sd;
  } else if (input.design === "paired") {
    const b = input.groupB ?? [];
    if (b.length !== a.length) {
      return { error: `Paired design requires equal lengths (A=${a.length}, B=${b.length}).` };
    }
    if (b.some((v) => !Number.isFinite(v))) {
      return { error: "Group B contains non-finite values." };
    }
    const diffs = a.map((v, i) => v - b[i]!);
    const { mean, variance } = meanAndVar(diffs);
    const sd = Math.sqrt(variance);
    if (!Number.isFinite(sd)) return { error: "Values are too large in magnitude (variance overflow); rescale the units." };
    if (sd === 0) return { error: "Paired differences have zero variance; JZS Bayes factor is undefined." };
    nEff = diffs.length;
    df = diffs.length - 1;
    tStat = mean / (sd / Math.sqrt(diffs.length));
    cohensD = mean / sd;
  } else {
    const b = input.groupB ?? [];
    if (b.length < 2) {
      return { error: "Two-sample design requires at least 2 observations in Group B." };
    }
    if (b.some((v) => !Number.isFinite(v))) {
      return { error: "Group B contains non-finite values." };
    }
    const sa = meanAndVar(a);
    const sb = meanAndVar(b);
    df = a.length + b.length - 2;
    const sp2 = ((a.length - 1) * sa.variance + (b.length - 1) * sb.variance) / df;
    const sp = Math.sqrt(sp2);
    if (!Number.isFinite(sp)) return { error: "Values are too large in magnitude (variance overflow); rescale the units." };
    if (sp === 0) return { error: "Pooled variance is zero; JZS Bayes factor is undefined." };
    nEff = (a.length * b.length) / (a.length + b.length);
    tStat = (sa.mean - sb.mean) / (sp * Math.sqrt(1 / nEff));
    cohensD = (sa.mean - sb.mean) / sp;
  }

  if (!Number.isFinite(tStat) || !Number.isFinite(cohensD)) {
    return { error: "Values are too large in magnitude (t statistic overflow); rescale the units." };
  }
  const frequentistP = Math.max(0, Math.min(1, 2 * (1 - centralTCdf(Math.abs(tStat), df))));
  const rawLogBf10 = integrateLogBf10(tStat, nEff, df, rScale);
  if (!Number.isFinite(rawLogBf10)) {
    return { error: "Bayes factor computation overflowed; rescale the units." };
  }
  // Report the clamped log so logBf10 and bf10 stay mutually consistent
  // at extremes (B17).
  const logBf10 = Math.max(-700, Math.min(700, rawLogBf10));
  const bf10 = Math.exp(logBf10);
  const bf01 = bf10 > 0 ? 1 / bf10 : Number.POSITIVE_INFINITY;
  const posteriorH1 = bf10 / (1 + bf10);
  const grade = evidenceGrade(bf10);
  const summary =
    bf10 >= 1
      ? `BF₁₀ = ${bf10 > 1000 ? bf10.toExponential(2) : bf10.toFixed(2)} (${grade}, P(H₁|data) = ${(posteriorH1 * 100).toFixed(1)}% assuming equal prior odds).`
      : `BF₀₁ = ${bf01 > 1000 ? bf01.toExponential(2) : bf01.toFixed(2)} (${grade}, BF₁₀ = ${bf10.toFixed(3)}; posterior assumes equal prior odds).`;

  return {
    design: input.design,
    nEff,
    df,
    tStat,
    cohensD,
    frequentistP,
    rScale,
    bf10,
    bf01,
    logBf10,
    posteriorH1,
    grade,
    summary,
  };
}
