// "Bland-Altman method comparison" (Prism's method comparison) — two measurement
// methods on the same subjects, paired by row. Pure TypeScript, no R: the bias
// (mean difference), the SD of the differences, the 95% limits of agreement
// (bias ± 1.96 SD) and the 95% CIs of the bias and of both limits — the CIs use
// the t distribution with n−1 df, the limits themselves the fixed 1.96 multiplier
// (Bland & Altman 1986: SE of a limit = SD·√(3/n)). On top of the bias and limits
// the runner also reports the two completeness checks Bland & Altman prescribe:
// the test for proportional bias (regress the difference on the mean; a slope
// differing from 0 means the difference grows with magnitude — Bland & Altman
// 1995) and, when every value of both methods is positive, the ratio analysis on
// log-transformed pairs (geometric-mean ratio bias and limits back-transformed
// to percents — Bland & Altman 1999). The graph reuses `computeBlandAltman`
// below, so its lines can never disagree with this runner.
import type { AnalysisOutcome, Column, StatRow } from "../types";
import { describe, matchedRowsNote, pairedGroups } from "./base";
import { mean, sd } from "../../lib/summary";
import { tCrit95, tTwoSidedP } from "../../lib/student-t";
import { num } from "../../lib/format";

/** The Bland-Altman numbers for one set of paired differences. */
export interface BlandAltmanStats {
  n: number;
  bias: number;
  sd: number;
  lower: number;
  upper: number;
  biasLo: number;
  biasHi: number;
  lowerLo: number;
  lowerHi: number;
  upperLo: number;
  upperHi: number;
}

export function computeBlandAltman(diffs: number[]): BlandAltmanStats {
  const n = diffs.length;
  const bias = mean(diffs);
  const s = sd(diffs);
  const lower = bias - 1.96 * s;
  const upper = bias + 1.96 * s;
  const t = tCrit95(n - 1);
  const seBias = s / Math.sqrt(n);
  const seLimit = s * Math.sqrt(3 / n);
  return {
    n,
    bias,
    sd: s,
    lower,
    upper,
    biasLo: bias - t * seBias,
    biasHi: bias + t * seBias,
    lowerLo: lower - t * seLimit,
    lowerHi: lower + t * seLimit,
    upperLo: upper - t * seLimit,
    upperHi: upper + t * seLimit,
  };
}

/** The proportional-bias regression: the difference regressed on the mean of the
 *  pair (Bland & Altman 1995). A slope differing from 0 means the methods'
 *  difference changes systematically with magnitude (proportional bias); the
 *  slope's t test (n−2 df) and 95% CI are reported. Every field is null when the
 *  regression is undefined — fewer than 3 pairs, or every mean the same (the
 *  slope has no variation to fit). */
export interface BlandAltmanProportionalBias {
  n: number;
  slope: number | null;
  intercept: number | null;
  slopeSe: number | null;
  slopeLo: number | null;
  slopeHi: number | null;
  slopeT: number | null;
  slopeP: number | null;
}

export function computeBlandAltmanProportionalBias(
  means: number[],
  diffs: number[],
): BlandAltmanProportionalBias {
  const n = means.length;
  const none: BlandAltmanProportionalBias = {
    n,
    slope: null,
    intercept: null,
    slopeSe: null,
    slopeLo: null,
    slopeHi: null,
    slopeT: null,
    slopeP: null,
  };
  if (n < 3 || diffs.length !== n) return none;
  // Double-centred sums (the Deming runner's precision pattern): centring the
  // O(1) deviations a second time keeps a single mean subtraction's rounding
  // error out of Σ(x−x̄)(y−ȳ) at large magnitudes, and constant means give an
  // exactly-0 Sxx instead of rounding residue.
  const centered = (v: number[]): number[] => {
    const devs = v.map((x) => x - v[0]);
    const m = mean(devs);
    return devs.map((d) => d - m);
  };
  const mc = centered(means);
  const dc = centered(diffs);
  const sxx = mc.reduce((s, v) => s + v * v, 0);
  if (sxx === 0) return none;
  const slope = mc.reduce((s, v, i) => s + v * dc[i], 0) / sxx;
  const intercept = mean(diffs) - slope * mean(means);
  // RSS from the centred arrays (sweep 128): the raw
  // `d − (intercept + slope·means[i])` reintroduces exactly the
  // cancellation the double centring avoided — at means ~1e15 the
  // intercept/slope·mean terms are ~1e15 while the residuals are ~0.01,
  // inflating RSS (and the slope SE) by an order of magnitude.
  const rss = dc.reduce((s, d, i) => s + (d - slope * mc[i]) ** 2, 0);
  const se = Math.sqrt(rss / (n - 2) / sxx);
  const t = se === 0 ? (slope === 0 ? 0 : Math.sign(slope) * Infinity) : slope / se;
  const crit = tCrit95(n - 2);
  return {
    n,
    slope,
    intercept,
    slopeSe: se,
    slopeLo: slope - crit * se,
    slopeHi: slope + crit * se,
    slopeT: t,
    slopeP: tTwoSidedP(t, n - 2),
  };
}

/** The ratio analysis for positive pairs (Bland & Altman 1999): the Bland-Altman
 *  numbers computed on the log ratios ln(a/b), back-transformed — the bias as a
 *  geometric-mean ratio and a percent, the limits of agreement as ratios and
 *  percents. Null when any value of either method is not positive (the log is
 *  undefined there) or fewer than 2 pairs are given. */
export interface BlandAltmanRatioStats {
  n: number;
  /** exp(mean ln(a/b)) — the methods' geometric-mean ratio. */
  geometricMeanRatio: number;
  /** 100·(geometric mean ratio − 1): the percent bias of the first method. */
  percentBias: number;
  lowerRatio: number;
  upperRatio: number;
  lowerPercent: number;
  upperPercent: number;
  sdLog: number;
}

export function computeBlandAltmanRatio(first: number[], second: number[]): BlandAltmanRatioStats | null {
  const n = first.length;
  if (n < 2 || second.length !== n) return null;
  if (first.some((v) => !(v > 0)) || second.some((v) => !(v > 0))) return null;
  // Log-difference, not log of the quotient (sweep 128): v/second
  // overflows to ∞ (or underflows to 0) at extreme magnitudes —
  // 1e308/1e-308 — even though ln v − ln second is an ordinary number.
  const s = computeBlandAltman(first.map((v, i) => Math.log(v) - Math.log(second[i])));
  const geometricMeanRatio = Math.exp(s.bias);
  const lowerRatio = Math.exp(s.lower);
  const upperRatio = Math.exp(s.upper);
  return {
    n,
    geometricMeanRatio,
    percentBias: 100 * (geometricMeanRatio - 1),
    lowerRatio,
    upperRatio,
    lowerPercent: 100 * (lowerRatio - 1),
    upperPercent: 100 * (upperRatio - 1),
    sdLog: s.sd,
  };
}

/** The first two columns are the two methods, paired by row (complete pairs only). */
export async function runBlandAltman(columns: Column[]): Promise<AnalysisOutcome> {
  const groups = pairedGroups(columns.slice(0, 2));
  if (groups.length < 2) {
    return { error: "This test needs at least 2 columns containing numeric data." };
  }
  const [first, second] = groups;
  const diffs = first.values.map((v, i) => v - second.values[i]);
  const n = diffs.length;
  if (n < 3) {
    return { error: `Bland-Altman needs at least 3 paired measurements (found ${n}).` };
  }
  const s = computeBlandAltman(diffs);
  const means = first.values.map((v, i) => (v + second.values[i]) / 2);
  const prop = computeBlandAltmanProportionalBias(means, diffs);
  const ratio = computeBlandAltmanRatio(first.values, second.values);
  const stats: StatRow[] = [
    { label: "Bias (mean difference)", value: s.bias },
    { label: "SD of differences", value: s.sd },
    { label: "Lower limit of agreement", value: s.lower },
    { label: "Upper limit of agreement", value: s.upper },
    { label: "Bias 95% CI lower", value: s.biasLo },
    { label: "Bias 95% CI upper", value: s.biasHi },
    { label: "Lower limit 95% CI lower", value: s.lowerLo },
    { label: "Lower limit 95% CI upper", value: s.lowerHi },
    { label: "Upper limit 95% CI lower", value: s.upperLo },
    { label: "Upper limit 95% CI upper", value: s.upperHi },
    { label: "Proportional bias slope (difference on mean)", value: prop.slope },
    { label: "Proportional bias slope 95% CI lower", value: prop.slopeLo },
    { label: "Proportional bias slope 95% CI upper", value: prop.slopeHi },
    { label: "Proportional bias P value", value: prop.slopeP, p: true },
    ...(ratio
      ? [
          { label: `Geometric mean ratio (${first.name} / ${second.name})`, value: ratio.geometricMeanRatio },
          { label: "Bias (%)", value: ratio.percentBias },
          { label: "Lower limit of agreement (%)", value: ratio.lowerPercent },
          { label: "Upper limit of agreement (%)", value: ratio.upperPercent },
        ]
      : []),
    { label: "N (pairs)", value: n },
  ];
  const identical = s.sd === 0 ? " All differences are identical — the limits of agreement equal the bias." : "";
  const propNote =
    prop.slope == null
      ? " Proportional bias could not be assessed: every pair has the same mean, so the difference cannot be regressed on it."
      : ` Proportional bias (Bland & Altman 1995): regressing the difference on the mean gives a slope of ${num(prop.slope)} (95% CI ${num(prop.slopeLo)} to ${num(prop.slopeHi)}; P = ${num(prop.slopeP)}) — ` +
        (prop.slopeP != null && prop.slopeP < 0.05
          ? "the difference changes with magnitude, so a single bias and fixed limits of agreement do not describe the whole range; consider the ratio analysis below."
          : "no evidence that the difference changes with magnitude.");
  const ratioNote = ratio
    ? ` Ratio analysis (Bland & Altman 1999; every value is positive, so the pairs were log-transformed): the geometric mean ratio of “${first.name}” to “${second.name}” is ${num(ratio.geometricMeanRatio)} — a bias of ${num(ratio.percentBias)}% — with 95% limits of agreement from ${num(ratio.lowerPercent)}% to ${num(ratio.upperPercent)}% (the exponentiated log-scale limits).`
    : " Ratio/percent analysis was not computed: it needs every value of both methods to be positive, and one or both hold a zero or negative value.";
  return {
    testType: "bland-altman",
    subtitle: "Bland-Altman method comparison",
    stats,
    groups: (await describe([first, second])).groups,
    notes:
      `Difference is “${first.name}” − “${second.name}”. ${matchedRowsNote(columns.slice(0, 2))} ` +
      "Limits of agreement are bias ± 1.96 × SD of the differences. " +
      "The differences are assumed to be approximately normally distributed; " +
      "run a Shapiro-Wilk normality test on the differences to check this." +
      identical +
      propNote +
      ratioNote,
  };
}
