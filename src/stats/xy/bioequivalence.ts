// Pure FDA / EMA Average Bioequivalence (ABE) Schuirmann TOST engine (Roadmap S2-4c).
//
// Zero external deps beyond src/stats/distributions.ts. Log-transforms strictly
// positive PK metrics (AUC / Cmax), computes exact (1 - 2*alpha) CI for GMR%
// and two one-sided t-tests against [lowerBoundPct, upperBoundPct].
import { centralTCdf, centralTQuantile } from "../distributions";

export type BioequivalenceDesign = "paired-crossover" | "parallel";

export interface BioequivalenceInput {
  parameterName: string;
  testValues: readonly number[];
  referenceValues: readonly number[];
  design?: BioequivalenceDesign;
  /** Default 80 (FDA/EMA standard ABE lower bound %). */
  lowerBoundPct?: number;
  /** Default 125 (FDA/EMA standard ABE upper bound %). */
  upperBoundPct?: number;
  /** One-sided alpha (default 0.05 -> 90% CI). */
  alpha?: number;
}

export interface BioequivalenceResult {
  parameterName: string;
  design: BioequivalenceDesign;
  nTest: number;
  nReference: number;
  df: number;
  gmrPct: number;
  ci90LowPct: number;
  ci90HighPct: number;
  lowerBoundPct: number;
  upperBoundPct: number;
  tLower: number;
  pLower: number;
  tUpper: number;
  pUpper: number;
  tostPValue: number;
  withinSubjectCvPct: number | null;
  bioequivalent: boolean;
  summary: string;
}

function meanAndVar(vals: readonly number[]): { mean: number; variance: number } {
  const n = vals.length;
  const mean = vals.reduce((a, b) => a + b, 0) / n;
  const ss = vals.reduce((acc, v) => acc + (v - mean) ** 2, 0);
  return { mean, variance: ss / (n - 1) };
}

export function computeBioequivalence(
  input: BioequivalenceInput,
): BioequivalenceResult | { error: string } {
  const design = input.design ?? "paired-crossover";
  const lowerBoundPct = input.lowerBoundPct ?? 80;
  const upperBoundPct = input.upperBoundPct ?? 125;
  const alpha = input.alpha ?? 0.05;

  if (lowerBoundPct <= 0 || upperBoundPct <= lowerBoundPct) {
    return { error: "Bioequivalence bounds must satisfy 0 < lower < upper." };
  }
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha >= 0.5) {
    return { error: "Alpha must lie strictly between 0 and 0.5." };
  }
  if (input.testValues.length < 2 || input.referenceValues.length < 2) {
    return { error: "At least 2 observations are required in both Test and Reference groups." };
  }
  if (input.testValues.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { error: "All Test PK values must be strictly positive finite numbers (> 0)." };
  }
  if (input.referenceValues.some((v) => !Number.isFinite(v) || v <= 0)) {
    return { error: "All Reference PK values must be strictly positive finite numbers (> 0)." };
  }

  const lnT = input.testValues.map(Math.log);
  const lnR = input.referenceValues.map(Math.log);

  let diffMean: number;
  let se: number;
  let df: number;
  let withinSubjectCvPct: number | null = null;

  if (design === "paired-crossover") {
    if (lnT.length !== lnR.length) {
      return {
        error: "Paired crossover design requires equal numbers of Test and Reference observations.",
      };
    }
    if (lnT.length < 3) {
      return {
        error: "Paired 2x2 crossover design requires at least 3 subjects (residual df = n - 2).",
      };
    }
    const diffs = lnT.map((v, i) => v - lnR[i]!);
    const dStats = meanAndVar(diffs);
    diffMean = dStats.mean;
    se = Math.sqrt(dStats.variance / diffs.length);
    // A 2x2 crossover estimates the sequence effect, so the residual
    // df is n1 + n2 - 2 = n - 2, not the paired-t n - 1 (sweep 176 A4).
    // No sequence input is taken, so the paired differences are not
    // sequence-adjusted; n - 2 keeps the CI/TOST conservative.
    df = diffs.length - 2;
    // Standard 2x2 crossover within-subject CV% = 100 * sqrt(exp(s_d^2 / 2) - 1)
    withinSubjectCvPct = 100 * Math.sqrt(Math.max(0, Math.exp(dStats.variance / 2) - 1));
  } else {
    const tStats = meanAndVar(lnT);
    const rStats = meanAndVar(lnR);
    const n1 = lnT.length;
    const n2 = lnR.length;
    const pooledVar = ((n1 - 1) * tStats.variance + (n2 - 1) * rStats.variance) / (n1 + n2 - 2);
    diffMean = tStats.mean - rStats.mean;
    se = Math.sqrt(pooledVar * (1 / n1 + 1 / n2));
    df = n1 + n2 - 2;
  }

  const thetaL = Math.log(lowerBoundPct / 100);
  const thetaU = Math.log(upperBoundPct / 100);
  const tCrit = centralTQuantile(1 - alpha, df);

  const gmrPct = Math.exp(diffMean) * 100;
  const ci90LowPct = Math.exp(diffMean - tCrit * se) * 100;
  const ci90HighPct = Math.exp(diffMean + tCrit * se) * 100;

  let tLower: number;
  let pLower: number;
  let tUpper: number;
  let pUpper: number;
  if (se === 0) {
    tLower = diffMean > thetaL ? Infinity : diffMean < thetaL ? -Infinity : 0;
    pLower = diffMean > thetaL ? 0 : diffMean < thetaL ? 1 : 0.5;
    tUpper = diffMean < thetaU ? -Infinity : diffMean > thetaU ? Infinity : 0;
    pUpper = diffMean < thetaU ? 0 : diffMean > thetaU ? 1 : 0.5;
  } else {
    tLower = (diffMean - thetaL) / se;
    pLower = 1 - centralTCdf(tLower, df);
    tUpper = (diffMean - thetaU) / se;
    pUpper = centralTCdf(tUpper, df);
  }

  const tostPValue = Math.max(pLower, pUpper);
  const bioequivalent = ci90LowPct >= lowerBoundPct && ci90HighPct <= upperBoundPct;
  const ciLevelPct = Math.round((1 - 2 * alpha) * 1000) / 10;
  const summary = bioequivalent
    ? `${input.parameterName}: Bioequivalent — GMR ${gmrPct.toFixed(2)}% (${ciLevelPct}% CI ${ci90LowPct.toFixed(2)}%–${ci90HighPct.toFixed(2)}%) lies within ${lowerBoundPct}%–${upperBoundPct}%.`
    : `${input.parameterName}: Not bioequivalent — GMR ${gmrPct.toFixed(2)}% (${ciLevelPct}% CI ${ci90LowPct.toFixed(2)}%–${ci90HighPct.toFixed(2)}%) falls outside ${lowerBoundPct}%–${upperBoundPct}%.`;

  return {
    parameterName: input.parameterName,
    design,
    nTest: lnT.length,
    nReference: lnR.length,
    df,
    gmrPct,
    ci90LowPct,
    ci90HighPct,
    lowerBoundPct,
    upperBoundPct,
    tLower,
    pLower,
    tUpper,
    pUpper,
    tostPValue,
    withinSubjectCvPct,
    bioequivalent,
    summary,
  };
}
