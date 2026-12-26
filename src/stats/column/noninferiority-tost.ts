// Pure additive Equivalence (TOST) & Non-Inferiority engine (Roadmap S2-20).
// Distinct from bioequivalence.ts (log-scale multiplicative 80-125% PK ratios).
import { centralTCdf, centralTQuantile } from "../distributions";

export type TostDesign = "one-sample" | "two-sample-welch" | "two-sample-student" | "paired";
export type TostMode = "equivalence" | "noninferiority";
export type NonInferiorityDirection = "higher-is-better" | "lower-is-better";

export interface NonInferiorityInput {
  design: TostDesign;
  mode: TostMode;
  direction?: NonInferiorityDirection;
  testValues: readonly number[];
  /** Used for two-sample and paired designs; ignored for one-sample (uses nullValue, default 0). */
  referenceValues?: readonly number[];
  nullValue?: number;
  /** Lower bound of equivalence / non-inferiority margin (e.g. -5). */
  marginLow: number;
  /** Upper bound of equivalence / non-inferiority margin (e.g. +5). */
  marginHigh: number;
  alpha?: number;
}

export interface NonInferiorityResult {
  design: TostDesign;
  mode: TostMode;
  nTest: number;
  nRef: number;
  diff: number;
  se: number;
  df: number;
  marginLow: number;
  marginHigh: number;
  alpha: number;
  ciLevel: number;
  ciLow: number;
  ciHigh: number;
  tLower: number | null;
  pLower: number | null;
  tUpper: number | null;
  pUpper: number | null;
  pTost: number;
  passed: boolean;
  summary: string;
}

function meanAndVar(values: readonly number[]): { mean: number; variance: number } {
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const ss = values.reduce((acc, v) => acc + (v - mean) ** 2, 0);
  return { mean, variance: ss / (n - 1) };
}

export function runNonInferiorityTost(
  input: NonInferiorityInput,
): NonInferiorityResult | { error: string } {
  const alpha = input.alpha ?? 0.05;
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  if (!Number.isFinite(input.marginLow) || !Number.isFinite(input.marginHigh)) {
    return { error: "Margins must be finite numbers." };
  }
  if (input.mode === "equivalence" && input.marginLow >= input.marginHigh) {
    return { error: "Lower equivalence margin must be strictly less than upper margin." };
  }
  const test = input.testValues;
  if (test.length < 2) {
    return { error: "At least 2 observations are required in the test group." };
  }
  if (test.some((v) => !Number.isFinite(v))) {
    return { error: "All test observations must be finite numbers." };
  }

  let diff = 0;
  let se = 0;
  let df = 0;
  let nRef = 0;

  if (input.design === "one-sample") {
    const nullVal = input.nullValue ?? 0;
    if (!Number.isFinite(nullVal)) {
      return { error: "Null reference value must be finite." };
    }
    const { mean, variance } = meanAndVar(test);
    diff = mean - nullVal;
    se = Math.sqrt(variance / test.length);
    df = test.length - 1;
    nRef = 0;
  } else if (input.design === "paired") {
    const ref = input.referenceValues ?? [];
    if (ref.length !== test.length) {
      return {
        error: `Paired design requires equal lengths (test=${test.length}, reference=${ref.length}).`,
      };
    }
    if (ref.some((v) => !Number.isFinite(v))) {
      return { error: "All reference observations must be finite numbers." };
    }
    const diffs = test.map((v, i) => v - ref[i]!);
    const { mean, variance } = meanAndVar(diffs);
    diff = mean;
    se = Math.sqrt(variance / diffs.length);
    df = diffs.length - 1;
    nRef = ref.length;
  } else {
    const ref = input.referenceValues ?? [];
    if (ref.length < 2) {
      return { error: "At least 2 observations are required in the reference group." };
    }
    if (ref.some((v) => !Number.isFinite(v))) {
      return { error: "All reference observations must be finite numbers." };
    }
    const st = meanAndVar(test);
    const sr = meanAndVar(ref);
    diff = st.mean - sr.mean;
    nRef = ref.length;
    if (input.design === "two-sample-student") {
      df = test.length + ref.length - 2;
      const sp2 =
        ((test.length - 1) * st.variance + (ref.length - 1) * sr.variance) / df;
      se = Math.sqrt(sp2 * (1 / test.length + 1 / ref.length));
    } else {
      const a = st.variance / test.length;
      const b = sr.variance / ref.length;
      se = Math.sqrt(a + b);
      const denom = a ** 2 / (test.length - 1) + b ** 2 / (ref.length - 1);
      df = denom > 0 ? (a + b) ** 2 / denom : test.length + ref.length - 2;
    }
  }

  const direction = input.direction ?? "higher-is-better";
  const ciLevel = input.mode === "equivalence" ? 1 - 2 * alpha : 1 - 2 * alpha;
  const tCrit = centralTQuantile(1 - alpha, df);
  const ciLow = diff - tCrit * se;
  const ciHigh = diff + tCrit * se;

  const evalLower = (): { t: number; p: number } => {
    if (se === 0) {
      if (diff > input.marginLow) return { t: Infinity, p: 0 };
      if (diff < input.marginLow) return { t: -Infinity, p: 1 };
      return { t: 0, p: 0.5 };
    }
    const t = (diff - input.marginLow) / se;
    return { t, p: 1 - centralTCdf(t, df) };
  };

  const evalUpper = (): { t: number; p: number } => {
    if (se === 0) {
      if (diff < input.marginHigh) return { t: -Infinity, p: 0 };
      if (diff > input.marginHigh) return { t: Infinity, p: 1 };
      return { t: 0, p: 0.5 };
    }
    const t = (diff - input.marginHigh) / se;
    return { t, p: centralTCdf(t, df) };
  };

  let tLower: number | null = null;
  let pLower: number | null = null;
  let tUpper: number | null = null;
  let pUpper: number | null = null;
  let pTost = 1;
  let passed = false;
  let summary = "";

  if (input.mode === "equivalence") {
    const lo = evalLower();
    const hi = evalUpper();
    tLower = lo.t;
    pLower = lo.p;
    tUpper = hi.t;
    pUpper = hi.p;
    pTost = Math.max(lo.p, hi.p);
    passed = pTost < alpha;
    summary = passed
      ? `Equivalent within [${input.marginLow}, ${input.marginHigh}] (p_TOST = ${pTost.toFixed(4)} < ${alpha}).`
      : `Equivalence not established within [${input.marginLow}, ${input.marginHigh}] (p_TOST = ${pTost.toFixed(4)}).`;
  } else if (direction === "higher-is-better") {
    const lo = evalLower();
    tLower = lo.t;
    pLower = lo.p;
    pTost = lo.p;
    passed = lo.p < alpha;
    summary = passed
      ? `Non-inferiority demonstrated (lower bound > ${input.marginLow}, p = ${lo.p.toFixed(4)} < ${alpha}).`
      : `Non-inferiority not demonstrated against margin ${input.marginLow} (p = ${lo.p.toFixed(4)}).`;
  } else {
    const hi = evalUpper();
    tUpper = hi.t;
    pUpper = hi.p;
    pTost = hi.p;
    passed = hi.p < alpha;
    summary = passed
      ? `Non-inferiority demonstrated (upper bound < ${input.marginHigh}, p = ${hi.p.toFixed(4)} < ${alpha}).`
      : `Non-inferiority not demonstrated against margin ${input.marginHigh} (p = ${hi.p.toFixed(4)}).`;
  }

  return {
    design: input.design,
    mode: input.mode,
    nTest: test.length,
    nRef,
    diff,
    se,
    df,
    marginLow: input.marginLow,
    marginHigh: input.marginHigh,
    alpha,
    ciLevel,
    ciLow,
    ciHigh,
    tLower,
    pLower,
    tUpper,
    pUpper,
    pTost,
    passed,
    summary,
  };
}
