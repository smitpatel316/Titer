// "Descriptive statistics" (Prism's Column statistics) — a per-column summary, computed by
// R: N, mean, SD, SEM, median, the 95% confidence interval of the mean (t-based), the
// minimum, maximum and range, the 25th and 75th percentiles (R's type 6, Prism's method), the
// coefficient of variation and the geometric mean (values above 0 only), the sum, the adjusted
// skewness (G1) and excess kurtosis (G2) Prism reports (seq963 proof). Not an inferential test, so there are no `stats` rows.
import type { AnalysisOutcome, Column } from "../types";
import { dataGroups, describedBy, extremeScale, medianOf, quantileType6Of, R_DESCRIBE, rVec } from "./base";
import { evalNamedVector } from "../webr";
import { declared, R_DESCRIBE_SUMMARIES, summarizedGroups } from "./summaries";

export async function runDescriptiveStatistics(columns: Column[]): Promise<AnalysisOutcome> {
  if (columns.some((c) => c.spread)) return summaryDescriptives(columns);
  const groups = dataGroups(columns);
  if (groups.length < 1) {
    return { error: "This needs at least 1 column containing numeric data." };
  }
  // Each column's descriptives, then its CI (none under 2 values), minimum, maximum, range,
  // quartiles, CV (none under 2 values or for a mean of 0) and geometric mean (none with a value at or under 0),
  // the sum, and the adjusted Fisher-Pearson skewness G1 and excess kurtosis G2 Prism
  // reports (seq963: Prism Alpha skewness 0.2958 = G1, not moment g1 0.2371; kurtosis
  // none under 4 values, skewness none under 3, neither on a constant column).
  // At extreme magnitudes R's sd/quantile arithmetic squares the deviations
  // raw: past ~1e154 they overflow to Inf (SD/SEM/CI/CV blank) and past
  // ~1e-154 they underflow toward subnormals (SD off by ~1e-5 relative).
  // Each group runs at its own power-of-two scale (exact, `extremeScale`)
  // and the location/scale results are multiplied back below; CV, skewness
  // and kurtosis are scale-invariant and need no rescaling. Scale 1 at
  // ordinary magnitudes, so well-behaved results are unchanged.
  const scales = groups.map((g) => extremeScale(g.values));
  const scaledGroups = groups.map((g, i) =>
    scales[i] === 1 ? g : { name: g.name, values: g.values.map((x) => x / scales[i]!) },
  );
  const v = await evalNamedVector(
    `G<-list(${scaledGroups.map((g) => rVec(g.values)).join(",")});c(${R_DESCRIBE},` +
      "unlist(lapply(seq_along(G),function(i){x<-G[[i]];n<-length(x);s<-if(n>1)sd(x) else NA;" +
      "h<-if(n>1)qt(0.975,n-1)*s/sqrt(n) else NA;q<-quantile(x,c(0.25,0.75),type=6,names=FALSE);" +
      "d<-x-mean(x);m2<-mean(d^2);sk<-if(n>2&&m2>0)sqrt(n*(n-1))/(n-2)*mean(d^3)/m2^1.5 else NA;" +
      "ku<-if(n>3&&m2>0)((n+1)*(mean(d^4)/m2^2-3)+6)*(n-1)/((n-2)*(n-3)) else NA;" +
      "setNames(c(mean(x)-h,mean(x)+h,min(x),max(x),max(x)-min(x),q,if(mean(x)!=0)100*s/mean(x) else NA," +
      "if(all(x>0))exp(mean(log(x))) else NA,sum(x),sk,ku)," +
      'paste0(c("lo_","hi_","min_","max_","r_","q1_","q3_","cv_","gm_","sum_","sk_","ku_"),i-1))})))',
  );
  // Multiply each scaled group's location/scale results back (exact: the
  // scale is a power of two). Untouched: n_, cv_, sk_, ku_ (scale-free).
  for (const [i, k] of scales.entries()) {
    if (k === 1) continue;
    for (const p of ["m", "s", "e", "md", "lo", "hi", "min", "max", "r", "q1", "q3", "gm", "sum"]) {
      const key = `${p}_${i}`;
      if (v[key] != null) {
        const back = v[key]! * k;
        v[key] = Number.isFinite(back) ? back : null;
      }
    }
    // Low#204: order statistics and the geometric mean cannot come from the
    // scaled values — a value >10^323 times smaller than the group's max
    // divided to 0 (min reads 0, geometric mean blanks). Restore them from
    // the original values; moments/location above stay on the scaled path.
    // A range that overflows (opposite extremes) stays null, as before.
    const vals = groups[i].values;
    if (vals.length) {
      let mn = vals[0];
      let mx = vals[0];
      for (const x of vals) {
        if (x < mn) mn = x;
        if (x > mx) mx = x;
      }
      v[`min_${i}`] = mn;
      v[`max_${i}`] = mx;
      const range = mx - mn;
      v[`r_${i}`] = Number.isFinite(range) ? range : null;
      v[`md_${i}`] = medianOf(vals);
      v[`q1_${i}`] = quantileType6Of(vals, 0.25);
      v[`q3_${i}`] = quantileType6Of(vals, 0.75);
      if (vals.every((x) => x > 0)) {
        const gm = Math.exp(vals.reduce((s, x) => s + Math.log(x), 0) / vals.length);
        v[`gm_${i}`] = Number.isFinite(gm) ? gm : null;
      }
    }
  }
  return {
    testType: "descriptive-statistics",
    stats: [],
    groups: describedBy(v, groups).map((g, i) => ({
      ...g,
      ciLow: v[`lo_${i}`] ?? null,
      ciHigh: v[`hi_${i}`] ?? null,
      min: v[`min_${i}`] ?? null,
      max: v[`max_${i}`] ?? null,
      range: v[`r_${i}`] ?? null,
      q1: v[`q1_${i}`] ?? null,
      q3: v[`q3_${i}`] ?? null,
      cv: v[`cv_${i}`] ?? null,
      geoMean: v[`gm_${i}`] ?? null,
      sum: v[`sum_${i}`] ?? null,
      skewness: v[`sk_${i}`] ?? null,
      kurtosis: v[`ku_${i}`] ?? null,
    })),
    notes:
      "Range is Max − Min. 95% CI is the t-based confidence interval of the mean. The 25th and 75th " +
      "percentiles are R's type 6, the (n + 1)p method. The coefficient of variation is SD ÷ mean. " +
      "Skewness and kurtosis are the adjusted Fisher–Pearson coefficients (G1 and excess G2, as " +
      "Prism reports; 0 for a normal distribution); skewness needs at least 3 values, kurtosis " +
      "at least 4, and both a non-constant column. " +
      "Columns with fewer than 2 values have no SD, SEM, CI or CV; the geometric mean needs every value above 0.",
  };
}

/** A table of summaries' descriptives: each data set's N, mean, SD and SEM as typed, and
 *  its mean's 95% CI. */
async function summaryDescriptives(columns: Column[]): Promise<AnalysisOutcome> {
  const groups = summarizedGroups(columns);
  if (typeof groups === "string") return { error: groups };
  if (!groups.length) return { error: "This needs at least 1 data set holding a mean." };
  const v = await evalNamedVector(
    `${declared(groups)};h<-qt(0.975,n-1)*s/sqrt(n);` +
      `c(${R_DESCRIBE_SUMMARIES},setNames(c(m-h,m+h),paste0(rep(c("lo_","hi_"),each=length(n)),seq_along(n)-1)))`,
  );
  return {
    testType: "descriptive-statistics",
    stats: [],
    groups: describedBy(v, groups).map((g, i) => ({ ...g, ciLow: v[`lo_${i}`] ?? null, ciHigh: v[`hi_${i}`] ?? null })),
    notes:
      "95% CI is the t-based confidence interval of the mean. Computed from each data set's mean, SD and N as typed.",
  };
}
