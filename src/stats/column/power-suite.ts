// Multi-Group Power & Sample Size Suite (Roadmap S2-23).
// Pure TS reusing src/stats/distributions.ts for ANOVA, two-proportion, paired t, and correlation.
import {
  centralFQuantile,
  centralTQuantile,
  noncentralFCdf,
  noncentralTCdf,
  normalCdf,
  normalQuantile,
} from "../distributions";

export type PowerTestKind = "one-way-anova" | "two-proportion" | "paired-t" | "correlation";

export interface PowerSuiteInput {
  kind: PowerTestKind;
  alpha?: number;
  targetPower?: number;
  /** Optional explicit per-group n to evaluate achieved power directly. */
  nPerGroup?: number;
  // One-way ANOVA
  groupsK?: number;
  cohensF?: number;
  // Two-proportion z-test
  p1?: number;
  p2?: number;
  // Paired t-test
  cohensDz?: number;
  // Pearson correlation
  r?: number;
}

export interface PowerSuiteResult {
  kind: PowerTestKind;
  alpha: number;
  targetPower: number;
  requiredN: number | null;
  achievedPower: number;
  totalN: number;
  summary: string;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function evalPower(kind: PowerTestKind, n: number, input: PowerSuiteInput, alpha: number): number {
  if (kind === "one-way-anova") {
    const k = input.groupsK ?? 3;
    const f = input.cohensF ?? 0.25;
    const df1 = k - 1;
    const df2 = k * (n - 1);
    const fCrit = centralFQuantile(1 - alpha, df1, df2);
    const lambda = k * n * f * f;
    return clamp01(1 - noncentralFCdf(fCrit, df1, df2, lambda));
  }
  if (kind === "two-proportion") {
    const p1 = input.p1 ?? 0.5;
    const p2 = input.p2 ?? 0.3;
    const pBar = 0.5 * (p1 + p2);
    const zCrit = normalQuantile(1 - alpha / 2);
    const se0 = Math.sqrt((2 * pBar * (1 - pBar)) / n);
    const se1 = Math.sqrt((p1 * (1 - p1) + p2 * (1 - p2)) / n);
    const diff = Math.abs(p1 - p2);
    return clamp01(
      1 - normalCdf((zCrit * se0 - diff) / se1) + normalCdf((-zCrit * se0 - diff) / se1),
    );
  }
  if (kind === "paired-t") {
    const dz = Math.abs(input.cohensDz ?? 0.5);
    const df = n - 1;
    const tCrit = centralTQuantile(1 - alpha / 2, df);
    const delta = dz * Math.sqrt(n);
    return clamp01(1 - noncentralTCdf(tCrit, df, delta) + noncentralTCdf(-tCrit, df, delta));
  }
  // Pearson correlation r via Fisher z transformation
  const r = Math.abs(input.r ?? 0.4);
  const z = Math.atanh(r);
  const se = 1 / Math.sqrt(n - 3);
  const zCrit = normalQuantile(1 - alpha / 2);
  return clamp01(1 - normalCdf(zCrit - z / se) + normalCdf(-zCrit - z / se));
}

export function computePowerSuite(input: PowerSuiteInput): PowerSuiteResult | { error: string } {
  const alpha = input.alpha ?? 0.05;
  const targetPower = input.targetPower ?? 0.8;
  if (!(alpha > 0 && alpha < 0.5)) {
    return { error: "Alpha must be strictly between 0 and 0.5." };
  }
  if (!(targetPower > 0.05 && targetPower < 0.9999)) {
    return { error: "Target power must be strictly between 0.05 and 0.9999." };
  }
  if (targetPower <= alpha) {
    return { error: "Target power must exceed alpha (a target at or below the type-I rate needs no sample size)." };
  }

  let minN = 2;
  let multiplier = 1;
  if (input.kind === "one-way-anova") {
    const k = input.groupsK ?? 3;
    const f = input.cohensF ?? 0.25;
    if (!Number.isInteger(k) || k < 2) {
      return { error: "One-way ANOVA requires an integer number of groups (at least 2)." };
    }
    if (!(f > 0 && Number.isFinite(f))) return { error: "Cohen's f must be positive." };
    multiplier = k;
  } else if (input.kind === "two-proportion") {
    const p1 = input.p1 ?? 0.5;
    const p2 = input.p2 ?? 0.3;
    if (!(p1 > 0 && p1 < 1 && p2 > 0 && p2 < 1)) {
      return { error: "Proportions p1 and p2 must be strictly between 0 and 1." };
    }
    if (Math.abs(p1 - p2) < 1e-9) {
      return { error: "Proportions p1 and p2 must differ to compute sample size." };
    }
    multiplier = 2;
  } else if (input.kind === "paired-t") {
    const dz = input.cohensDz ?? 0.5;
    if (!(Math.abs(dz) > 0 && Number.isFinite(dz))) {
      return { error: "Cohen's dz must be non-zero." };
    }
  } else if (input.kind === "correlation") {
    const r = input.r ?? 0.4;
    if (!(Math.abs(r) > 0 && Math.abs(r) < 1 && Number.isFinite(r))) {
      return { error: "Correlation r must satisfy 0 < |r| < 1." };
    }
    minN = 4;
  }

  // Binary search / linear step for required n
  const maxN = 10_000;
  let requiredN: number | null = null;
  if (evalPower(input.kind, maxN, input, alpha) >= targetPower) {
    let lo = minN;
    let hi = maxN;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (evalPower(input.kind, mid, input, alpha) >= targetPower) hi = mid;
      else lo = mid + 1;
    }
    requiredN = lo;
  }

  const evalN =
    input.nPerGroup !== undefined && input.nPerGroup >= minN
      ? Math.round(input.nPerGroup)
      : (requiredN ?? maxN);
  const achievedPower = evalPower(input.kind, evalN, input, alpha);
  const totalN = evalN * multiplier;

  const label =
    input.kind === "one-way-anova"
      ? `One-way ANOVA (k=${input.groupsK ?? 3}, f=${input.cohensF ?? 0.25})`
      : input.kind === "two-proportion"
        ? `Two-proportion z-test (${input.p1 ?? 0.5} vs ${input.p2 ?? 0.3})`
        : input.kind === "paired-t"
          ? `Paired t-test (dz=${input.cohensDz ?? 0.5})`
          : `Pearson correlation (r=${input.r ?? 0.4})`;

  const summary =
    requiredN !== null
      ? `${label}: n = ${evalN}${multiplier > 1 ? "/group" : ""} (total ${totalN}) gives ${(achievedPower * 100).toFixed(1)}% power at α = ${alpha}.`
      : `${label}: requires > ${maxN}${multiplier > 1 ? "/group" : ""} to reach ${(targetPower * 100).toFixed(0)}% power.`;

  return {
    kind: input.kind,
    alpha,
    targetPower,
    requiredN,
    achievedPower,
    totalN,
    summary,
  };
}
